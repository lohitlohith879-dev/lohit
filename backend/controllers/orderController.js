const { pool } = require('../config/db');
const { createOrderFromCart, clearUserCart } = require('../utils/orderHelpers');
const { uploadImage } = require('../middleware/uploadMiddleware');
const { notifyUser } = require('../utils/notificationHelper');
const paymentController = require('./paymentController');

async function canAccessOrder(user, order) {
  if (!user || !order) return false;
  if (user.role === 'admin' || order.user_id === user.id) return true;
  if (user.role === 'restaurant') {
    const [rests] = await pool.query('SELECT id FROM restaurants WHERE id = ? AND owner_id = ?', [order.restaurant_id, user.id]);
    return rests.length > 0;
  }
  if (user.role === 'delivery' && order.delivery_partner_id) {
    const [dps] = await pool.query('SELECT id FROM delivery_partners WHERE id = ? AND user_id = ?', [order.delivery_partner_id, user.id]);
    return dps.length > 0;
  }
  return false;
}

/**
 * Place COD Order from Customer Cart (Strictly separated from Online Payments).
 * Online payments MUST initialize through POST /api/payments/create-order.
 */
exports.createOrder = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const {
      addressId,
      deliveryInstructions = '',
      paymentMethod = 'COD',
      scheduledFor,
      scheduled_for
    } = req.body;
    const normalizedMethod = String(paymentMethod || '').toUpperCase();

    if (normalizedMethod !== 'COD') {
      connection.release();
      return res.status(400).json({
        success: false,
        error: 'Online payment orders (Razorpay, UPI, Card, Net Banking) must be initialized via /api/payments/create-order and verified before order confirmation.'
      });
    }

    await connection.beginTransaction();

    const created = await createOrderFromCart(connection, {
      userId: req.user.id,
      addressId,
      deliveryInstructions,
      paymentMethod: 'COD',
      initialStatus: 'placed',
      initialPaymentStatus: 'pending',
      scheduledFor: scheduledFor || scheduled_for || null
    });

    await connection.query(`
      INSERT INTO payments (
        order_id, user_id, payment_method, gateway_order_id, gateway_payment_id,
        razorpay_order_id, razorpay_payment_id, amount, currency,
        status, verification_status, signature_verified
      ) VALUES (?, ?, 'COD', NULL, NULL, NULL, NULL, ?, 'INR', 'pending', 'cod_pending', FALSE)
    `, [created.orderId, req.user.id, created.grandTotal]);

    // Clear cart only after COD order transaction succeeds
    await clearUserCart(connection, req.user.id, created.couponCode);

    await connection.commit();
    connection.release();

    const [createdRows] = await pool.query('SELECT * FROM orders WHERE id = ?', [created.orderId]);
    const createdOrder = createdRows[0];
    const [restRows] = await pool.query('SELECT id, name, logo_url, phone, address FROM restaurants WHERE id = ?', [createdOrder.restaurant_id]);

    if (req.io) {
      req.io.to(`restaurant_${createdOrder.restaurant_id}`).emit('restaurant:new_order', {
        order: createdOrder,
        restaurant: restRows[0]
      });
      req.io.to('admin_room').emit('admin:new_order', {
        order: createdOrder,
        restaurant: restRows[0]
      });
    }

    await notifyUser(req, {
      userId: req.user.id,
      title: created.isScheduled ? 'Scheduled Order Confirmed! ⏰' : 'Order Placed Successfully! 🍽️',
      message: `Your COD order #${createdOrder.order_number} from ${restRows[0]?.name || 'kitchen'} (₹${createdOrder.grand_total}) is confirmed.`,
      type: 'order',
      link: `/track/${createdOrder.order_number}`
    });

    return res.status(201).json({
      success: true,
      message: 'Cash on Delivery order placed successfully.',
      order: {
        ...createdOrder,
        restaurant: restRows[0]
      }
    });
  } catch (error) {
    try { await connection.rollback(); } catch (_) {}
    connection.release();
    if (error.status) {
      return res.status(error.status).json({ success: false, error: error.message });
    }
    console.error('Create COD order error:', error);
    return res.status(500).json({ success: false, error: 'Failed to place COD order.' });
  }
};

/**
 * Legacy endpoint /api/orders/verify-payment delegates strictly to genuine Razorpay verification.
 */
exports.verifyPayment = paymentController.verifyPayment;

/**
 * Get User Order History (Joined with real payment records & verification status)
 */
exports.getOrderHistory = async (req, res) => {
  try {
    const [orders] = await pool.query(`
      SELECT o.*,
             r.name as restaurant_name, r.logo_url as restaurant_logo, r.address as restaurant_address,
             r.phone as restaurant_phone,
             p.razorpay_order_id, p.razorpay_payment_id, p.gateway_order_id, p.gateway_payment_id,
             p.verification_status, p.signature_verified, p.captured_at
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      LEFT JOIN payments p ON p.id = (
        SELECT id FROM payments WHERE order_id = o.id ORDER BY id DESC LIMIT 1
      )
      WHERE o.user_id = ?
      ORDER BY o.created_at DESC
    `, [req.user.id]);

    const ordersWithItems = await Promise.all(
      orders.map(async (ord) => {
        const [items] = await pool.query('SELECT * FROM order_items WHERE order_id = ?', [ord.id]);
        return {
          ...ord,
          items: items.map(it => ({
            ...it,
            customizations: typeof it.customizations === 'string' ? JSON.parse(it.customizations || '{}') : (it.customizations || {})
          }))
        };
      })
    );

    return res.json(ordersWithItems);
  } catch (error) {
    console.error('Get order history error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve order history.' });
  }
};

/**
 * Get Single Order Details & Live Tracking Snapshot
 */
exports.getOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    const isNumeric = /^\d+$/.test(id);

    const [orders] = await pool.query(`
      SELECT o.*,
             r.name as restaurant_name, r.logo_url as restaurant_logo, r.banner_url as restaurant_banner,
             r.address as restaurant_address, r.latitude as restaurant_lat, r.longitude as restaurant_lng,
             r.phone as restaurant_phone,
             u.name as customer_name, u.phone as customer_phone
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      JOIN users u ON o.user_id = u.id
      WHERE ${isNumeric ? 'o.id = ?' : 'o.order_number = ?'}
    `, [id]);

    if (orders.length === 0) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const order = orders[0];
    if (!(await canAccessOrder(req.user, order))) {
      return res.status(403).json({ success: false, error: 'Unauthorized to view this order.' });
    }

    const [items] = await pool.query('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
    const formattedItems = items.map(it => ({
      ...it,
      customizations: typeof it.customizations === 'string' ? JSON.parse(it.customizations || '{}') : (it.customizations || {})
    }));

    let deliveryPartner = null;
    if (order.delivery_partner_id) {
      const [dps] = await pool.query(`
        SELECT dp.*, u.name as partner_name, u.phone as partner_phone, u.avatar as partner_avatar
        FROM delivery_partners dp
        JOIN users u ON dp.user_id = u.id
        WHERE dp.id = ?
      `, [order.delivery_partner_id]);
      if (dps.length > 0) deliveryPartner = dps[0];
    }

    const [reviews] = await pool.query('SELECT * FROM reviews WHERE order_id = ?', [order.id]);
    const [paymentRows] = await pool.query('SELECT * FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1', [order.id]);

    return res.json({
      order,
      items: formattedItems,
      deliveryPartner,
      payment: paymentRows.length > 0 ? paymentRows[0] : null,
      review: reviews.length > 0 ? reviews[0] : null
    });
  } catch (error) {
    console.error('Get order by id error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve order details.' });
  }
};

/**
 * Cancel Order
 */
exports.cancelOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason = 'Customer requested cancellation' } = req.body;

    const isNumeric = /^\d+$/.test(id);
    const [orders] = await pool.query(`SELECT * FROM orders WHERE ${isNumeric ? 'id = ?' : 'order_number = ?'}`, [id]);
    if (orders.length === 0) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const order = orders[0];

    if (order.user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Unauthorized to cancel this order.' });
    }

    if (['out_for_delivery', 'delivered'].includes(order.status)) {
      return res.status(400).json({ success: false, error: 'Cannot cancel order once it is out for delivery or delivered.' });
    }

    await pool.query(
      'UPDATE orders SET status = "cancelled", cancel_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [reason, order.id]
    );

    if (order.payment_status === 'paid') {
      await pool.query('UPDATE payments SET status = "refunded" WHERE order_id = ?', [order.id]);
      await pool.query('UPDATE orders SET payment_status = "refunded" WHERE id = ?', [order.id]);
    }

    if (order.delivery_partner_id) {
      await pool.query('UPDATE delivery_partners SET is_available = TRUE WHERE id = ?', [order.delivery_partner_id]);
    }

    if (req.io) {
      req.io.to(`order_${order.order_number}`).emit('order:status_update', {
        orderId: order.order_number,
        status: 'cancelled',
        reason
      });
      req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:order_cancelled', { orderId: order.order_number });
      req.io.to('admin_room').emit('admin:order_cancelled', { orderId: order.order_number });
    }

    await notifyUser(req, {
      userId: order.user_id,
      title: 'Order Cancelled',
      message: `Order #${order.order_number} was cancelled.${order.payment_status === 'paid' ? ' Refund initiated.' : ''}`,
      type: 'order',
      link: `/track/${order.order_number}`
    });

    return res.json({
      success: true,
      message: 'Order cancelled successfully.',
      refundInitiated: order.payment_status === 'paid'
    });
  } catch (error) {
    console.error('Cancel order error:', error);
    return res.status(500).json({ success: false, error: 'Failed to cancel order.' });
  }
};

/**
 * Reorder Items from a Past Order into Active Cart
 */
exports.reorder = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
    const isNumeric = /^\d+$/.test(id);

    const [orders] = await connection.query(
      `SELECT * FROM orders WHERE ${isNumeric ? 'id = ?' : 'order_number = ?'} AND user_id = ?`,
      [id, req.user.id]
    );
    if (orders.length === 0) {
      connection.release();
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }
    const order = orders[0];

    const [orderItems] = await connection.query(
      `SELECT oi.*, fi.is_available, fi.restaurant_id as current_rest_id
       FROM order_items oi
       LEFT JOIN food_items fi ON oi.food_item_id = fi.id
       WHERE oi.order_id = ?`,
      [order.id]
    );

    const availableItems = orderItems.filter(it => it.food_item_id && it.is_available);
    const skippedItems = orderItems
      .filter(it => !it.food_item_id || !it.is_available)
      .map(it => it.name);

    if (availableItems.length === 0) {
      connection.release();
      return res.status(400).json({
        success: false,
        error: 'None of the dishes from this order are currently available.'
      });
    }

    await connection.beginTransaction();

    let [carts] = await connection.query('SELECT id FROM carts WHERE user_id = ? FOR UPDATE', [req.user.id]);
    let cartId;
    if (carts.length === 0) {
      const [ins] = await connection.query(
        'INSERT INTO carts (user_id, restaurant_id) VALUES (?, ?)',
        [req.user.id, order.restaurant_id]
      );
      cartId = ins.insertId;
    } else {
      cartId = carts[0].id;
      await connection.query('DELETE FROM cart_items WHERE cart_id = ?', [cartId]);
      await connection.query(
        'UPDATE carts SET restaurant_id = ?, coupon_code = NULL WHERE id = ?',
        [order.restaurant_id, cartId]
      );
    }

    for (const item of availableItems) {
      const custJson = typeof item.customizations === 'string'
        ? item.customizations
        : JSON.stringify(item.customizations || {});
      await connection.query(
        'INSERT INTO cart_items (cart_id, food_item_id, quantity, customizations) VALUES (?, ?, ?, ?)',
        [cartId, item.food_item_id, item.quantity, custJson || '{}']
      );
    }

    await connection.commit();
    connection.release();

    return res.json({
      success: true,
      message: skippedItems.length > 0
        ? `Added ${availableItems.length} item(s) to cart (${skippedItems.length} unavailable item skipped).`
        : 'All items from your previous order added to cart!',
      skippedItems
    });
  } catch (error) {
    try { await connection.rollback(); } catch (_) {}
    connection.release();
    console.error('Reorder error:', error);
    return res.status(500).json({ success: false, error: 'Failed to reorder items.' });
  }
};

/**
 * Submit Verified Purchase Review for Delivered Order (with optional food photos)
 */
exports.submitReview = async (req, res) => {
  try {
    const { id } = req.params;
    const { rating, foodRating, deliveryRating, reviewText } = req.body;
    const numericRating = parseInt(rating, 10);

    if (!numericRating || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ success: false, error: 'Please select a star rating between 1 and 5.' });
    }

    const isNumeric = /^\d+$/.test(id);
    const [orders] = await pool.query(
      `SELECT * FROM orders WHERE ${isNumeric ? 'id = ?' : 'order_number = ?'} AND user_id = ?`,
      [id, req.user.id]
    );

    if (orders.length === 0) {
      return res.status(404).json({ success: false, error: 'Order not found or not owned by user.' });
    }

    const order = orders[0];
    if (order.status !== 'delivered') {
      return res.status(400).json({
        success: false,
        error: 'Verified reviews can only be submitted after your order has been delivered.'
      });
    }

    const [existing] = await pool.query('SELECT id FROM reviews WHERE order_id = ?', [order.id]);
    if (existing.length > 0) {
      return res.status(400).json({ success: false, error: 'Review already submitted for this order.' });
    }

    // Upload optional food photos via Cloudinary/local fallback
    const photoUrls = [];
    if (Array.isArray(req.files) && req.files.length > 0) {
      for (const file of req.files.slice(0, 3)) {
        const uploaded = await uploadImage(file, 'snakky_reviews');
        if (uploaded?.url) photoUrls.push(uploaded.url);
      }
    } else if (req.body.photos) {
      try {
        const parsedPhotos = typeof req.body.photos === 'string' ? JSON.parse(req.body.photos) : req.body.photos;
        if (Array.isArray(parsedPhotos)) {
          parsedPhotos.slice(0, 3).forEach((u) => { if (typeof u === 'string' && u.trim()) photoUrls.push(u.trim()); });
        }
      } catch (_) {}
    }

    await pool.query(`
      INSERT INTO reviews (order_id, user_id, restaurant_id, rating, food_rating, delivery_rating, review_text, photos, is_verified_purchase, is_approved)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, TRUE)
    `, [
      order.id,
      req.user.id,
      order.restaurant_id,
      numericRating,
      parseInt(foodRating, 10) || numericRating,
      parseInt(deliveryRating, 10) || numericRating,
      reviewText || '',
      photoUrls.length > 0 ? JSON.stringify(photoUrls) : null
    ]);

    const [stats] = await pool.query(
      'SELECT AVG(rating) as avg_rating, COUNT(*) as count FROM reviews WHERE restaurant_id = ? AND is_approved = TRUE',
      [order.restaurant_id]
    );

    if (stats.length > 0 && stats[0].avg_rating !== null) {
      await pool.query(
        'UPDATE restaurants SET rating = ?, total_ratings = total_ratings + 1 WHERE id = ?',
        [parseFloat(Number(stats[0].avg_rating).toFixed(1)), order.restaurant_id]
      );
    }

    return res.status(201).json({
      success: true,
      message: 'Thank you for your verified rating and review!',
      photos: photoUrls
    });
  } catch (error) {
    console.error('Submit review error:', error);
    return res.status(500).json({ success: false, error: 'Failed to submit review.' });
  }
};

/**
 * Invoice Data Endpoint
 */
exports.getInvoice = async (req, res) => {
  try {
    const { id } = req.params;
    const isNumeric = /^\d+$/.test(id);

    const [orders] = await pool.query(`
      SELECT o.*,
             r.name as restaurant_name, r.address as restaurant_address, r.phone as restaurant_phone,
             u.name as customer_name, u.email as customer_email, u.phone as customer_phone
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      JOIN users u ON o.user_id = u.id
      WHERE ${isNumeric ? 'o.id = ?' : 'o.order_number = ?'}
    `, [id]);

    if (orders.length === 0) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const order = orders[0];
    if (!(await canAccessOrder(req.user, order))) {
      return res.status(403).json({ success: false, error: 'Unauthorized to view this invoice.' });
    }
    const [items] = await pool.query('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
    const [payments] = await pool.query('SELECT * FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1', [order.id]);

    return res.json({
      invoiceNumber: 'INV-' + order.order_number,
      order,
      items,
      payment: payments.length > 0 ? payments[0] : null,
      platform: {
        name: 'SNAKKY Foods Technologies India Pvt Ltd',
        tagline: 'Cravings Delivered to Your Doorstep',
        gstin: '29ABCDE1234F1Z5',
        supportEmail: 'support@snakky.com',
        website: 'https://snakky.delivery'
      }
    });
  } catch (error) {
    console.error('Get invoice error:', error);
    return res.status(500).json({ success: false, error: 'Failed to generate invoice data.' });
  }
};
