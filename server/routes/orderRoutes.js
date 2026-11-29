const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

// Helper to generate readable Order ID like SNK-202611-9821
function generateOrderId() {
  const dateStr = new Date().toISOString().slice(0, 7).replace('-', '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `SNK-${dateStr}-${rand}`;
}

// Create new order from user's current cart
router.post('/create', authenticateToken, async (req, res) => {
  try {
    const { addressId, deliveryInstructions = '', paymentMethod = 'UPI' } = req.body;

    const cart = await db.getOne('SELECT * FROM carts WHERE user_id = $1', [req.user.id]);
    if (!cart || !cart.restaurant_id) {
      return res.status(400).json({ error: 'Cart is empty' });
    }

    const items = JSON.parse(cart.items || '[]');
    if (items.length === 0) {
      return res.status(400).json({ error: 'Cart has no items' });
    }

    let addressSnapshot = 'Indiranagar, Bangalore';
    if (addressId) {
      const addr = await db.getOne('SELECT * FROM addresses WHERE id = $1', [addressId]);
      if (addr) {
        addressSnapshot = `${addr.label}: ${addr.address_line}, ${addr.landmark ? addr.landmark + ', ' : ''}${addr.city} - ${addr.postal_code}`;
      }
    }

    const orderId = generateOrderId();
    const initialPaymentStatus = 'pending';

    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO orders (
          id, user_id, restaurant_id, address_id, delivery_address,
          status, delivery_instructions, payment_method, payment_status,
          subtotal, delivery_fee, tax, platform_fee, discount, coupon_code,
          grand_total, estimated_delivery_time
        ) VALUES (
          $1, $2, $3, $4, $5,
          'placed', $6, $7, $8,
          $9, $10, $11, $12, $13, $14,
          $15, '30-40 mins'
        )`,
        [
          orderId,
          req.user.id,
          cart.restaurant_id,
          addressId || null,
          addressSnapshot,
          deliveryInstructions,
          paymentMethod,
          initialPaymentStatus,
          cart.subtotal,
          cart.delivery_fee,
          cart.tax,
          cart.platform_fee,
          cart.discount,
          cart.coupon_code,
          cart.grand_total
        ]
      );

      for (const it of items) {
        await tx.run(
          `INSERT INTO order_items (id, order_id, food_item_id, name, price, quantity, customizations, item_total)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            'oi-' + uuidv4().substring(0, 8),
            orderId,
            it.foodItemId,
            it.name,
            it.price,
            it.quantity,
            JSON.stringify(it.customizations || {}),
            it.itemTotal
          ]
        );
      }

      await tx.run(
        `INSERT INTO payments (id, order_id, user_id, payment_method, razorpay_order_id, amount, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          'pay-' + uuidv4().substring(0, 8),
          orderId,
          req.user.id,
          paymentMethod,
          'rzp_order_' + orderId,
          cart.grand_total,
          'pending'
        ]
      );

      await tx.run(
        `UPDATE carts
         SET items = '[]',
             restaurant_id = NULL,
             subtotal = 0,
             delivery_fee = 0,
             tax = 0,
             discount = 0,
             coupon_code = NULL,
             grand_total = 0
         WHERE id = $1`,
        [cart.id]
      );

      if (cart.coupon_code) {
        await tx.run(
          'UPDATE coupons SET usage_count = usage_count + 1 WHERE code = $1',
          [cart.coupon_code]
        );
      }
    });

    const order = await db.getOne('SELECT * FROM orders WHERE id = $1', [orderId]);
    const restaurant = await db.getOne(
      'SELECT id, name, logo_url, phone, address FROM restaurants WHERE id = $1',
      [order.restaurant_id]
    );

    if (req.io) {
      req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:new_order', { order, restaurant });
      req.io.to('admin_room').emit('admin:new_order', { order, restaurant });
    }

    res.status(201).json({
      message: 'Order created successfully',
      order: {
        ...order,
        restaurant
      },
      razorpayOrder: {
        id: 'rzp_order_' + orderId,
        amount: Math.round(order.grand_total * 100),
        currency: 'INR'
      }
    });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// Verify Payment Status
router.post('/verify-payment', authenticateToken, async (req, res) => {
  try {
    const { orderId, paymentId, signature, status = 'success' } = req.body;
    const order = await db.getOne('SELECT * FROM orders WHERE id = $1', [orderId]);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (status === 'success') {
      await db.transaction(async (tx) => {
        await tx.run(
          `UPDATE orders
           SET payment_status = 'paid', updated_at = NOW()
           WHERE id = $1`,
          [orderId]
        );

        await tx.run(
          `UPDATE payments
           SET razorpay_payment_id = $1, razorpay_signature = $2, status = 'paid'
           WHERE order_id = $3`,
          [paymentId || 'pay_' + uuidv4().substring(0, 8), signature || 'sig_verified', orderId]
        );

        const notifMessage = `Your payment of ₹${order.grand_total} for order ${orderId} was successful.`;
        await tx.run(
          `INSERT INTO notifications (id, user_id, title, message, type, link)
           VALUES ($1, $2, 'Payment Confirmed! 🎉', $3, 'order', $4)`,
          [uuidv4(), req.user.id, notifMessage, `/track/${orderId}`]
        );
      });

      if (req.io) {
        req.io.to(`order_${orderId}`).emit('order:payment_verified', { orderId, status: 'paid' });
        req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:order_paid', { orderId });
      }

      res.json({ message: 'Payment verified and confirmed', orderId, status: 'paid' });
    } else {
      await db.run(`UPDATE orders SET payment_status = 'failed' WHERE id = $1`, [orderId]);
      await db.run(`UPDATE payments SET status = 'failed' WHERE order_id = $1`, [orderId]);
      res.status(400).json({ error: 'Payment failed or declined' });
    }
  } catch (err) {
    console.error('Verify payment error:', err);
    res.status(500).json({ error: 'Payment verification failed' });
  }
});

// Get user order history
router.get('/', authenticateToken, async (req, res) => {
  try {
    const orders = await db.getAll(
      `SELECT o.*, r.name AS restaurant_name, r.logo_url AS restaurant_logo, r.address AS restaurant_address,
              r.phone AS restaurant_phone
       FROM orders o
       JOIN restaurants r ON o.restaurant_id = r.id
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC`,
      [req.user.id]
    );

    const ordersWithItems = await Promise.all(
      orders.map(async (ord) => {
        const rawItems = await db.getAll('SELECT * FROM order_items WHERE order_id = $1', [ord.id]);
        const items = rawItems.map(it => ({
          ...it,
          customizations: JSON.parse(it.customizations || '{}')
        }));
        return { ...ord, items };
      })
    );

    res.json(ordersWithItems);
  } catch (err) {
    console.error('Order history error:', err);
    res.status(500).json({ error: 'Failed to fetch order history' });
  }
});

// Get single order details with full tracking snapshot
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const order = await db.getOne(
      `SELECT o.*,
              r.name AS restaurant_name, r.logo_url AS restaurant_logo, r.banner_url AS restaurant_banner,
              r.address AS restaurant_address, r.latitude AS restaurant_lat, r.longitude AS restaurant_lng,
              r.phone AS restaurant_phone,
              u.name AS customer_name, u.phone AS customer_phone
       FROM orders o
       JOIN restaurants r ON o.restaurant_id = r.id
       JOIN users u ON o.user_id = u.id
       WHERE o.id = $1`,
      [id]
    );

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const rawItems = await db.getAll('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
    const items = rawItems.map(it => ({
      ...it,
      customizations: JSON.parse(it.customizations || '{}')
    }));

    let deliveryPartner = null;
    if (order.delivery_partner_id) {
      deliveryPartner = await db.getOne(
        `SELECT dp.*, u.name AS partner_name, u.phone AS partner_phone, u.avatar AS partner_avatar
         FROM delivery_partners dp
         JOIN users u ON dp.user_id = u.id
         WHERE dp.id = $1`,
        [order.delivery_partner_id]
      );
    }

    const review = await db.getOne('SELECT * FROM reviews WHERE order_id = $1', [order.id]);

    res.json({
      order,
      items,
      deliveryPartner,
      review
    });
  } catch (err) {
    console.error('Fetch order detail error:', err);
    res.status(500).json({ error: 'Failed to fetch order details' });
  }
});

// Cancel Order
router.post('/:id/cancel', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason = 'Changed my mind' } = req.body;
    const order = await db.getOne('SELECT * FROM orders WHERE id = $1', [id]);

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Unauthorized to cancel this order' });
    }

    if (['out_for_delivery', 'delivered'].includes(order.status)) {
      return res.status(400).json({ error: 'Order cannot be cancelled once it is out for delivery' });
    }

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE orders
         SET status = 'cancelled', cancel_reason = $1, updated_at = NOW()
         WHERE id = $2`,
        [reason, id]
      );

      if (order.payment_status === 'paid') {
        await tx.run("UPDATE payments SET status = 'refunded' WHERE order_id = $1", [id]);
        await tx.run("UPDATE orders SET payment_status = 'refunded' WHERE id = $1", [id]);
      }
    });

    if (req.io) {
      req.io.to(`order_${id}`).emit('order:status_update', { orderId: id, status: 'cancelled', reason });
      req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:order_cancelled', { orderId: id });
      req.io.to('admin_room').emit('admin:order_cancelled', { orderId: id });
    }

    res.json({ message: 'Order cancelled successfully', refundInitiated: order.payment_status === 'paid' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to cancel order' });
  }
});

// Submit Review
router.post('/:id/review', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { rating, foodRating, deliveryRating, reviewText } = req.body;

    const order = await db.getOne('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [id, req.user.id]);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const existing = await db.getOne('SELECT id FROM reviews WHERE order_id = $1', [id]);
    if (existing) {
      return res.status(400).json({ error: 'Review already submitted for this order' });
    }

    const reviewId = 'rev-' + uuidv4().substring(0, 8);
    await db.run(
      `INSERT INTO reviews (id, order_id, user_id, restaurant_id, rating, food_rating, delivery_rating, review_text)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [reviewId, id, req.user.id, order.restaurant_id, rating, foodRating || rating, deliveryRating || rating, reviewText || '']
    );

    const avgStat = await db.getOne(
      'SELECT AVG(rating)::float AS avg_rating, COUNT(*)::int AS count FROM reviews WHERE restaurant_id = $1',
      [order.restaurant_id]
    );
    if (avgStat && avgStat.count > 0) {
      await db.run(
        'UPDATE restaurants SET rating = ROUND(CAST($1 AS numeric), 1), total_ratings = total_ratings + 1 WHERE id = $2',
        [avgStat.avg_rating, order.restaurant_id]
      );
    }

    res.status(201).json({ message: 'Thank you for your rating and review!', reviewId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit review' });
  }
});

// Download / View Invoice data
router.get('/:id/invoice', async (req, res) => {
  try {
    const { id } = req.params;
    const order = await db.getOne(
      `SELECT o.*, r.name AS restaurant_name, r.address AS restaurant_address, r.phone AS restaurant_phone,
              u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone
       FROM orders o
       JOIN restaurants r ON o.restaurant_id = r.id
       JOIN users u ON o.user_id = u.id
       WHERE o.id = $1`,
      [id]
    );

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const items = await db.getAll('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
    const payment = await db.getOne('SELECT * FROM payments WHERE order_id = $1', [order.id]);

    res.json({
      invoiceNumber: 'INV-' + order.id,
      order,
      items,
      payment,
      platform: {
        name: 'SNAKKY Foods Technologies India Pvt Ltd',
        tagline: 'Cravings Delivered to Your Doorstep',
        gstin: '29ABCDE1234F1Z5',
        supportEmail: 'support@snakky.com',
        website: 'https://snakky.delivery'
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate invoice' });
  }
});

module.exports = router;
