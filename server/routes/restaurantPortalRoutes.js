const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

// Ensure only restaurant owners or admin can access
router.use(authenticateToken);
router.use(requireRole('restaurant', 'admin'));

// Helper to get current restaurant for logged-in user
function getRestaurantForUser(userId, role) {
  if (role === 'admin') {
    // Return first restaurant by default for admin testing or by query
    return db.prepare('SELECT * FROM restaurants LIMIT 1').get();
  }
  return db.prepare('SELECT * FROM restaurants WHERE owner_id = ?').get(userId);
}

// Get restaurant profile & overview
router.get('/my-restaurant', (req, res) => {
  const restaurant = getRestaurantForUser(req.user.id, req.user.role);
  if (!restaurant) {
    return res.status(404).json({ error: 'No restaurant found for this account' });
  }
  restaurant.cuisines = JSON.parse(restaurant.cuisines || '[]');
  res.json(restaurant);
});

// Update restaurant open/close status
router.put('/status', (req, res) => {
  const restaurant = getRestaurantForUser(req.user.id, req.user.role);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

  const { is_active } = req.body;
  db.prepare('UPDATE restaurants SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, restaurant.id);
  res.json({ message: `Restaurant is now ${is_active ? 'Online & Accepting Orders' : 'Offline'}` });
});

// Get orders queue (filtered by status)
router.get('/orders', (req, res) => {
  const restaurant = getRestaurantForUser(req.user.id, req.user.role);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

  const { status } = req.query;
  let query = `
    SELECT o.*, u.name as customer_name, u.phone as customer_phone
    FROM orders o
    JOIN users u ON o.user_id = u.id
    WHERE o.restaurant_id = ?
  `;
  const params = [restaurant.id];

  if (status && status !== 'all') {
    query += ' AND o.status = ?';
    params.push(status);
  }

  query += ' ORDER BY o.created_at DESC';

  const orders = db.prepare(query).all(...params).map(ord => {
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(ord.id).map(it => ({
      ...it,
      customizations: JSON.parse(it.customizations || '{}')
    }));
    return { ...ord, items };
  });

  res.json(orders);
});

// Update order status (accept, start prep, ready for pickup, reject)
router.put('/orders/:id/status', (req, res) => {
  const { id } = req.params;
  const { status, cancelReason } = req.body;
  // Valid transitions: 'accepted', 'preparing', 'ready_for_pickup', 'cancelled'
  const restaurant = getRestaurantForUser(req.user.id, req.user.role);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ?').get(id, restaurant.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  if (status === 'cancelled') {
    db.prepare(`
      UPDATE orders
      SET status = 'cancelled', cancel_reason = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(cancelReason || 'Cancelled by restaurant', id);
  } else {
    db.prepare(`
      UPDATE orders
      SET status = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(status, id);
  }

  // If order is ready for pickup, auto-broadcast to delivery partners or assign
  if (status === 'ready_for_pickup' && !order.delivery_partner_id) {
    // Find available online delivery partner or notify all delivery partners
    const dp = db.prepare('SELECT id FROM delivery_partners WHERE is_online = 1 AND is_available = 1 LIMIT 1').get();
    if (dp) {
      db.prepare(`
        UPDATE orders
        SET delivery_partner_id = ?, status = 'delivery_partner_assigned', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(dp.id, id);
      db.prepare('UPDATE delivery_partners SET is_available = 0, active_order_id = ? WHERE id = ?').run(id, dp.id);
    }
  }

  const updatedOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);

  // Broadcast real-time update
  if (req.io) {
    req.io.to(`order_${id}`).emit('order:status_update', {
      orderId: id,
      status: updatedOrder.status,
      delivery_partner_id: updatedOrder.delivery_partner_id
    });
    req.io.to('admin_room').emit('admin:order_updated', updatedOrder);
    if (updatedOrder.status === 'ready_for_pickup' || updatedOrder.status === 'delivery_partner_assigned') {
      req.io.emit('delivery:new_job_available', { orderId: id, restaurantName: restaurant.name });
    }
  }

  res.json({ message: `Order status updated to ${updatedOrder.status}`, order: updatedOrder });
});

// Menu Management: Get all items
router.get('/menu', (req, res) => {
  const restaurant = getRestaurantForUser(req.user.id, req.user.role);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

  const items = db.prepare(`
    SELECT fi.*, c.name as category_name
    FROM food_items fi
    JOIN categories c ON fi.category_id = c.id
    WHERE fi.restaurant_id = ?
    ORDER BY fi.created_at DESC
  `).all(restaurant.id).map(it => ({
    ...it,
    customization_options: JSON.parse(it.customization_options || '[]')
  }));

  const categories = db.prepare('SELECT * FROM categories WHERE is_active = 1').all();

  res.json({ items, categories });
});

// Add Menu Item
router.post('/menu/item', (req, res) => {
  const restaurant = getRestaurantForUser(req.user.id, req.user.role);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

  const { name, category_id, description, price, original_price, image_url, is_veg = 1, is_bestseller = 0, preparation_time = 15, calories = 350, customization_options = [] } = req.body;
  if (!name || !category_id || !price) {
    return res.status(400).json({ error: 'Name, category, and price are required' });
  }

  const id = 'food-' + uuidv4().substring(0, 8);
  db.prepare(`
    INSERT INTO food_items (
      id, restaurant_id, category_id, name, description, price, original_price,
      image_url, is_veg, is_available, is_bestseller, preparation_time, calories, customization_options
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, 1, ?, ?, ?, ?
    )
  `).run(
    id, restaurant.id, category_id, name, description || '', price, original_price || price,
    image_url || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80',
    is_veg ? 1 : 0, is_bestseller ? 1 : 0, preparation_time, calories,
    JSON.stringify(customization_options)
  );

  const created = db.prepare('SELECT * FROM food_items WHERE id = ?').get(id);
  res.status(201).json(created);
});

// Update Menu Item / Toggle Availability
router.put('/menu/item/:id', (req, res) => {
  const restaurant = getRestaurantForUser(req.user.id, req.user.role);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

  const { id } = req.params;
  const { name, category_id, description, price, original_price, image_url, is_veg, is_available, is_bestseller, preparation_time, calories, customization_options } = req.body;

  const current = db.prepare('SELECT * FROM food_items WHERE id = ? AND restaurant_id = ?').get(id, restaurant.id);
  if (!current) return res.status(404).json({ error: 'Food item not found' });

  db.prepare(`
    UPDATE food_items
    SET name = COALESCE(?, name),
        category_id = COALESCE(?, category_id),
        description = COALESCE(?, description),
        price = COALESCE(?, price),
        original_price = COALESCE(?, original_price),
        image_url = COALESCE(?, image_url),
        is_veg = COALESCE(?, is_veg),
        is_available = COALESCE(?, is_available),
        is_bestseller = COALESCE(?, is_bestseller),
        preparation_time = COALESCE(?, preparation_time),
        calories = COALESCE(?, calories),
        customization_options = COALESCE(?, customization_options)
    WHERE id = ?
  `).run(
    name, category_id, description, price, original_price, image_url,
    is_veg !== undefined ? (is_veg ? 1 : 0) : null,
    is_available !== undefined ? (is_available ? 1 : 0) : null,
    is_bestseller !== undefined ? (is_bestseller ? 1 : 0) : null,
    preparation_time, calories,
    customization_options ? JSON.stringify(customization_options) : null,
    id
  );

  const updated = db.prepare('SELECT * FROM food_items WHERE id = ?').get(id);
  res.json(updated);
});

// Delete Menu Item
router.delete('/menu/item/:id', (req, res) => {
  const restaurant = getRestaurantForUser(req.user.id, req.user.role);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

  db.prepare('DELETE FROM food_items WHERE id = ? AND restaurant_id = ?').run(req.params.id, restaurant.id);
  res.json({ message: 'Menu item deleted' });
});

// Restaurant Sales Analytics
router.get('/analytics', (req, res) => {
  const restaurant = getRestaurantForUser(req.user.id, req.user.role);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

  const totalOrders = db.prepare('SELECT COUNT(*) as count FROM orders WHERE restaurant_id = ?').get(restaurant.id).count;
  const todayRevenue = db.prepare(`
    SELECT COALESCE(SUM(grand_total), 0) as revenue
    FROM orders
    WHERE restaurant_id = ? AND payment_status = 'paid'
  `).get(restaurant.id).revenue;
  const pendingOrders = db.prepare(`
    SELECT COUNT(*) as count FROM orders
    WHERE restaurant_id = ? AND status IN ('placed', 'accepted', 'preparing')
  `).get(restaurant.id).count;
  const completedOrders = db.prepare(`
    SELECT COUNT(*) as count FROM orders
    WHERE restaurant_id = ? AND status = 'delivered'
  `).get(restaurant.id).count;
  const cancelledOrders = db.prepare(`
    SELECT COUNT(*) as count FROM orders
    WHERE restaurant_id = ? AND status = 'cancelled'
  `).get(restaurant.id).count;

  // Recent 5 orders
  const recentOrders = db.prepare(`
    SELECT o.*, u.name as customer_name
    FROM orders o
    JOIN users u ON o.user_id = u.id
    WHERE o.restaurant_id = ?
    ORDER BY o.created_at DESC
    LIMIT 5
  `).all(restaurant.id);

  res.json({
    restaurant,
    stats: {
      totalOrders,
      todayRevenue,
      pendingOrders,
      completedOrders,
      cancelledOrders,
      averageRating: restaurant.rating
    },
    recentOrders
  });
});

module.exports = router;
