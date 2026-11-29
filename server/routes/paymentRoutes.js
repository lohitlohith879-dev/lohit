/**
 * paymentRoutes.js — Razorpay payment routes for SNAKKY SQLite backend
 *
 * Endpoints:
 *  POST /api/payments/create-order      — Create Razorpay order (server-side amount)
 *  POST /api/payments/verify            — Verify HMAC-SHA256 signature
 *  POST /api/payments/mark-failed       — Record payment failure
 *  POST /api/payments/webhook           — Razorpay webhook handler
 *  GET  /api/payments/status/:orderId   — Payment/order status
 *  POST /api/payments/manual-submit     — Manual UPI reference + screenshot
 *  GET  /api/payments/public-settings   — Public payment config (no secrets)
 */

const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { uploadScreenshot, uploadImage } = require('../middleware/upload');
const { v4: uuidv4 } = require('uuid');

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
router.get('/public-settings', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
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
});

// ─── GET /api/platform/settings (alias for frontend) ─────────────────────────
router.get('/platform-settings', (req, res) => {
  // forward to public-settings logic
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  rows.forEach(r => { map[r.key] = r.value; });
  const { keyId, isConfigured } = getRazorpay();
  res.json({
    success: true,
    ...map,
    razorpay_key_id: isConfigured ? keyId : '',
    razorpay_configured: isConfigured
  });
});

// ─── POST /api/payments/create-order ─────────────────────────────────────────
router.post('/create-order', authenticateToken, (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId) return res.status(400).json({ success: false, error: 'orderId is required' });

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(orderId, req.user.id);
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    const { instance, keyId, isConfigured } = getRazorpay();

    if (!isConfigured || !instance) {
      // Razorpay not configured — return a mock order for development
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

    instance.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: orderId,
      notes: { snakky_order_id: orderId, customer_id: req.user.id }
    }, (err, rzpOrder) => {
      if (err) {
        console.error('Razorpay order creation error:', err);
        return res.status(500).json({ success: false, error: 'Failed to create Razorpay order', detail: err.error?.description });
      }

      // Store the Razorpay order ID in the payments table
      const existing = db.prepare('SELECT id FROM payments WHERE order_id = ?').get(orderId);
      if (existing) {
        db.prepare('UPDATE payments SET razorpay_order_id = ? WHERE order_id = ?').run(rzpOrder.id, orderId);
      }

      res.json({
        success: true,
        razorpayOrderId: rzpOrder.id,
        amount: rzpOrder.amount,
        currency: rzpOrder.currency,
        keyId,
        isConfigured: true
      });
    });
  } catch (err) {
    console.error('create-order error:', err);
    res.status(500).json({ success: false, error: 'Internal error creating payment order' });
  }
});

// ─── POST /api/payments/verify ────────────────────────────────────────────────
router.post('/verify', authenticateToken, (req, res) => {
  try {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({ success: false, error: 'Missing required payment verification fields' });
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(orderId, req.user.id);
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    if (order.payment_status === 'paid') {
      return res.json({ success: true, message: 'Payment already verified', alreadyPaid: true });
    }

    // ── Cryptographic HMAC-SHA256 signature verification ──────────────────
    const { isConfigured } = getRazorpay();
    if (!isConfigured) {
      return res.status(503).json({ success: false, error: 'Razorpay is not configured on the server' });
    }

    const signatureValid = verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature);
    if (!signatureValid) {
      console.warn(`[PAYMENT] Signature verification FAILED for order ${orderId}`);
      // Mark payment as failed
      db.prepare("UPDATE payments SET status = 'failed', razorpay_order_id = ?, razorpay_payment_id = ? WHERE order_id = ?")
        .run(razorpayOrderId, razorpayPaymentId, orderId);
      return res.status(400).json({ success: false, error: 'Payment signature verification failed. Payment not accepted.' });
    }

    // ── Signature valid — update DB ───────────────────────────────────────
    const confirmTransaction = db.transaction(() => {
      db.prepare(`
        UPDATE payments
        SET razorpay_order_id = ?,
            razorpay_payment_id = ?,
            razorpay_signature = ?,
            status = 'paid'
        WHERE order_id = ?
      `).run(razorpayOrderId, razorpayPaymentId, razorpaySignature, orderId);

      db.prepare(`
        UPDATE orders
        SET payment_status = 'paid',
            status = CASE WHEN status = 'placed' THEN 'accepted' ELSE status END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(orderId);
    });

    confirmTransaction();

    // Broadcast real-time update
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
router.post('/mark-failed', authenticateToken, (req, res) => {
  try {
    const { orderId, razorpayOrderId, reason } = req.body;
    if (!orderId) return res.status(400).json({ success: false, error: 'orderId is required' });

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(orderId, req.user.id);
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    if (order.payment_status === 'paid') {
      return res.status(400).json({ success: false, error: 'Cannot mark a paid order as failed' });
    }

    db.prepare("UPDATE payments SET status = 'failed', razorpay_order_id = COALESCE(?, razorpay_order_id) WHERE order_id = ?")
      .run(razorpayOrderId || null, orderId);

    return res.json({ success: true, message: 'Payment failure recorded' });
  } catch (err) {
    console.error('mark-failed error:', err);
    res.status(500).json({ success: false, error: 'Internal error' });
  }
});

// ─── POST /api/payments/webhook ───────────────────────────────────────────────
router.post('/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    const signature = req.headers['x-razorpay-signature'] || '';

    if (!webhookSecret || PLACEHOLDER_MARKERS.some(m => webhookSecret.includes(m))) {
      console.warn('[WEBHOOK] Webhook secret not configured, skipping verification');
      return res.status(200).json({ received: true });
    }

    // Verify webhook signature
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
        const payment = db.prepare('SELECT * FROM payments WHERE razorpay_order_id = ?').get(rzpOrderId);
        if (payment && payment.status !== 'paid') {
          db.transaction(() => {
            db.prepare("UPDATE payments SET razorpay_payment_id = ?, status = 'paid' WHERE razorpay_order_id = ?")
              .run(rzpPaymentId, rzpOrderId);
            db.prepare("UPDATE orders SET payment_status = 'paid', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
              .run(payment.order_id);
          })();
          console.log(`[WEBHOOK] ✅ payment.captured processed for order ${payment.order_id}`);
        }
      }
    } else if (eventType === 'payment.failed') {
      const paymentEntity = payload?.payment?.entity;
      const rzpOrderId = paymentEntity?.order_id;
      if (rzpOrderId) {
        db.prepare("UPDATE payments SET status = 'failed' WHERE razorpay_order_id = ? AND status = 'pending'")
          .run(rzpOrderId);
      }
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[WEBHOOK] Error:', err);
    return res.status(500).json({ error: 'Webhook processing error' });
  }
});

// ─── GET /api/payments/status/:orderId ───────────────────────────────────────
router.get('/status/:orderId', authenticateToken, (req, res) => {
  try {
    const { orderId } = req.params;
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    // Only allow owner or admin
    if (order.user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    const payment = db.prepare('SELECT * FROM payments WHERE order_id = ?').get(orderId);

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

    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(orderId, req.user.id);
    if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

    if (order.payment_status === 'paid') {
      return res.status(400).json({ success: false, error: 'Order is already paid' });
    }

    let screenshotUrl = null;
    if (req.file) {
      const uploaded = await uploadImage(req.file, 'snakky/payment_screenshots');
      screenshotUrl = uploaded?.url || null;
    }

    // Update payment record with manual submission details
    const manualData = JSON.stringify({
      utr_reference: utrReference,
      upi_id: upiId || '',
      screenshot_url: screenshotUrl,
      submitted_at: new Date().toISOString()
    });

    db.prepare(`
      UPDATE payments
      SET status = 'pending_verification',
          razorpay_order_id = COALESCE(razorpay_order_id, ?),
          razorpay_signature = ?
      WHERE order_id = ?
    `).run(`manual_${orderId}`, manualData, orderId);

    db.prepare("UPDATE orders SET payment_status = 'pending' WHERE id = ?").run(orderId);

    // Notify admin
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
