const crypto = require('crypto');
const Razorpay = require('razorpay');
const { pool } = require('../config/db');
const { createOrderFromCart, clearUserCart } = require('../utils/orderHelpers');
const { uploadImage } = require('../middleware/uploadMiddleware');

const INVALID_SECRET_MARKERS = ['REPLACE_ME', 'YOUR_WEBHOOK_SECRET', 'YOUR_KEY', 'YOUR_SECRET', 'undefined', 'null'];

function hasValidRazorpayCredentials(key_id, key_secret) {
  if (!key_id || !key_secret) return false;
  if (INVALID_SECRET_MARKERS.some(m => String(key_id).includes(m) || String(key_secret).includes(m))) {
    return false;
  }
  return String(key_id).startsWith('rzp_');
}

function isValidWebhookSecret(secret) {
  if (!secret) return false;
  return !INVALID_SECRET_MARKERS.some(m => String(secret).includes(m));
}

function safeTimingEqualHex(hexA, hexB) {
  if (!hexA || !hexB || typeof hexA !== 'string' || typeof hexB !== 'string') return false;
  if (hexA.length !== hexB.length || hexA.length % 2 !== 0) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(hexA, 'hex'), Buffer.from(hexB, 'hex'));
  } catch (_) {
    return false;
  }
}

/**
 * Initialize Razorpay SDK instance exclusively from backend environment variables
 */
function getRazorpayInstance() {
  const key_id = process.env.RAZORPAY_KEY_ID || '';
  const key_secret = process.env.RAZORPAY_KEY_SECRET || '';
  const isConfigured = hasValidRazorpayCredentials(key_id, key_secret);

  return {
    instance: isConfigured ? new Razorpay({ key_id, key_secret }) : null,
    key_id,
    key_secret,
    isConfigured
  };
}

/**
 * Helper: Record Payment Audit Log
 */
async function logPaymentAudit(connectionOrPool, { payment_id = null, order_id, user_id = null, action, performed_by = 'system', actor_id = null, details = {}, ip_address = null }) {
  try {
    await connectionOrPool.query(`
      INSERT INTO payment_audit_logs (payment_id, order_id, user_id, action, performed_by, actor_id, details, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      payment_id,
      order_id,
      user_id,
      action,
      performed_by,
      actor_id,
      typeof details === 'string' ? details : JSON.stringify(details),
      ip_address || null
    ]);
  } catch (err) {
    console.warn('Failed to record payment audit log:', err.message);
  }
}

/**
 * Helper: Fetch all payment_settings as key-value map
 */
async function getPaymentSettingsMap() {
  const [rows] = await pool.query('SELECT setting_key, setting_value FROM payment_settings');
  const map = {
    upi_id: '8123670980-2@ibl',
    upi_merchant_name: 'SNAKKY TECHNOLOGIES PVT LTD',
    upi_qr_image: '/uploads/qr/snakky_upi_qr.jpg',
    manual_upi_enabled: 'true',
    razorpay_enabled: 'true',
    cod_enabled: 'true',
    card_enabled: 'true',
    netbanking_enabled: 'true',
    payment_instructions: 'Scan the PhonePe QR code or pay to 8123670980-2@ibl using any UPI app (PhonePe, GPay, Paytm). After payment, enter your 12-digit UTR reference.'
  };
  rows.forEach(r => {
    map[r.setting_key] = r.setting_value;
  });
  return map;
}

/**
 * Shared transactional helper: finalize a verified & captured Razorpay payment.
 * Called ONLY after HMAC verification + live Razorpay capture confirmation (or verified webhook).
 */
async function confirmCapturedOnlinePayment(connection, {
  order,
  rzpOrderId,
  rzpPaymentId,
  rzpSignature = null,
  signatureVerified = false,
  paymentEntity = null,
  source = 'verify_endpoint',
  actorId = null,
  ipAddress = null
}) {
  const wasPendingPayment = order.status === 'pending_payment';

  // Ensure payment ID is not already bound to a different order
  if (rzpPaymentId) {
    const [dupRows] = await connection.query(
      'SELECT order_id FROM payments WHERE (razorpay_payment_id = ? OR gateway_payment_id = ?) AND order_id != ?',
      [rzpPaymentId, rzpPaymentId, order.id]
    );
    if (dupRows.length > 0) {
      const dupErr = new Error('Duplicate Razorpay payment ID detected across orders.');
      dupErr.status = 409;
      throw dupErr;
    }
  }

  // Verify captured entity matches amount, currency, order ID, and captured status
  if (paymentEntity) {
    const expectedPaise = Math.round(parseFloat(order.grand_total) * 100);
    if (paymentEntity.order_id && rzpOrderId && paymentEntity.order_id !== rzpOrderId) {
      const err = new Error('Payment order ID mismatch in Razorpay gateway record.');
      err.status = 400;
      throw err;
    }
    if (Number(paymentEntity.amount) !== expectedPaise) {
      const err = new Error(`Payment amount mismatch: expected ₹${order.grand_total}, received ₹${Number(paymentEntity.amount) / 100}.`);
      err.status = 400;
      throw err;
    }
    if (String(paymentEntity.currency || '').toUpperCase() !== 'INR') {
      const err = new Error('Currency mismatch: expected INR.');
      err.status = 400;
      throw err;
    }
    if (paymentEntity.status !== 'captured') {
      const err = new Error(`Payment is not captured by Razorpay (status: ${paymentEntity.status}).`);
      err.status = 400;
      throw err;
    }
  }

  // Mark order paid and move pending_payment -> placed for kitchen fulfillment
  await connection.query(`
    UPDATE orders 
    SET payment_status = 'paid',
        status = CASE WHEN status = 'pending_payment' THEN 'placed' ELSE status END,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `, [order.id]);

  // Update payment record with full gateway verification metadata
  await connection.query(`
    UPDATE payments 
    SET razorpay_payment_id = ?,
        gateway_payment_id = ?,
        razorpay_order_id = COALESCE(?, razorpay_order_id),
        gateway_order_id = COALESCE(?, gateway_order_id),
        razorpay_signature = COALESCE(?, razorpay_signature),
        status = 'paid',
        verification_status = 'verified',
        signature_verified = ?,
        captured_at = COALESCE(captured_at, CURRENT_TIMESTAMP),
        updated_at = CURRENT_TIMESTAMP
    WHERE order_id = ?
  `, [
    rzpPaymentId,
    rzpPaymentId,
    rzpOrderId || null,
    rzpOrderId || null,
    rzpSignature || null,
    signatureVerified ? 1 : 0,
    order.id
  ]);

  // Clear customer's active cart ONLY after verified payment capture
  if (wasPendingPayment) {
    await clearUserCart(connection, order.user_id, order.coupon_code);
  }

  await connection.query(`
    INSERT INTO notifications (user_id, title, message, type, link)
    VALUES (?, 'Payment Confirmed! 🎉', ?, 'order', ?)
  `, [
    order.user_id,
    `Your payment of ₹${order.grand_total} for order ${order.order_number} has been verified and confirmed via Razorpay.`,
    `/track/${order.order_number}`
  ]);

  await logPaymentAudit(connection, {
    order_id: order.id,
    user_id: order.user_id,
    action: source === 'webhook' ? 'webhook_payment_captured' : 'razorpay_payment_verified',
    performed_by: source === 'webhook' ? 'webhook' : 'customer',
    actor_id: actorId,
    details: {
      rzpOrderId,
      rzpPaymentId,
      amount: order.grand_total,
      method: paymentEntity?.method || order.payment_method,
      signatureVerified
    },
    ip_address: ipAddress
  });

  return { wasPendingPayment };
}

/**
 * Emit Socket.IO events after payment confirmation
 */
async function emitOrderPaidEvents(req, order, wasPendingPayment) {
  if (!req.io) return;

  if (req.io) {
    req.io.to(`user_${order.user_id}`).emit('user:notification', {
      title: 'Payment Confirmed! 🎉',
      message: `Your payment of ₹${order.grand_total} for order ${order.order_number} has been verified and confirmed via Razorpay.`,
      type: 'order',
      link: `/track/${order.order_number}`,
      is_read: 0,
      created_at: new Date().toISOString()
    });
  }

  req.io.to(`order_${order.order_number}`).emit('order:payment_verified', {
    orderId: order.order_number,
    status: 'paid'
  });
  req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:order_paid', {
    orderId: order.order_number
  });
  req.io.to('admin_room').emit('admin:order_updated', {
    orderId: order.order_number,
    status: 'paid'
  });

  if (wasPendingPayment) {
    try {
      const [restRows] = await pool.query(
        'SELECT id, name, logo_url, phone, address FROM restaurants WHERE id = ?',
        [order.restaurant_id]
      );
      const [ordRows] = await pool.query('SELECT * FROM orders WHERE id = ?', [order.id]);
      if (ordRows.length > 0 && restRows.length > 0) {
        req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:new_order', {
          order: ordRows[0],
          restaurant: restRows[0]
        });
        req.io.to('admin_room').emit('admin:new_order', {
          order: ordRows[0],
          restaurant: restRows[0]
        });
      }
    } catch (_) { }
  }
}

// ─────────────────────────────────────────────────────────────
// 1. POST /api/payments/create-order
//    Creates/reuses internal unpaid order from cart or orderId and creates genuine Razorpay Order via SDK.
// ─────────────────────────────────────────────────────────────
exports.createOrder = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const {
      orderId,
      order_id,
      order_number,
      pendingOrderId,
      addressId,
      deliveryInstructions = '',
      paymentMethod = 'RAZORPAY',
      scheduledFor,
      scheduled_for
    } = req.body;

    const { instance: razorpay, key_id, isConfigured } = getRazorpayInstance();
    if (!isConfigured || !razorpay) {
      connection.release();
      return res.status(503).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        error: 'Razorpay API credentials in backend/.env are missing or set to placeholder values. Set real RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to process online payments.'
      });
    }

    const normalizedMethod = String(paymentMethod || 'RAZORPAY').toUpperCase();
    if (normalizedMethod === 'COD') {
      connection.release();
      return res.status(400).json({
        success: false,
        error: 'Cash on Delivery must use POST /api/orders/create.'
      });
    }

    const allowedOnlineMethods = ['RAZORPAY', 'UPI', 'CARD', 'NETBANKING'];
    if (!allowedOnlineMethods.includes(normalizedMethod)) {
      connection.release();
      return res.status(400).json({
        success: false,
        error: 'Unsupported online payment method.'
      });
    }

    await connection.beginTransaction();

    const targetId = orderId || order_id || order_number || pendingOrderId;
    let order;

    if (targetId) {
      const isNumeric = /^\d+$/.test(String(targetId));
      const [orders] = await connection.query(`
        SELECT o.*, u.name as customer_name, u.email as customer_email, u.phone as customer_phone
        FROM orders o
        JOIN users u ON o.user_id = u.id
        WHERE (${isNumeric ? 'o.id = ?' : 'o.order_number = ?'})
        FOR UPDATE
      `, [targetId]);

      if (orders.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ success: false, error: 'Order not found.' });
      }

      order = orders[0];

      if (req.user.role !== 'admin' && order.user_id !== req.user.id) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({ success: false, error: 'You are not authorized to pay for this order.' });
      }
      if (order.payment_method === 'COD') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ success: false, error: 'COD orders do not use Razorpay gateway.' });
      }
      if (order.payment_status === 'paid') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ success: false, error: 'This order has already been paid.' });
      }
      if (order.status === 'cancelled') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ success: false, error: 'Cannot pay for a cancelled order.' });
      }
    } else {
      // Fresh checkout from cart: create order in pending_payment WITHOUT deleting cart items
      const created = await createOrderFromCart(connection, {
        userId: req.user.id,
        addressId,
        deliveryInstructions,
        paymentMethod: normalizedMethod,
        initialStatus: 'pending_payment',
        initialPaymentStatus: 'pending',
        scheduledFor: scheduledFor || scheduled_for || null
      });

      const [orders] = await connection.query(`
        SELECT o.*, u.name as customer_name, u.email as customer_email, u.phone as customer_phone
        FROM orders o
        JOIN users u ON o.user_id = u.id
        WHERE o.id = ?
      `, [created.orderId]);
      order = orders[0];
    }

    const orderTotal = parseFloat(order.grand_total);
    if (isNaN(orderTotal) || orderTotal <= 0) {
      await connection.rollback();
      connection.release();
      return res.status(400).json({ success: false, error: 'Invalid order amount.' });
    }

    const amountInPaise = Math.round(orderTotal * 100);

    // Call official Razorpay Node SDK - NEVER generate fake mock IDs on failure
    let rzpResponse;
    try {
      rzpResponse = await razorpay.orders.create({
        amount: amountInPaise,
        currency: 'INR',
        receipt: order.order_number,
        notes: {
          snakky_order_id: String(order.id),
          snakky_order_number: String(order.order_number),
          customer_id: String(order.user_id),
          customer_email: order.customer_email || '',
          payment_method: normalizedMethod
        }
      });
    } catch (sdkErr) {
      await connection.rollback();
      connection.release();
      console.error('Razorpay SDK orders.create error:', sdkErr);
      return res.status(502).json({
        success: false,
        code: 'RAZORPAY_ORDER_CREATION_FAILED',
        error: `Unable to initialize Razorpay payment order: ${sdkErr.error?.description || sdkErr.message}`
      });
    }

    const rzpOrderId = rzpResponse.id;

    // Reset payment status to pending for this retry/attempt
    await connection.query(
      "UPDATE orders SET payment_status = 'pending', payment_method = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [normalizedMethod, order.id]
    );

    const [existingPayments] = await connection.query('SELECT id FROM payments WHERE order_id = ?', [order.id]);

    if (existingPayments.length > 0) {
      await connection.query(`
        UPDATE payments 
        SET payment_method = ?,
            razorpay_order_id = ?,
            gateway_order_id = ?,
            amount = ?,
            currency = 'INR',
            status = 'pending',
            verification_status = 'pending',
            signature_verified = FALSE,
            updated_at = CURRENT_TIMESTAMP
        WHERE order_id = ?
      `, [normalizedMethod, rzpOrderId, rzpOrderId, orderTotal, order.id]);
    } else {
      await connection.query(`
        INSERT INTO payments (
          order_id, user_id, payment_method, razorpay_order_id, gateway_order_id,
          amount, currency, status, verification_status, signature_verified
        )
        VALUES (?, ?, ?, ?, ?, ?, 'INR', 'pending', 'pending', FALSE)
      `, [order.id, req.user.id, normalizedMethod, rzpOrderId, rzpOrderId, orderTotal]);
    }

    await logPaymentAudit(connection, {
      order_id: order.id,
      user_id: req.user.id,
      action: 'razorpay_order_created',
      performed_by: 'customer',
      actor_id: req.user.id,
      details: { rzpOrderId, amount: orderTotal, amountInPaise, paymentMethod: normalizedMethod },
      ip_address: req.ip
    });

    await connection.commit();
    connection.release();

    return res.json({
      success: true,
      razorpay_order_id: rzpOrderId,
      key_id,
      amount: amountInPaise,
      currency: 'INR',
      razorpayOrder: {
        id: rzpOrderId,
        amount: amountInPaise,
        currency: 'INR',
        key_id
      },
      order: {
        id: order.id,
        order_number: order.order_number,
        grand_total: orderTotal,
        status: order.status,
        payment_status: 'pending',
        payment_method: normalizedMethod,
        customer_name: order.customer_name,
        customer_email: order.customer_email,
        customer_phone: order.customer_phone
      }
    });
  } catch (error) {
    try { await connection.rollback(); } catch (_) { }
    connection.release();
    if (error.status) {
      return res.status(error.status).json({ success: false, error: error.message });
    }
    console.error('Create payment order error:', error);
    return res.status(500).json({ success: false, error: 'Failed to create payment order.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 2. POST /api/payments/verify
//    Genuine cryptographic HMAC-SHA256 + live Razorpay capture API verification.
// ─────────────────────────────────────────────────────────────
exports.verifyPayment = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const {
      orderId,
      order_id,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      signature
    } = req.body;

    const targetId = orderId || order_id;
    const rzpOrderId = razorpay_order_id;
    const rzpPaymentId = razorpay_payment_id;
    const rzpSignature = razorpay_signature || signature;

    if (!targetId || !rzpOrderId || !rzpPaymentId || !rzpSignature) {
      connection.release();
      return res.status(400).json({
        success: false,
        error: 'orderId, razorpay_order_id, razorpay_payment_id, and razorpay_signature are all required.'
      });
    }

    const { instance: razorpay, key_secret, isConfigured } = getRazorpayInstance();
    if (!isConfigured || !razorpay) {
      connection.release();
      return res.status(503).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        error: 'Razorpay credentials are not configured on the backend.'
      });
    }

    await connection.beginTransaction();

    const isNumeric = /^\d+$/.test(String(targetId));
    const [orders] = await connection.query(`
      SELECT o.*, u.name as customer_name, u.email as customer_email
      FROM orders o
      JOIN users u ON o.user_id = u.id
      WHERE (${isNumeric ? 'o.id = ?' : 'o.order_number = ?'})
      FOR UPDATE
    `, [targetId]);

    if (orders.length === 0) {
      await connection.rollback();
      connection.release();
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const order = orders[0];

    if (req.user && req.user.role !== 'admin' && order.user_id !== req.user.id) {
      await connection.rollback();
      connection.release();
      return res.status(403).json({ success: false, error: 'Unauthorized to verify payment for this order.' });
    }

    if (order.payment_method === 'COD') {
      await connection.rollback();
      connection.release();
      return res.status(400).json({ success: false, error: 'COD orders cannot be verified via Razorpay endpoint.' });
    }

    // Verify stored payment record matches the submitted Razorpay Order ID
    const [payRows] = await connection.query(
      'SELECT * FROM payments WHERE order_id = ? FOR UPDATE',
      [order.id]
    );

    if (payRows.length === 0) {
      await connection.rollback();
      connection.release();
      return res.status(400).json({ success: false, error: 'No payment initiation record exists for this order.' });
    }

    const storedPayment = payRows[0];

    // Idempotent check if already verified with this exact payment
    if (order.payment_status === 'paid') {
      if (storedPayment.razorpay_payment_id === rzpPaymentId || storedPayment.gateway_payment_id === rzpPaymentId) {
        await connection.commit();
        connection.release();
        return res.json({
          success: true,
          alreadyPaid: true,
          message: 'Payment has already been verified and captured.',
          orderId: order.order_number,
          orderDbId: order.id,
          paymentId: rzpPaymentId,
          status: 'paid',
          payment_status: 'paid'
        });
      }
      await connection.rollback();
      connection.release();
      return res.status(409).json({
        success: false,
        error: 'This order has already been paid with a different transaction.'
      });
    }

    const expectedOrderId = storedPayment.razorpay_order_id || storedPayment.gateway_order_id;
    if (!expectedOrderId || expectedOrderId !== rzpOrderId) {
      await connection.rollback();
      connection.release();
      return res.status(400).json({
        success: false,
        error: 'Razorpay order ID does not match the initiated payment order for this Snakky order.'
      });
    }

    // Step A: Strict HMAC-SHA256 cryptographic signature check (ZERO simulated/test bypass)
    const generatedSignature = crypto
      .createHmac('sha256', key_secret)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest('hex');

    if (!safeTimingEqualHex(generatedSignature, rzpSignature)) {
      await connection.query("UPDATE orders SET payment_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [order.id]);
      await connection.query(
        "UPDATE payments SET status = 'failed', verification_status = 'failed', signature_verified = FALSE, updated_at = CURRENT_TIMESTAMP WHERE order_id = ?",
        [order.id]
      );
      await logPaymentAudit(connection, {
        order_id: order.id,
        user_id: order.user_id,
        action: 'signature_verification_failed',
        performed_by: 'customer',
        actor_id: req.user ? req.user.id : null,
        details: { rzpOrderId, rzpPaymentId },
        ip_address: req.ip
      });
      await connection.commit();
      connection.release();
      return res.status(400).json({
        success: false,
        error: 'Razorpay payment verification failed: Invalid cryptographic signature.'
      });
    }

    // Step B: Authoritative verification via Razorpay Payments API (confirms amount, currency, order_id, status === 'captured')
    let paymentDetails;
    try {
      paymentDetails = await razorpay.payments.fetch(rzpPaymentId);
    } catch (fetchErr) {
      await logPaymentAudit(connection, {
        order_id: order.id,
        user_id: order.user_id,
        action: 'razorpay_api_fetch_failed',
        performed_by: 'system',
        actor_id: req.user ? req.user.id : null,
        details: { rzpOrderId, rzpPaymentId, error: fetchErr.message },
        ip_address: req.ip
      });
      await connection.commit();
      connection.release();
      return res.status(502).json({
        success: false,
        error: 'Could not confirm payment capture with Razorpay API. Order not marked as paid.'
      });
    }

    // Check amount, currency, order_id, and captured status
    let result;
    try {
      result = await confirmCapturedOnlinePayment(connection, {
        order,
        rzpOrderId,
        rzpPaymentId,
        rzpSignature,
        signatureVerified: true,
        paymentEntity: paymentDetails,
        source: 'verify_endpoint',
        actorId: req.user ? req.user.id : null,
        ipAddress: req.ip
      });
    } catch (verifyErr) {
      await connection.query("UPDATE orders SET payment_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [order.id]);
      await connection.query(
        "UPDATE payments SET status = 'failed', verification_status = 'failed', signature_verified = TRUE, updated_at = CURRENT_TIMESTAMP WHERE order_id = ?",
        [order.id]
      );
      await logPaymentAudit(connection, {
        order_id: order.id,
        user_id: order.user_id,
        action: 'payment_validation_failed',
        performed_by: 'system',
        actor_id: req.user ? req.user.id : null,
        details: { rzpOrderId, rzpPaymentId, reason: verifyErr.message },
        ip_address: req.ip
      });
      await connection.commit();
      connection.release();
      return res.status(verifyErr.status || 400).json({
        success: false,
        error: verifyErr.message
      });
    }

    await connection.commit();
    connection.release();

    await emitOrderPaidEvents(req, order, result.wasPendingPayment);

    return res.json({
      success: true,
      message: 'Razorpay payment verified and confirmed successfully.',
      orderId: order.order_number,
      orderDbId: order.id,
      paymentId: rzpPaymentId,
      status: 'paid',
      payment_status: 'paid'
    });
  } catch (error) {
    try { await connection.rollback(); } catch (_) { }
    connection.release();
    console.error('Verify payment error:', error);
    return res.status(500).json({ success: false, error: 'Payment verification failed.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 2B. POST /api/payments/mark-failed
//     Safely records failed attempt without affecting paid orders, COD, or cart.
// ─────────────────────────────────────────────────────────────
exports.markPaymentFailed = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { orderId, order_id, reason = 'Payment failed or cancelled by user', razorpay_payment_id = null } = req.body;
    const targetId = orderId || order_id;

    if (!targetId) {
      connection.release();
      return res.status(400).json({ success: false, error: 'orderId is required.' });
    }

    await connection.beginTransaction();

    const isNumeric = /^\d+$/.test(String(targetId));
    const [orders] = await connection.query(
      `SELECT * FROM orders WHERE (${isNumeric ? 'id = ?' : 'order_number = ?'}) FOR UPDATE`,
      [targetId]
    );

    if (orders.length === 0) {
      await connection.rollback();
      connection.release();
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const order = orders[0];
    if (req.user.role !== 'admin' && order.user_id !== req.user.id) {
      await connection.rollback();
      connection.release();
      return res.status(403).json({ success: false, error: 'Unauthorized.' });
    }

    if (order.payment_status === 'paid' || order.payment_method === 'COD') {
      await connection.commit();
      connection.release();
      return res.json({ success: true, status: order.payment_status });
    }

    await connection.query(
      "UPDATE orders SET payment_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [order.id]
    );
    await connection.query(
      "UPDATE payments SET status = 'failed', verification_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE order_id = ?",
      [order.id]
    );

    await logPaymentAudit(connection, {
      order_id: order.id,
      user_id: order.user_id,
      action: 'razorpay_payment_failed',
      performed_by: 'customer',
      actor_id: req.user.id,
      details: { reason, razorpay_payment_id },
      ip_address: req.ip
    });

    await connection.commit();
    connection.release();

    return res.json({
      success: true,
      orderId: order.order_number,
      payment_status: 'failed',
      message: 'Payment recorded as failed. Cart items remain preserved for retry.'
    });
  } catch (error) {
    try { await connection.rollback(); } catch (_) { }
    connection.release();
    console.error('Mark payment failed error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update payment failure status.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 3. POST /api/payments/webhook
//    Raw body HMAC-SHA256 verification + strict idempotency.
// ─────────────────────────────────────────────────────────────
exports.handleWebhook = async (req, res) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    if (!isValidWebhookSecret(webhookSecret)) {
      return res.status(503).json({
        success: false,
        error: 'Razorpay webhook secret is not configured in backend environment.'
      });
    }

    const signature = req.headers['x-razorpay-signature'];
    if (!signature) {
      return res.status(400).json({ success: false, error: 'Missing x-razorpay-signature header.' });
    }

    if (!req.rawBody || req.rawBody.length === 0) {
      return res.status(400).json({ success: false, error: 'Missing raw request body for webhook verification.' });
    }

    const expectedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(req.rawBody)
      .digest('hex');

    if (!safeTimingEqualHex(expectedSignature, String(signature))) {
      console.warn('⚠️ Razorpay webhook signature verification failed.');
      return res.status(400).json({ success: false, error: 'Invalid webhook signature.' });
    }

    const payload = typeof req.body === 'object' && req.body !== null ? req.body : JSON.parse(req.rawBody.toString('utf8'));
    const rawHashId = `evt_hash_${crypto.createHash('sha256').update(req.rawBody).digest('hex').slice(0, 32)}`;
    const eventId = req.headers['x-razorpay-event-id'] || payload.id || payload.event_id || rawHashId;
    const eventType = payload.event || 'unknown';

    // Deduplicate webhook delivery atomically using UNIQUE event_id
    try {
      await pool.query(`
        INSERT INTO payment_webhook_events (event_id, event_type, payload, signature, processed_status)
        VALUES (?, ?, ?, ?, 'processed')
      `, [eventId, eventType, JSON.stringify(payload), String(signature)]);
    } catch (dupErr) {
      if (dupErr.code === 'ER_DUP_ENTRY') {
        return res.json({ success: true, duplicate: true, message: 'Webhook event already processed (idempotent skipped).' });
      }
      throw dupErr;
    }

    console.log(`🔔 Verified Webhook received: ${eventType} [${eventId}]`);

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const paymentEntity = payload.payload?.payment?.entity;
      const orderEntity = payload.payload?.order?.entity;
      const rzpOrderId = paymentEntity?.order_id || orderEntity?.id;
      const rzpPaymentId = paymentEntity?.id;
      const notes = paymentEntity?.notes || orderEntity?.notes || {};

      const connection = await pool.getConnection();
      let finalizedOrder = null;
      let wasPendingPayment = false;

      try {
        await connection.beginTransaction();

        let order = null;
        if (rzpOrderId) {
          const [rows] = await connection.query(`
            SELECT o.* FROM orders o
            JOIN payments p ON o.id = p.order_id
            WHERE p.razorpay_order_id = ? OR p.gateway_order_id = ?
            FOR UPDATE
          `, [rzpOrderId, rzpOrderId]);
          if (rows.length > 0) order = rows[0];
        }
        if (!order && notes.snakky_order_id) {
          const [rows] = await connection.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [notes.snakky_order_id]);
          if (rows.length > 0) order = rows[0];
        }

        if (order && order.payment_method !== 'COD' && order.payment_status !== 'paid') {
          const entityToCheck = paymentEntity ? {
            order_id: rzpOrderId,
            amount: paymentEntity.amount,
            currency: paymentEntity.currency || 'INR',
            status: eventType === 'order.paid' ? (paymentEntity.status || 'captured') : paymentEntity.status,
            method: paymentEntity.method
          } : null;

          const confirmRes = await confirmCapturedOnlinePayment(connection, {
            order,
            rzpOrderId,
            rzpPaymentId,
            rzpSignature: null,
            signatureVerified: false,
            paymentEntity: entityToCheck,
            source: 'webhook',
            actorId: null
          });
          finalizedOrder = order;
          wasPendingPayment = confirmRes.wasPendingPayment;
        }

        await connection.commit();
      } catch (err) {
        await connection.rollback();
        console.error('Webhook order update validation error:', err.message);
        await pool.query(
          "UPDATE payment_webhook_events SET processed_status = 'failed' WHERE event_id = ?",
          [eventId]
        );
        return res.status(err.status || 500).json({ success: false, error: err.message });
      } finally {
        connection.release();
      }

      if (finalizedOrder) {
        await emitOrderPaidEvents(req, finalizedOrder, wasPendingPayment);
      }
    } else if (eventType === 'payment.failed') {
      const paymentEntity = payload.payload?.payment?.entity;
      const rzpOrderId = paymentEntity?.order_id;
      const notes = paymentEntity?.notes || {};

      let targetOrderId = notes.snakky_order_id || null;
      if (!targetOrderId && rzpOrderId) {
        const [pRows] = await pool.query(
          'SELECT order_id FROM payments WHERE razorpay_order_id = ? OR gateway_order_id = ? LIMIT 1',
          [rzpOrderId, rzpOrderId]
        );
        if (pRows.length > 0) targetOrderId = pRows[0].order_id;
      }

      if (targetOrderId) {
        await pool.query(
          "UPDATE orders SET payment_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND payment_status != 'paid' AND payment_method != 'COD'",
          [targetOrderId]
        );
        await pool.query(
          "UPDATE payments SET status = 'failed', verification_status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE order_id = ? AND status != 'paid'",
          [targetOrderId]
        );
      }
    }

    return res.json({ success: true, status: 'processed', eventId });
  } catch (err) {
    console.error('Webhook processing error:', err);
    return res.status(500).json({ success: false, error: 'Webhook processing error.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 4. GET /api/payments/status/:orderId
//    Authenticated payment status + optional Razorpay API reconciliation when pending.
// ─────────────────────────────────────────────────────────────
exports.getPaymentStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const isNumeric = /^\d+$/.test(String(orderId));

    const [orders] = await pool.query(`
      SELECT o.id, o.user_id, o.restaurant_id, o.order_number, o.coupon_code, o.grand_total,
             o.status, o.payment_status, o.payment_method, o.created_at
      FROM orders o
      WHERE (${isNumeric ? 'o.id = ?' : 'o.order_number = ?'})
    `, [orderId]);

    if (orders.length === 0) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    let order = orders[0];
    if (req.user && req.user.role !== 'admin' && order.user_id !== req.user.id) {
      return res.status(403).json({ success: false, error: 'Unauthorized to inspect this order payment status.' });
    }

    let [payments] = await pool.query(`
      SELECT id, payment_method, razorpay_order_id, gateway_order_id, razorpay_payment_id, gateway_payment_id,
             amount, currency, status, verification_status, signature_verified, captured_at, created_at
      FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1
    `, [order.id]);

    // If customer closed browser mid-payment, reconcile genuine status from Razorpay Orders API
    const paymentRec = payments[0];
    const { instance: razorpay, isConfigured } = getRazorpayInstance();
    const gatewayOrdId = paymentRec?.razorpay_order_id || paymentRec?.gateway_order_id;

    if (order.payment_method !== 'COD' && order.payment_status !== 'paid' && gatewayOrdId && isConfigured && razorpay) {
      try {
        const orderPayments = await razorpay.orders.fetchPayments(gatewayOrdId);
        const captured = (orderPayments?.items || []).find(p => p.status === 'captured');
        if (captured) {
          const connection = await pool.getConnection();
          let wasPendingPayment = false;
          try {
            await connection.beginTransaction();
            const [lockedOrders] = await connection.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [order.id]);
            const lockedOrder = lockedOrders[0];
            if (lockedOrder && lockedOrder.payment_status !== 'paid') {
              const confirmRes = await confirmCapturedOnlinePayment(connection, {
                order: lockedOrder,
                rzpOrderId: gatewayOrdId,
                rzpPaymentId: captured.id,
                rzpSignature: null,
                signatureVerified: false,
                paymentEntity: captured,
                source: 'status_reconciliation',
                actorId: req.user?.id || null,
                ipAddress: req.ip
              });
              wasPendingPayment = confirmRes.wasPendingPayment;
            }
            await connection.commit();
          } catch (reconcileErr) {
            await connection.rollback();
            console.warn('Payment status reconciliation skipped:', reconcileErr.message);
          } finally {
            connection.release();
          }

          await emitOrderPaidEvents(req, order, wasPendingPayment);

          // Reload updated snapshot
          const [updatedOrders] = await pool.query(`
            SELECT o.id, o.user_id, o.restaurant_id, o.order_number, o.grand_total,
                   o.status, o.payment_status, o.payment_method, o.created_at
            FROM orders o WHERE o.id = ?
          `, [order.id]);
          order = updatedOrders[0];
          [payments] = await pool.query(`
            SELECT id, payment_method, razorpay_order_id, gateway_order_id, razorpay_payment_id, gateway_payment_id,
                   amount, currency, status, verification_status, signature_verified, captured_at, created_at
            FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1
          `, [order.id]);
        }
      } catch (rzpSyncErr) {
        console.warn('Razorpay status fetch warning:', rzpSyncErr.message);
      }
    }

    const [manualSubmissions] = await pool.query(`
      SELECT id, utr_reference, amount, screenshot_url, status, admin_notes, created_at, verified_at
      FROM manual_payment_submissions WHERE order_id = ? ORDER BY id DESC LIMIT 1
    `, [order.id]);

    const { user_id: _uid, coupon_code: _cc, restaurant_id: _rid, ...safeOrder } = order;

    return res.json({
      success: true,
      order: safeOrder,
      payment: payments.length > 0 ? payments[0] : null,
      manualSubmission: manualSubmissions.length > 0 ? manualSubmissions[0] : null
    });
  } catch (error) {
    console.error('Get payment status error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve payment status.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 5. POST /api/payments/manual-submit (Customer Direct QR UPI submission)
// ─────────────────────────────────────────────────────────────
exports.submitManualPayment = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const {
      orderId,
      order_id,
      utrReference,
      utr_reference,
      utr_number,
      amount,
      upiIdUsed,
      addressId,
      deliveryInstructions = ''
    } = req.body;
    const targetId = orderId || order_id;
    const utr = (utrReference || utr_reference || utr_number || '').trim();

    if (!utr) {
      connection.release();
      return res.status(400).json({ success: false, error: 'UPI UTR / Transaction Reference is required.' });
    }

    await connection.beginTransaction();

    let order;
    let shouldClearCart = false;
    let couponCodeToClear = null;

    if (targetId) {
      const isNumeric = /^\d+$/.test(String(targetId));
      const [orders] = await connection.query(`
        SELECT * FROM orders WHERE (${isNumeric ? 'id = ?' : 'order_number = ?'}) FOR UPDATE
      `, [targetId]);

      if (orders.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({ success: false, error: 'Order not found.' });
      }

      order = orders[0];
      if (req.user.role !== 'admin' && order.user_id !== req.user.id) {
        await connection.rollback();
        connection.release();
        return res.status(403).json({ success: false, error: 'Unauthorized to submit payment for this order.' });
      }
      if (order.payment_status === 'paid') {
        await connection.rollback();
        connection.release();
        return res.status(400).json({ success: false, error: 'Order is already paid.' });
      }
      shouldClearCart = order.status === 'pending_payment';
      couponCodeToClear = order.coupon_code;
    } else {
      // Create order directly from cart for Manual QR submission
      const created = await createOrderFromCart(connection, {
        userId: req.user.id,
        addressId,
        deliveryInstructions,
        paymentMethod: 'UPI',
        initialStatus: 'placed',
        initialPaymentStatus: 'pending_verification',
        scheduledFor: req.body.scheduledFor || req.body.scheduled_for || null
      });
      const [orders] = await connection.query('SELECT * FROM orders WHERE id = ?', [created.orderId]);
      order = orders[0];
      shouldClearCart = true;
      couponCodeToClear = created.couponCode;
    }

    let screenshotUrl = null;
    if (req.file) {
      const uploaded = await uploadImage(req.file, 'snakky_payments', 'screenshots');
      screenshotUrl = uploaded ? uploaded.url : `/uploads/screenshots/${req.file.filename}`;
    } else if (typeof req.body.screenshot_url === 'string') {
      const rawUrl = req.body.screenshot_url.trim();
      if (/^(https?:\/\/|\/uploads\/)/i.test(rawUrl)) {
        screenshotUrl = rawUrl.slice(0, 500);
      }
    }

    const currentSettings = await getPaymentSettingsMap();
    const submissionAmount = parseFloat(order.grand_total);

    const [result] = await connection.query(`
      INSERT INTO manual_payment_submissions (order_id, user_id, upi_id_used, utr_reference, amount, screenshot_url, status)
      VALUES (?, ?, ?, ?, ?, ?, 'pending')
    `, [
      order.id,
      req.user.id,
      upiIdUsed || currentSettings.upi_id || '8123670980-2@ibl',
      utr,
      submissionAmount,
      screenshotUrl
    ]);

    await connection.query(`
      UPDATE orders 
      SET payment_status = 'pending_verification',
          payment_method = 'UPI',
          status = CASE WHEN status = 'pending_payment' THEN 'placed' ELSE status END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [order.id]);

    const [existingPayments] = await connection.query('SELECT id FROM payments WHERE order_id = ?', [order.id]);
    if (existingPayments.length > 0) {
      await connection.query(`
        UPDATE payments 
        SET payment_method = 'UPI', status = 'pending_verification', verification_status = 'pending', updated_at = CURRENT_TIMESTAMP
        WHERE order_id = ?
      `, [order.id]);
    } else {
      await connection.query(`
        INSERT INTO payments (order_id, user_id, payment_method, amount, currency, status, verification_status, signature_verified)
        VALUES (?, ?, 'UPI', ?, 'INR', 'pending_verification', 'pending', FALSE)
      `, [order.id, req.user.id, submissionAmount]);
    }

    if (shouldClearCart) {
      await clearUserCart(connection, order.user_id, couponCodeToClear);
    }

    await logPaymentAudit(connection, {
      order_id: order.id,
      user_id: req.user.id,
      action: 'manual_upi_submitted',
      performed_by: 'customer',
      actor_id: req.user.id,
      details: { submissionId: result.insertId, utr, amount: submissionAmount, screenshotUrl },
      ip_address: req.ip
    });

    await connection.commit();
    connection.release();

    if (req.io) {
      req.io.to('admin_room').emit('admin:manual_payment_pending', {
        submissionId: result.insertId,
        orderNumber: order.order_number,
        customerName: req.user.name,
        amount: submissionAmount,
        utr
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Payment reference submitted successfully. Our team will verify and confirm your order shortly.',
      submissionId: result.insertId,
      orderId: order.id,
      orderNumber: order.order_number,
      status: 'pending_verification',
      submission: {
        id: result.insertId,
        order_id: order.id,
        status: 'pending_verification',
        utr_reference: utr
      }
    });
  } catch (error) {
    try { await connection.rollback(); } catch (_) { }
    connection.release();
    if (error.status) {
      return res.status(error.status).json({ success: false, error: error.message });
    }
    console.error('Manual payment submit error:', error);
    return res.status(500).json({ success: false, error: 'Failed to submit manual payment reference.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 6. GET /api/payments/public-settings
// ─────────────────────────────────────────────────────────────
exports.getPublicPaymentSettings = async (req, res) => {
  try {
    const settings = await getPaymentSettingsMap();
    const { key_id, isConfigured } = getRazorpayInstance();

    return res.json({
      success: true,
      settings,
      razorpay_key_id: isConfigured ? key_id : '',
      razorpay_configured: isConfigured,
      upi: {
        vpa: settings.upi_id,
        merchant_name: settings.upi_merchant_name,
        qr_image: settings.upi_qr_image || null
      },
      payment_methods: {
        upi: settings.manual_upi_enabled === 'true',
        razorpay: settings.razorpay_enabled === 'true',
        cod: settings.cod_enabled !== 'false',
        card: settings.card_enabled !== 'false',
        netbanking: settings.netbanking_enabled !== 'false'
      },
      instructions: settings.payment_instructions,
      gateway: {
        razorpay_key_id: isConfigured ? key_id : '',
        configured: isConfigured
      }
    });
  } catch (error) {
    console.error('Public payment settings error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve payment settings.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 7. GET /api/admin/payments (Comprehensive Payment Management)
// ─────────────────────────────────────────────────────────────
exports.getAdminPayments = async (req, res) => {
  try {
    const { status, payment_method, search, page = 1, limit = 25 } = req.query;
    const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);

    const [metricsRows] = await pool.query(`
      SELECT 
        COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) as total_revenue,
        COUNT(CASE WHEN status = 'paid' THEN 1 END) as paid_count,
        COUNT(CASE WHEN status = 'paid' AND payment_method != 'COD' THEN 1 END) as online_paid_count,
        COUNT(CASE WHEN status = 'pending' OR status = 'pending_verification' THEN 1 END) as pending_count,
        COALESCE(SUM(CASE WHEN status = 'pending' OR status = 'pending_verification' THEN amount ELSE 0 END), 0) as pending_amount,
        COUNT(CASE WHEN status = 'failed' THEN 1 END) as failed_count,
        COUNT(CASE WHEN status = 'refunded' THEN 1 END) as refunded_count,
        COALESCE(SUM(CASE WHEN status = 'refunded' THEN amount ELSE 0 END), 0) as refunded_amount,
        COUNT(CASE WHEN payment_method = 'COD' THEN 1 END) as cod_count,
        COUNT(CASE WHEN payment_method = 'COD' AND status = 'pending' THEN 1 END) as cod_pending_count,
        COALESCE(SUM(CASE WHEN payment_method = 'COD' AND status = 'pending' THEN amount ELSE 0 END), 0) as cod_pending_amount
      FROM payments
    `);

    const metrics = metricsRows[0];

    const [manualPendingCount] = await pool.query(`
      SELECT COUNT(*) as count FROM manual_payment_submissions WHERE status = 'pending'
    `);
    metrics.pending_manual_submissions = manualPendingCount[0].count;

    let whereClause = '1=1';
    const params = [];

    if (status && status !== 'all') {
      whereClause += ' AND p.status = ?';
      params.push(status);
    }
    if (payment_method && payment_method !== 'all') {
      whereClause += ' AND p.payment_method = ?';
      params.push(payment_method);
    }
    if (search) {
      whereClause += ' AND (o.order_number LIKE ? OR u.name LIKE ? OR u.phone LIKE ? OR p.razorpay_payment_id LIKE ? OR p.razorpay_order_id LIKE ? OR p.gateway_payment_id LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s, s, s);
    }

    const [payments] = await pool.query(`
      SELECT 
        p.id, p.order_id, p.user_id, p.payment_method, p.razorpay_order_id, p.gateway_order_id,
        p.razorpay_payment_id, p.gateway_payment_id, p.razorpay_signature, p.amount, p.currency,
        p.status, p.verification_status, p.signature_verified, p.captured_at, p.created_at,
        o.order_number, o.status as order_status, o.grand_total,
        u.name as customer_name, u.email as customer_email, u.phone as customer_phone,
        r.name as restaurant_name
      FROM payments p
      JOIN orders o ON p.order_id = o.id
      JOIN users u ON p.user_id = u.id
      LEFT JOIN restaurants r ON o.restaurant_id = r.id
      WHERE ${whereClause}
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, parseInt(limit, 10), parseInt(offset, 10)]);

    const [manualSubmissions] = await pool.query(`
      SELECT 
        m.*, 
        o.order_number, o.grand_total,
        u.name as customer_name, u.email as customer_email, u.phone as customer_phone
      FROM manual_payment_submissions m
      JOIN orders o ON m.order_id = o.id
      JOIN users u ON m.user_id = u.id
      ORDER BY FIELD(m.status, 'pending') DESC, m.created_at DESC
      LIMIT 50
    `);

    const [auditLogs] = await pool.query(`
      SELECT a.*, o.order_number, u.name as user_name
      FROM payment_audit_logs a
      JOIN orders o ON a.order_id = o.id
      LEFT JOIN users u ON a.user_id = u.id
      ORDER BY a.created_at DESC
      LIMIT 30
    `);

    return res.json({
      success: true,
      metrics: {
        total_revenue: parseFloat(metrics.total_revenue),
        paid_count: parseInt(metrics.paid_count, 10),
        online_paid_count: parseInt(metrics.online_paid_count, 10),
        pending_count: parseInt(metrics.pending_count, 10),
        pending_amount: parseFloat(metrics.pending_amount),
        failed_count: parseInt(metrics.failed_count, 10),
        refunded_count: parseInt(metrics.refunded_count, 10),
        refunded_amount: parseFloat(metrics.refunded_amount),
        cod_count: parseInt(metrics.cod_count, 10),
        cod_pending_count: parseInt(metrics.cod_pending_count, 10),
        cod_pending_amount: parseFloat(metrics.cod_pending_amount),
        pending_manual_submissions: parseInt(metrics.pending_manual_submissions, 10)
      },
      payments,
      manualSubmissions,
      auditLogs
    });
  } catch (error) {
    console.error('Admin get payments error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve admin payment records.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 8. POST /api/admin/payments/manual/:id/approve
//    Strictly for Direct QR submissions (cannot override Razorpay online gateway orders).
// ─────────────────────────────────────────────────────────────
exports.approveManualPayment = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
    const { notes } = req.body;

    const [submissions] = await connection.query(`
      SELECT m.*, o.order_number, o.restaurant_id, o.payment_method, p.razorpay_order_id
      FROM manual_payment_submissions m
      JOIN orders o ON m.order_id = o.id
      LEFT JOIN payments p ON o.id = p.order_id
      WHERE m.id = ? FOR UPDATE
    `, [id]);

    if (submissions.length === 0) {
      connection.release();
      return res.status(404).json({ success: false, error: 'Submission not found.' });
    }

    const sub = submissions[0];

    if (sub.razorpay_order_id || ['RAZORPAY', 'CARD', 'NETBANKING'].includes(String(sub.payment_method).toUpperCase())) {
      connection.release();
      return res.status(403).json({
        success: false,
        error: 'Admins are not permitted to manually mark an unverified Razorpay online payment as PAID.'
      });
    }

    if (sub.status === 'approved') {
      connection.release();
      return res.status(400).json({ success: false, error: 'Submission has already been approved.' });
    }

    await connection.beginTransaction();

    await connection.query(`
      UPDATE manual_payment_submissions 
      SET status = 'approved', admin_notes = ?, verified_by = ?, verified_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [notes || 'Approved by Admin', req.user.id, id]);

    await connection.query(`
      UPDATE orders 
      SET payment_status = 'paid', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [sub.order_id]);

    await connection.query(`
      UPDATE payments 
      SET status = 'paid',
          verification_status = 'verified',
          payment_method = 'UPI',
          captured_at = CURRENT_TIMESTAMP, 
          updated_at = CURRENT_TIMESTAMP
      WHERE order_id = ?
    `, [sub.order_id]);

    await connection.query(`
      INSERT INTO notifications (user_id, title, message, type, link)
      VALUES (?, 'UPI Payment Approved! 🎉', ?, 'order', ?)
    `, [
      sub.user_id,
      `Your manual UPI payment (UTR: ${sub.utr_reference}) for order ${sub.order_number} has been verified and confirmed!`,
      `/track/${sub.order_number}`
    ]);

    await logPaymentAudit(connection, {
      order_id: sub.order_id,
      user_id: sub.user_id,
      action: 'manual_payment_approved',
      performed_by: 'admin',
      actor_id: req.user.id,
      details: { submissionId: sub.id, utr: sub.utr_reference, adminNotes: notes }
    });

    await connection.commit();
    connection.release();

    if (req.io) {
      req.io.to(`user_${sub.user_id}`).emit('user:notification', {
        title: 'UPI Payment Approved! 🎉',
        message: `Your manual UPI payment (UTR: ${sub.utr_reference}) for order ${sub.order_number} has been verified and confirmed!`,
        type: 'order',
        link: `/track/${sub.order_number}`,
        is_read: 0,
        created_at: new Date().toISOString()
      });
      req.io.to(`order_${sub.order_number}`).emit('order:payment_verified', {
        orderId: sub.order_number,
        status: 'paid'
      });
      req.io.to(`restaurant_${sub.restaurant_id}`).emit('restaurant:order_paid', {
        orderId: sub.order_number
      });
    }

    return res.json({
      success: true,
      message: `Manual UPI payment approved for order ${sub.order_number}. Order marked as paid.`
    });
  } catch (error) {
    try { await connection.rollback(); } catch (_) { }
    connection.release();
    console.error('Approve manual payment error:', error);
    return res.status(500).json({ success: false, error: 'Failed to approve manual payment.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 9. POST /api/admin/payments/manual/:id/reject
// ─────────────────────────────────────────────────────────────
exports.rejectManualPayment = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!reason || !reason.trim()) {
      connection.release();
      return res.status(400).json({ success: false, error: 'Rejection reason is required.' });
    }

    const [submissions] = await connection.query(`
      SELECT m.*, o.order_number
      FROM manual_payment_submissions m
      JOIN orders o ON m.order_id = o.id
      WHERE m.id = ? FOR UPDATE
    `, [id]);

    if (submissions.length === 0) {
      connection.release();
      return res.status(404).json({ success: false, error: 'Submission not found.' });
    }

    const sub = submissions[0];

    await connection.beginTransaction();

    await connection.query(`
      UPDATE manual_payment_submissions 
      SET status = 'rejected', admin_notes = ?, verified_by = ?, verified_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [reason.trim(), req.user.id, id]);

    await connection.query(`
      UPDATE orders 
      SET payment_status = 'failed', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [sub.order_id]);

    await connection.query(`
      UPDATE payments 
      SET status = 'failed', verification_status = 'failed', updated_at = CURRENT_TIMESTAMP
      WHERE order_id = ?
    `, [sub.order_id]);

    await connection.query(`
      INSERT INTO notifications (user_id, title, message, type, link)
      VALUES (?, 'Payment Verification Failed ⚠️', ?, 'order', ?)
    `, [
      sub.user_id,
      `Your UPI payment reference for order ${sub.order_number} could not be verified: ${reason.trim()}. Please retry payment.`,
      `/track/${sub.order_number}`
    ]);

    await logPaymentAudit(connection, {
      order_id: sub.order_id,
      user_id: sub.user_id,
      action: 'manual_payment_rejected',
      performed_by: 'admin',
      actor_id: req.user.id,
      details: { submissionId: sub.id, utr: sub.utr_reference, reason }
    });

    await connection.commit();
    connection.release();

    if (req.io) {
      req.io.to(`user_${sub.user_id}`).emit('user:notification', {
        title: 'Payment Verification Failed ⚠️',
        message: `Your UPI payment reference for order ${sub.order_number} could not be verified: ${reason.trim()}. Please retry payment.`,
        type: 'order',
        link: `/track/${sub.order_number}`,
        is_read: 0,
        created_at: new Date().toISOString()
      });
      req.io.to(`order_${sub.order_number}`).emit('order:payment_failed', {
        orderId: sub.order_number,
        reason: reason.trim()
      });
    }

    return res.json({
      success: true,
      message: `Manual UPI payment rejected for order ${sub.order_number}. Customer notified.`
    });
  } catch (error) {
    try { await connection.rollback(); } catch (_) { }
    connection.release();
    console.error('Reject manual payment error:', error);
    return res.status(500).json({ success: false, error: 'Failed to reject manual payment.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 10. GET & PUT /api/admin/payments/settings
// ─────────────────────────────────────────────────────────────
exports.getAdminPaymentSettings = async (req, res) => {
  try {
    const settings = await getPaymentSettingsMap();
    const { key_id, isConfigured } = getRazorpayInstance();

    return res.json({
      success: true,
      settings: {
        ...settings,
        razorpay_key_id: isConfigured ? key_id : '',
        razorpay_configured: isConfigured
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to load payment settings.' });
  }
};

exports.updateAdminPaymentSettings = async (req, res) => {
  try {
    const updates = req.body;
    const allowedKeys = [
      'upi_id',
      'upi_merchant_name',
      'upi_qr_image',
      'upi_enabled',
      'upi_qr_enabled',
      'manual_upi_enabled',
      'razorpay_enabled',
      'cod_enabled',
      'card_enabled',
      'netbanking_enabled',
      'payment_instructions'
    ];

    for (const [k, v] of Object.entries(updates)) {
      if (allowedKeys.includes(k) && v !== undefined) {
        await pool.query(`
          INSERT INTO payment_settings (setting_key, setting_value)
          VALUES (?, ?)
          ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
        `, [k, String(v)]);

        await pool.query(`
          INSERT INTO settings (key_name, value)
          VALUES (?, ?)
          ON DUPLICATE KEY UPDATE value = VALUES(value)
        `, [k, String(v)]);
      }
    }

    return res.json({
      success: true,
      message: 'Payment settings updated successfully.'
    });
  } catch (error) {
    console.error('Update payment settings error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update payment settings.' });
  }
};

// ─────────────────────────────────────────────────────────────
// 11. POST /api/admin/payments/upload-qr
// ─────────────────────────────────────────────────────────────
exports.uploadQrCode = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No QR code image uploaded.' });
    }

    const uploaded = await uploadImage(req.file, 'snakky_qr', 'qr');
    const qrUrl = uploaded ? uploaded.url : `/uploads/qr/${req.file.filename}`;

    await pool.query(`
      INSERT INTO payment_settings (setting_key, setting_value)
      VALUES ('upi_qr_image', ?)
      ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
    `, [qrUrl]);

    await pool.query(`
      INSERT INTO settings (key_name, value)
      VALUES ('upi_qr_image', ?)
      ON DUPLICATE KEY UPDATE value = VALUES(value)
    `, [qrUrl]);

    return res.json({
      success: true,
      message: 'UPI QR code image uploaded and updated successfully.',
      qrUrl
    });
  } catch (error) {
    console.error('Upload QR code error:', error);
    return res.status(500).json({ success: false, error: 'Failed to upload QR code.' });
  }
};
