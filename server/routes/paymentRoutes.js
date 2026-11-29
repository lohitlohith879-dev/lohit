/**
 * paymentRoutes.js — Razorpay payment routes for SNAKKY Neon PostgreSQL backend
 */

const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { uploadScreenshot, uploadImage } = require('../middleware/upload');

// ─── Razorpay helpers ────────────────────────────────────────────────────────

const PLACEHOLDER_MARKERS = ['REPLACE_ME', 'YOUR_KEY', 'YOUR_SECRET', 'undefined', 'null', 'test_REPLACE'];

function isValidRazorpayConfig(keyId, keySecret) {
  if (!keyId || !keySecret) return false;
  for (const m of PLACEHOLDER_MARKERS) {
    if (String(keyId).includes(m) || String(keySecret).includes(m)) return false;
  }
  return String(keyId).startsWith('rzp_');
}

function getRazorpay() {
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
  if (!isValidRazorpayConfig(keyId, keySecret)) {
    return { instance: null, keyId, isConfigured: false };
  }
  const Razorpay = require('razorpay');
  return { instance: new Razorpay({ key_id: keyId, key_secret: keySecret }), keyId, isConfigured: true };
}

function verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, signature) {
  const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
  const body = `${razorpayOrderId}|${razorpayPaymentId}`;
  const expected = crypto.createHmac('sha256', keySecret).update(body).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'));
  } catch (_) {
    return false;
  }
}

// ─── GET /api/payments/public-settings ───────────────────────────────────────
router.get('/public-settings', async (req, res) => {
  try {
    const rows = await db.getAll('SELECT key, value FROM settings');
    const map = {};
    rows.forEach(r => { map[r.key] = r.value; });

    const { keyId, isConfigured } = getRazorpay();

    res.json({
      success: true,
      upi_enabled: map.upi_enabled || 'true',
      manual_upi_enabled: map.manual_upi_enabled || 'true',
      razorpay_enabled: map.razorpay_enabled || 'true',
      upi_id: map.upi_id || '',
      upi_merchant_name: map.upi_merchant_name || 'SNAKKY',
      upi_qr_image: map.upi_qr_image || '',
      upi_qr_enabled: map.upi_qr_enabled || 'true',
      cod_enabled: map.cod_enabled || 'true',
      card_enabled: map.card_enabled || 'true',
      netbanking_enabled: map.netbanking_enabled || 'true',
      payment_instructions: map.payment_instructions || 'Pay via UPI and enter your UTR reference number.',
      razorpay_key_id: isConfigured ? keyId : '',
      razorpay_configured: isConfigured
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── GET /api/payments/platform-settings ─────────────────────────────────────
router.get('/platform-settings', async (req, res) => {
  try {
    const rows = await db.getAll('SELECT key, value FROM settings');
    const map = {};
    rows.forEach(r => { map[r.key] = r.value; });
    const { keyId, isConfigured } = getRazorpay();
    res.json({
      success: true,
      ...map,
      razorpay_key_id: isConfigured ? keyId : '',
      razorpay_configured: isConfigured
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── POST /api/payments/create-order ─────────────────────────────────────────
router.post('/create-order', authenticateToken, async (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId) return res.status(400).json({ success: false, error: 'orderId is required' });

    const order = await db.getOne(
      'SELECT * FROM orders WHERE id = $1 AND user_id = $2',
      [orderId, req.user.id]
    );
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    const { instance, keyId, isConfigured } = getRazorpay();

    if (!isConfigured || !instance) {
      return res.json({
        success: true,
        razorpayOrderId: `rzp_mock_${orderId}`,
        amount: Math.round(order.grand_total * 100),
        currency: 'INR',
        keyId: keyId || 'rzp_test_UNCONFIGURED',
        isConfigured: false
      });
    }

    const amountPaise = Math.round(order.grand_total * 100);

    const rzpOrder = await new Promise((resolve, reject) => {
      instance.orders.create({
        amount: amountPaise,
        currency: 'INR',
        receipt: orderId,
        notes: { snakky_order_id: orderId, customer_id: req.user.id }
      }, (err, result) => {
        if (err) reject(err);
        else resolve(result);
      });
    });

    const existing = await db.getOne('SELECT id FROM payments WHERE order_id = $1', [orderId]);
    if (existing) {
      await db.run('UPDATE payments SET razorpay_order_id = $1 WHERE order_id = $2', [rzpOrder.id, orderId]);
    }

    res.json({
      success: true,
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      keyId,
      isConfigured: true
    });
  } catch (err) {
    console.error('create-order error:', err);
    res.status(500).json({
      success: false,
      error: 'Internal error creating payment order',
      detail: err.error?.description
    });
  }
});

// ─── POST /api/payments/verify ────────────────────────────────────────────────
router.post('/verify', authenticateToken, async (req, res) => {
  try {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({ success: false, error: 'Missing required payment verification fields' });
    }

    const order = await db.getOne(
      'SELECT * FROM orders WHERE id = $1 AND user_id = $2',
      [orderId, req.user.id]
    );
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    if (order.payment_status === 'paid') {
      return res.json({ success: true, message: 'Payment already verified', alreadyPaid: true });
    }

    const { isConfigured } = getRazorpay();
    if (!isConfigured) {
      return res.status(503).json({ success: false, error: 'Razorpay is not configured on the server' });
    }

    const signatureValid = verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature);
    if (!signatureValid) {
      console.warn(`[PAYMENT] Signature verification FAILED for order ${orderId}`);
      await db.run(
        `UPDATE payments SET status = 'failed', razorpay_order_id = $1, razorpay_payment_id = $2 WHERE order_id = $3`,
        [razorpayOrderId, razorpayPaymentId, orderId]
      );
      return res.status(400).json({ success: false, error: 'Payment signature verification failed. Payment not accepted.' });
    }

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE payments
         SET razorpay_order_id = $1,
             razorpay_payment_id = $2,
             razorpay_signature = $3,
             status = 'paid'
         WHERE order_id = $4`,
        [razorpayOrderId, razorpayPaymentId, razorpaySignature, orderId]
      );

      await tx.run(
        `UPDATE orders
         SET payment_status = 'paid',
             status = CASE WHEN status = 'placed' THEN 'accepted' ELSE status END,
             updated_at = NOW()
         WHERE id = $1`,
        [orderId]
      );
    });

    if (req.io) {
      req.io.to(`order_${orderId}`).emit('order:payment_confirmed', { orderId, paymentStatus: 'paid' });
      req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:new_order', { orderId });
      req.io.to('admin_room').emit('admin:payment_confirmed', { orderId });
    }

    console.log(`[PAYMENT] ✅ Payment verified for order ${orderId} — Razorpay ${razorpayPaymentId}`);
    return res.json({ success: true, message: 'Payment verified and confirmed', orderId, paymentStatus: 'paid' });

  } catch (err) {
    console.error('verify payment error:', err);
    res.status(500).json({ success: false, error: 'Internal error during payment verification' });
  }
});

// ─── POST /api/payments/mark-failed ──────────────────────────────────────────
router.post('/mark-failed', authenticateToken, async (req, res) => {
  try {
    const { orderId, razorpayOrderId } = req.body;
    if (!orderId) return res.status(400).json({ success: false, error: 'orderId is required' });

    const order = await db.getOne(
      'SELECT * FROM orders WHERE id = $1 AND user_id = $2',
      [orderId, req.user.id]
    );
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    if (order.payment_status === 'paid') {
      return res.status(400).json({ success: false, error: 'Cannot mark a paid order as failed' });
    }

    await db.run(
      `UPDATE payments SET status = 'failed', razorpay_order_id = COALESCE($1::text, razorpay_order_id) WHERE order_id = $2`,
      [razorpayOrderId || null, orderId]
    );

    return res.json({ success: true, message: 'Payment failure recorded' });
  } catch (err) {
    console.error('mark-failed error:', err);
    res.status(500).json({ success: false, error: 'Internal error' });
  }
});

// ─── POST /api/payments/webhook ───────────────────────────────────────────────
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    const signature = req.headers['x-razorpay-signature'] || '';

    if (!webhookSecret || PLACEHOLDER_MARKERS.some(m => webhookSecret.includes(m))) {
      console.warn('[WEBHOOK] Webhook secret not configured, skipping verification');
      return res.status(200).json({ received: true });
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body));
    const expectedSig = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const sigValid = (() => {
      try { return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expectedSig, 'hex')); }
      catch (_) { return false; }
    })();

    if (!sigValid) {
      console.warn('[WEBHOOK] Invalid webhook signature');
      return res.status(400).json({ error: 'Invalid webhook signature' });
    }

    const event = JSON.parse(rawBody.toString());
    const eventType = event.event;
    const payload = event.payload;

    if (eventType === 'payment.captured') {
      const paymentEntity = payload?.payment?.entity;
      const rzpOrderId = paymentEntity?.order_id;
      const rzpPaymentId = paymentEntity?.id;

      if (rzpOrderId && rzpPaymentId) {
        const payment = await db.getOne('SELECT * FROM payments WHERE razorpay_order_id = $1', [rzpOrderId]);
        if (payment && payment.status !== 'paid') {
          await db.transaction(async (tx) => {
            await tx.run(
              `UPDATE payments SET razorpay_payment_id = $1, status = 'paid' WHERE razorpay_order_id = $2`,
              [rzpPaymentId, rzpOrderId]
            );
            await tx.run(
              `UPDATE orders SET payment_status = 'paid', updated_at = NOW() WHERE id = $1`,
              [payment.order_id]
            );
          });
          console.log(`[WEBHOOK] ✅ payment.captured processed for order ${payment.order_id}`);
        }
      }
    } else if (eventType === 'payment.failed') {
      const paymentEntity = payload?.payment?.entity;
      const rzpOrderId = paymentEntity?.order_id;
      if (rzpOrderId) {
        await db.run(
          `UPDATE payments SET status = 'failed' WHERE razorpay_order_id = $1 AND status = 'pending'`,
          [rzpOrderId]
        );
      }
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[WEBHOOK] Error:', err);
    return res.status(500).json({ error: 'Webhook processing error' });
  }
});

// ─── GET /api/payments/status/:orderId ───────────────────────────────────────
router.get('/status/:orderId', authenticateToken, async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await db.getOne('SELECT * FROM orders WHERE id = $1', [orderId]);
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    if (order.user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    const payment = await db.getOne('SELECT * FROM payments WHERE order_id = $1', [orderId]);

    return res.json({
      success: true,
      order: {
        id: order.id,
        status: order.status,
        payment_status: order.payment_status,
        payment_method: order.payment_method,
        grand_total: order.grand_total
      },
      payment: payment ? {
        id: payment.id,
        status: payment.status,
        razorpay_order_id: payment.razorpay_order_id,
        razorpay_payment_id: payment.razorpay_payment_id
      } : null
    });
  } catch (err) {
    console.error('payment status error:', err);
    res.status(500).json({ success: false, error: 'Internal error' });
  }
});

// ─── POST /api/payments/manual-submit ────────────────────────────────────────
router.post('/manual-submit', authenticateToken, uploadScreenshot.single('screenshot'), async (req, res) => {
  try {
    const { orderId, utrReference, upiId } = req.body;
    if (!orderId || !utrReference) {
      return res.status(400).json({ success: false, error: 'orderId and utrReference are required' });
    }

    const order = await db.getOne(
      'SELECT * FROM orders WHERE id = $1 AND user_id = $2',
      [orderId, req.user.id]
    );
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    if (order.payment_status === 'paid') {
      return res.status(400).json({ success: false, error: 'Order is already paid' });
    }

    let screenshotUrl = null;
    if (req.file) {
      const uploaded = await uploadImage(req.file, 'snakky/payment_screenshots');
      screenshotUrl = uploaded?.url || null;
    }

    const manualData = JSON.stringify({
      utr_reference: utrReference,
      upi_id: upiId || '',
      screenshot_url: screenshotUrl,
      submitted_at: new Date().toISOString()
    });

    await db.run(
      `UPDATE payments
       SET status = 'pending_verification',
           razorpay_order_id = COALESCE(razorpay_order_id, $1),
           razorpay_signature = $2
       WHERE order_id = $3`,
      [`manual_${orderId}`, manualData, orderId]
    );

    await db.run(`UPDATE orders SET payment_status = 'pending' WHERE id = $1`, [orderId]);

    if (req.io) {
      req.io.to('admin_room').emit('admin:manual_payment_submitted', {
        orderId, utrReference, screenshotUrl,
        customerName: req.user.name, amount: order.grand_total
      });
    }

    return res.json({
      success: true,
      message: 'Manual payment submitted successfully. Our team will verify within 30 minutes.',
      orderId, screenshotUrl
    });
  } catch (err) {
    console.error('manual-submit error:', err);
    res.status(500).json({ success: false, error: 'Failed to submit manual payment' });
  }
});

module.exports = router;
