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
router.post('/create', authenticateToken, (req, res) => {
  try {
    const { addressId, deliveryInstructions = '', paymentMethod = 'UPI' } = req.body;

    const cart = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(req.user.id);
    if (!cart || !cart.restaurant_id) {
      return res.status(400).json({ error: 'Cart is empty' });
    }

    const items = JSON.parse(cart.items || '[]');
    if (items.length === 0) {
      return res.status(400).json({ error: 'Cart has no items' });
    }

    // Get address
    let addressSnapshot = 'Indiranagar, Bangalore';
    if (addressId) {
      const addr = db.prepare('SELECT * FROM addresses WHERE id = ?').get(addressId);
      if (addr) {
        addressSnapshot = `${addr.label}: ${addr.address_line}, ${addr.landmark ? addr.landmark + ', ' : ''}${addr.city} - ${addr.postal_code}`;
      }
    }

    const orderId = generateOrderId();
    const isCOD = paymentMethod === 'COD';
    const initialPaymentStatus = isCOD ? 'pending' : 'pending';

    // Insert order in transaction
    const insertTransaction = db.transaction(() => {
      db.prepare(`
        INSERT INTO orders (
          id, user_id, restaurant_id, address_id, delivery_address,
          status, delivery_instructions, payment_method, payment_status,
          subtotal, delivery_fee, tax, platform_fee, discount, coupon_code,
          grand_total, estimated_delivery_time
        ) VALUES (
          ?, ?, ?, ?, ?,
          'placed', ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, '30-40 mins'
        )
      `).run(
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
      );

      // Insert Order Items
      const insertItem = db.prepare(`
        INSERT INTO order_items (id, order_id, food_item_id, name, price, quantity, customizations, item_total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      items.forEach(it => {
        insertItem.run(
          'oi-' + uuidv4().substring(0, 8),
          orderId,
          it.foodItemId,
          it.name,
          it.price,
          it.quantity,
          JSON.stringify(it.customizations || {}),
          it.itemTotal
        );
      });

      // Insert Payment Record
      db.prepare(`
        INSERT INTO payments (id, order_id, user_id, payment_method, razorpay_order_id, amount, status)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        'pay-' + uuidv4().substring(0, 8),
        orderId,
        req.user.id,
        paymentMethod,
        'rzp_order_' + orderId,
        cart.grand_total,
        isCOD ? 'pending' : 'pending'
      );

      // Clear user cart
      db.prepare(`
        UPDATE carts
        SET items = '[]',
            restaurant_id = NULL,
            subtotal = 0,
            delivery_fee = 0,
            tax = 0,
            discount = 0,
            coupon_code = NULL,
            grand_total = 0
        WHERE id = ?
      `).run(cart.id);

      // If coupon used, increment usage count
      if (cart.coupon_code) {
        db.prepare('UPDATE coupons SET usage_count = usage_count + 1 WHERE code = ?').run(cart.coupon_code);
      }
    });

    insertTransaction();

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    const restaurant = db.prepare('SELECT id, name, logo_url, phone, address FROM restaurants WHERE id = ?').get(order.restaurant_id);

    // Broadcast new order to restaurant room and admin room via socket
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
        amount: Math.round(order.grand_total * 100), // in paise
        currency: 'INR'
      }
    });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// Verify Payment Status
router.post('/verify-payment', authenticateToken, (req, res) => {
  try {
    const { orderId, paymentId, signature, status = 'success' } = req.body;
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (status === 'success') {
      db.prepare(`
        UPDATE orders
        SET payment_status = 'paid', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(orderId);

      db.prepare(`
        UPDATE payments
        SET razorpay_payment_id = ?, razorpay_signature = ?, status = 'paid'
        WHERE order_id = ?
      `).run(paymentId || 'pay_' + uuidv4().substring(0, 8), signature || 'sig_verified', orderId);

      // Add customer notification
      db.prepare(`
        INSERT INTO notifications (id, user_id, title, message, type, link)
        VALUES (?, ?, 'Payment Confirmed! 🎉', 'Your payment of ₹' || ? || ' for order ' || ? || ' was successful.', 'order', ?)
      `).run(uuidv4(), req.user.id, order.grand_total, orderId, `/track/${orderId}`);

      if (req.io) {
        req.io.to(`order_${orderId}`).emit('order:payment_verified', { orderId, status: 'paid' });
        req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:order_paid', { orderId });
      }

      res.json({ message: 'Payment verified and confirmed', orderId, status: 'paid' });
    } else {
      db.prepare(`
        UPDATE orders SET payment_status = 'failed' WHERE id = ?
      `).run(orderId);
      db.prepare(`
        UPDATE payments SET status = 'failed' WHERE order_id = ?
      `).run(orderId);
      res.status(400).json({ error: 'Payment failed or declined' });
    }
  } catch (err) {
    console.error('Verify payment error:', err);
    res.status(500).json({ error: 'Payment verification failed' });
  }
});

// Get user order history
router.get('/', authenticateToken, (req, res) => {
  const orders = db.prepare(`
    SELECT o.*, r.name as restaurant_name, r.logo_url as restaurant_logo, r.address as restaurant_address,
           r.phone as restaurant_phone
    FROM orders o
    JOIN restaurants r ON o.restaurant_id = r.id
    WHERE o.user_id = ?
    ORDER BY o.created_at DESC
  `).all(req.user.id);

  // Attach items to each order
  const ordersWithItems = orders.map(ord => {
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(ord.id).map(it => ({
      ...it,
      customizations: JSON.parse(it.customizations || '{}')
    }));
    return { ...ord, items };
  });

  res.json(ordersWithItems);
});

// Get single order details with full tracking snapshot
router.get('/:id', (req, res) => {
  const { id } = req.params;
  const order = db.prepare(`
    SELECT o.*,
           r.name as restaurant_name, r.logo_url as restaurant_logo, r.banner_url as restaurant_banner,
           r.address as restaurant_address, r.latitude as restaurant_lat, r.longitude as restaurant_lng,
           r.phone as restaurant_phone,
           u.name as customer_name, u.phone as customer_phone
    FROM orders o
    JOIN restaurants r ON o.restaurant_id = r.id
    JOIN users u ON o.user_id = u.id
    WHERE o.id = ?
  `).get(id);

  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id).map(it => ({
    ...it,
    customizations: JSON.parse(it.customizations || '{}')
  }));

  let deliveryPartner = null;
  if (order.delivery_partner_id) {
    deliveryPartner = db.prepare(`
      SELECT dp.*, u.name as partner_name, u.phone as partner_phone, u.avatar as partner_avatar
      FROM delivery_partners dp
      JOIN users u ON dp.user_id = u.id
      WHERE dp.id = ?
    `).get(order.delivery_partner_id);
  }

  // Check if review already exists
  const review = db.prepare('SELECT * FROM reviews WHERE order_id = ?').get(order.id);

  res.json({
    order,
    items,
    deliveryPartner,
    review
  });
});

// Cancel Order (if within acceptable window)
router.post('/:id/cancel', authenticateToken, (req, res) => {
  const { id } = req.params;
  const { reason = 'Changed my mind' } = req.body;
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);

  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (order.user_id !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Unauthorized to cancel this order' });
  }

  if (['out_for_delivery', 'delivered'].includes(order.status)) {
    return res.status(400).json({ error: 'Order cannot be cancelled once it is out for delivery' });
  }

  db.prepare(`
    UPDATE orders
    SET status = 'cancelled', cancel_reason = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(reason, id);

  if (order.payment_status === 'paid') {
    db.prepare("UPDATE payments SET status = 'refunded' WHERE order_id = ?").run(id);
    db.prepare("UPDATE orders SET payment_status = 'refunded' WHERE id = ?").run(id);
  }

  if (req.io) {
    req.io.to(`order_${id}`).emit('order:status_update', { orderId: id, status: 'cancelled', reason });
    req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:order_cancelled', { orderId: id });
    req.io.to('admin_room').emit('admin:order_cancelled', { orderId: id });
  }

  res.json({ message: 'Order cancelled successfully', refundInitiated: order.payment_status === 'paid' });
});

// Submit Review
router.post('/:id/review', authenticateToken, (req, res) => {
  const { id } = req.params;
  const { rating, foodRating, deliveryRating, reviewText } = req.body;

  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const existing = db.prepare('SELECT id FROM reviews WHERE order_id = ?').get(id);
  if (existing) {
    return res.status(400).json({ error: 'Review already submitted for this order' });
  }

  const reviewId = 'rev-' + uuidv4().substring(0, 8);
  db.prepare(`
    INSERT INTO reviews (id, order_id, user_id, restaurant_id, rating, food_rating, delivery_rating, review_text)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(reviewId, id, req.user.id, order.restaurant_id, rating, foodRating || rating, deliveryRating || rating, reviewText || '');

  // Recalculate restaurant overall rating
  const avgStat = db.prepare('SELECT AVG(rating) as avg_rating, COUNT(*) as count FROM reviews WHERE restaurant_id = ?').get(order.restaurant_id);
  if (avgStat && avgStat.count > 0) {
    db.prepare('UPDATE restaurants SET rating = ROUND(?, 1), total_ratings = total_ratings + 1 WHERE id = ?')
      .run(avgStat.avg_rating, order.restaurant_id);
  }

  res.status(201).json({ message: 'Thank you for your rating and review!', reviewId });
});

// Download / View Invoice data
router.get('/:id/invoice', (req, res) => {
  const { id } = req.params;
  const order = db.prepare(`
    SELECT o.*, r.name as restaurant_name, r.address as restaurant_address, r.phone as restaurant_phone,
           u.name as customer_name, u.email as customer_email, u.phone as customer_phone
    FROM orders o
    JOIN restaurants r ON o.restaurant_id = r.id
    JOIN users u ON o.user_id = u.id
    WHERE o.id = ?
  `).get(id);

  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  const payment = db.prepare('SELECT * FROM payments WHERE order_id = ?').get(order.id);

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
});

module.exports = router;
