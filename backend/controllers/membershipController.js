const crypto = require('crypto');
const Razorpay = require('razorpay');
const { pool } = require('../config/db');
const { notifyUser } = require('../utils/notificationHelper');

const INVALID_SECRET_MARKERS = ['REPLACE_ME', 'YOUR_WEBHOOK_SECRET', 'YOUR_KEY', 'YOUR_SECRET', 'undefined', 'null'];

function getRazorpayClient() {
  const key_id = (process.env.RAZORPAY_KEY_ID || '').trim();
  const key_secret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const valid =
    key_id.startsWith('rzp_') &&
    key_secret.length > 0 &&
    !INVALID_SECRET_MARKERS.some((m) => key_id.includes(m) || key_secret.includes(m));
  return {
    instance: valid ? new Razorpay({ key_id, key_secret }) : null,
    key_id: valid ? key_id : '',
    key_secret,
    isConfigured: valid
  };
}

/**
 * Shared backend helper: returns currently active Snakky Gold membership for a user (or null).
 * Automatically expires memberships past expires_at.
 */
async function getActiveMembership(connectionOrPool, userId) {
  if (!userId) return null;

  await connectionOrPool.query(
    `UPDATE user_memberships
     SET status = 'expired', updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ? AND status = 'active' AND expires_at <= NOW()`,
    [userId]
  );

  const [rows] = await connectionOrPool.query(
    `SELECT um.id AS membership_id, um.user_id, um.plan_id, um.status,
            um.starts_at, um.expires_at, um.amount_paid,
            mp.code, mp.name, mp.description, mp.duration_days,
            mp.free_delivery_min_order, mp.extra_discount_percent
     FROM user_memberships um
     JOIN membership_plans mp ON um.plan_id = mp.id
     WHERE um.user_id = ? AND um.status = 'active' AND um.expires_at > NOW()
     ORDER BY um.expires_at DESC
     LIMIT 1`,
    [userId]
  );

  if (rows.length === 0) return null;

  const m = rows[0];
  return {
    membershipId: m.membership_id,
    planId: m.plan_id,
    code: m.code,
    name: m.name,
    description: m.description,
    status: m.status,
    startsAt: m.starts_at,
    expiresAt: m.expires_at,
    amountPaid: parseFloat(m.amount_paid),
    freeDeliveryMinOrder: parseFloat(m.free_delivery_min_order),
    extraDiscountPercent: parseInt(m.extra_discount_percent, 10) || 0
  };
}

exports.getActiveMembership = getActiveMembership;

exports.getPlans = async (req, res) => {
  try {
    const [plans] = await pool.query(
      'SELECT * FROM membership_plans WHERE is_active = TRUE ORDER BY price ASC'
    );
    const { key_id, isConfigured } = getRazorpayClient();
    return res.json({
      success: true,
      plans,
      razorpayConfigured: isConfigured,
      razorpayKeyId: key_id
    });
  } catch (err) {
    console.error('Get membership plans error:', err);
    return res.status(500).json({ success: false, error: 'Failed to retrieve Snakky Gold plans.' });
  }
};

exports.getMyMembership = async (req, res) => {
  try {
    const activeMembership = await getActiveMembership(pool, req.user.id);
    const [history] = await pool.query(
      `SELECT um.*, mp.code, mp.name, mp.free_delivery_min_order, mp.extra_discount_percent
       FROM user_memberships um
       JOIN membership_plans mp ON um.plan_id = mp.id
       WHERE um.user_id = ?
       ORDER BY um.created_at DESC
       LIMIT 10`,
      [req.user.id]
    );
    return res.json({
      success: true,
      isGoldMember: Boolean(activeMembership),
      activeMembership,
      history
    });
  } catch (err) {
    console.error('Get my membership error:', err);
    return res.status(500).json({ success: false, error: 'Failed to retrieve membership status.' });
  }
};

exports.createSubscriptionOrder = async (req, res) => {
  try {
    const { planId } = req.body;
    if (!planId) {
      return res.status(400).json({ success: false, error: 'Membership planId is required.' });
    }

    const [plans] = await pool.query(
      'SELECT * FROM membership_plans WHERE id = ? AND is_active = TRUE',
      [planId]
    );
    if (plans.length === 0) {
      return res.status(404).json({ success: false, error: 'Selected Snakky Gold plan not found.' });
    }
    const plan = plans[0];

    const { instance: razorpay, key_id, isConfigured } = getRazorpayClient();
    if (!isConfigured || !razorpay) {
      return res.status(503).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        error: 'Razorpay credentials are not configured on the backend to process Snakky Gold payments.'
      });
    }

    const amountPaise = Math.round(parseFloat(plan.price) * 100);
    const rzpOrder = await razorpay.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: `gold_${req.user.id}_${Date.now()}`.slice(0, 40),
      notes: {
        user_id: String(req.user.id),
        plan_id: String(plan.id),
        plan_code: plan.code
      }
    });

    const [ins] = await pool.query(
      `INSERT INTO user_memberships (user_id, plan_id, status, razorpay_order_id, amount_paid)
       VALUES (?, ?, 'pending_payment', ?, ?)`,
      [req.user.id, plan.id, rzpOrder.id, parseFloat(plan.price)]
    );

    return res.status(201).json({
      success: true,
      membershipId: ins.insertId,
      plan,
      razorpayOrder: rzpOrder,
      key_id
    });
  } catch (err) {
    console.error('Create subscription order error:', err);
    return res.status(500).json({
      success: false,
      error: process.env.NODE_ENV === 'production' ? 'Failed to initiate Gold subscription.' : (err.message || 'Failed to initiate Gold subscription.')
    });
  }
};

exports.verifySubscriptionPayment = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { membershipId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      connection.release();
      return res.status(400).json({ success: false, error: 'Missing Razorpay verification fields.' });
    }

    const { instance: razorpay, key_secret, isConfigured } = getRazorpayClient();
    if (!isConfigured || !razorpay) {
      connection.release();
      return res.status(503).json({ success: false, error: 'Razorpay is not configured on backend.' });
    }

    const expectedSig = crypto
      .createHmac('sha256', key_secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (
      expectedSig.length !== razorpay_signature.length ||
      !crypto.timingSafeEqual(Buffer.from(expectedSig, 'hex'), Buffer.from(razorpay_signature, 'hex'))
    ) {
      connection.release();
      return res.status(400).json({ success: false, error: 'Invalid Razorpay signature for membership payment.' });
    }

    const paymentEntity = await razorpay.payments.fetch(razorpay_payment_id);
    if (!paymentEntity || paymentEntity.status !== 'captured' || paymentEntity.order_id !== razorpay_order_id) {
      connection.release();
      return res.status(400).json({ success: false, error: 'Payment is not captured by Razorpay.' });
    }

    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT um.*, mp.duration_days, mp.name as plan_name
       FROM user_memberships um
       JOIN membership_plans mp ON um.plan_id = mp.id
       WHERE um.user_id = ? AND (um.id = ? OR um.razorpay_order_id = ?)
       FOR UPDATE`,
      [req.user.id, membershipId || 0, razorpay_order_id]
    );

    if (rows.length === 0) {
      await connection.rollback();
      connection.release();
      return res.status(404).json({ success: false, error: 'Membership subscription record not found.' });
    }

    const sub = rows[0];
    if (Number(paymentEntity.amount) !== Math.round(parseFloat(sub.amount_paid) * 100)) {
      await connection.rollback();
      connection.release();
      return res.status(400).json({ success: false, error: 'Membership payment amount mismatch.' });
    }

    // Expire any older active memberships cleanly before activating new one
    await connection.query(
      `UPDATE user_memberships SET status = 'expired' WHERE user_id = ? AND status = 'active' AND id != ?`,
      [req.user.id, sub.id]
    );

    await connection.query(
      `UPDATE user_memberships
       SET status = 'active',
           starts_at = NOW(),
           expires_at = DATE_ADD(NOW(), INTERVAL ? DAY),
           razorpay_payment_id = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [sub.duration_days, razorpay_payment_id, sub.id]
    );

    await connection.commit();
    connection.release();

    const activeMembership = await getActiveMembership(pool, req.user.id);

    await notifyUser(req, {
      userId: req.user.id,
      title: 'Welcome to Snakky Gold! 👑',
      message: `Your ${sub.plan_name} membership is now active. Enjoy free deliveries and exclusive Gold savings!`,
      type: 'promo',
      link: '/profile'
    });

    return res.json({
      success: true,
      message: `${sub.plan_name} activated successfully!`,
      activeMembership
    });
  } catch (err) {
    try { await connection.rollback(); } catch (_) {}
    connection.release();
    console.error('Verify subscription payment error:', err);
    return res.status(500).json({ success: false, error: 'Failed to verify Snakky Gold payment.' });
  }
};

exports.cancelMembership = async (req, res) => {
  try {
    const [result] = await pool.query(
      `UPDATE user_memberships SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND status = 'active'`,
      [req.user.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, error: 'No active Snakky Gold membership found.' });
    }
    return res.json({ success: true, message: 'Snakky Gold membership cancelled.' });
  } catch (err) {
    console.error('Cancel membership error:', err);
    return res.status(500).json({ success: false, error: 'Failed to cancel membership.' });
  }
};
