const express = require('express');
const router = express.Router();
const db = require('../db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { authenticateToken, requireRole, JWT_SECRET } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC admin routes — MUST be defined BEFORE the global auth/role middleware
// ─────────────────────────────────────────────────────────────────────────────

/**
 * POST /api/admin/login
 * Called by AuthContext.adminLogin → api.adminLogin → POST /api/admin/login
 * Validates email+password, then verifies role === 'admin' before issuing JWT.
 * Non-admin credentials are explicitly rejected with 403.
 */
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const userRecord = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase().trim());
    if (!userRecord) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Verify password
    const match = await bcrypt.compare(password, userRecord.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Role gate — only admin may pass
    if (userRecord.role !== 'admin') {
      return res.status(403).json({
        error: 'Forbidden: requires one of [admin] role',
        hint: 'This portal is restricted to Super Administrators only.'
      });
    }

    const user = {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      phone: userRecord.phone,
      role: userRecord.role,
      avatar: userRecord.avatar
    };

    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    console.log(`[ADMIN LOGIN] ✅ ${user.email} authenticated at ${new Date().toISOString()}`);
    return res.json({ message: 'Admin authentication successful', user, token });
  } catch (err) {
    console.error('Admin login error:', err);
    return res.status(500).json({ error: 'Admin login failed' });
  }
});

/**
 * PUT /api/admin/change-password
 * Allows an already-authenticated admin to change their own password.
 */
router.put('/change-password', authenticateToken, requireRole('admin'), async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'currentPassword and newPassword are required' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters' });
    }

    const record = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const match = await bcrypt.compare(currentPassword, record.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const hash = await bcrypt.hash(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(hash, req.user.id);
    return res.json({ message: 'Password changed successfully' });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'Failed to change password' });
  }
});

/**
 * POST /api/admin/create-admin
 * Allows an authenticated super-admin to create another admin account.
 */
router.post('/create-admin', authenticateToken, requireRole('admin'), async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email, and password are required' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
    if (existing) {
      return res.status(400).json({ error: 'Email is already registered' });
    }

    const hash = await bcrypt.hash(password, 10);
    const newId = 'usr-' + uuidv4().substring(0, 8);
    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, role, is_verified)
      VALUES (?, ?, ?, ?, ?, 'admin', 1)
    `).run(newId, name, email.toLowerCase(), phone || '', hash);

    const created = db.prepare('SELECT id, name, email, phone, role FROM users WHERE id = ?').get(newId);
    console.log(`[ADMIN] New admin account created: ${email} by ${req.user.email}`);
    return res.status(201).json({ message: 'Admin account created successfully', user: created });
  } catch (err) {
    console.error('Create admin error:', err);
    return res.status(500).json({ error: 'Failed to create admin account' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// All routes BELOW this line require a valid admin JWT
// ─────────────────────────────────────────────────────────────────────────────
router.use(authenticateToken);
router.use(requireRole('admin'));

// Admin Dashboard Summary Metrics
router.get('/metrics', (req, res) => {
  const totalCustomers = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'customer'").get().count;
  const totalRestaurants = db.prepare('SELECT COUNT(*) as count FROM restaurants').get().count;
  const totalDeliveryPartners = db.prepare('SELECT COUNT(*) as count FROM delivery_partners').get().count;
  const totalOrders = db.prepare('SELECT COUNT(*) as count FROM orders').get().count;
  
  const totalRevenue = db.prepare("SELECT COALESCE(SUM(grand_total), 0) as rev FROM orders WHERE payment_status = 'paid'").get().rev;
  const pendingOrders = db.prepare("SELECT COUNT(*) as count FROM orders WHERE status IN ('placed', 'accepted', 'preparing')").get().count;
  const activeDeliveries = db.prepare("SELECT COUNT(*) as count FROM orders WHERE status IN ('ready_for_pickup', 'delivery_partner_assigned', 'picked_up', 'out_for_delivery')").get().count;
  const cancelledOrders = db.prepare("SELECT COUNT(*) as count FROM orders WHERE status = 'cancelled'").get().count;

  // Recent 10 orders across entire platform
  const recentOrders = db.prepare(`
    SELECT o.*, r.name as restaurant_name, u.name as customer_name
    FROM orders o
    JOIN restaurants r ON o.restaurant_id = r.id
    JOIN users u ON o.user_id = u.id
    ORDER BY o.created_at DESC
    LIMIT 10
  `).all();

  res.json({
    metrics: {
      totalCustomers,
      totalRestaurants,
      totalDeliveryPartners,
      totalOrders,
      totalRevenue: Math.round(totalRevenue),
      pendingOrders,
      activeDeliveries,
      cancelledOrders
    },
    recentOrders
  });
});

// Admin Dashboard Analytics
router.get('/analytics', (req, res) => {
  try {
    const dailyOrders = db.prepare(`
      SELECT DATE(created_at) AS date,
             COUNT(*) AS total_orders,
             COALESCE(SUM(grand_total), 0) AS revenue
      FROM orders
      WHERE created_at >= DATE('now', '-30 days')
      GROUP BY DATE(created_at)
      ORDER BY date ASC
    `).all();

    const orderStatus = db.prepare(`
      SELECT status, COUNT(*) AS count
      FROM orders
      GROUP BY status
    `).all();

    const paymentStats = db.prepare(`
      SELECT payment_status,
             COUNT(*) AS count,
             COALESCE(SUM(grand_total), 0) AS amount
      FROM orders
      GROUP BY payment_status
    `).all();

    const topRestaurants = db.prepare(`
      SELECT r.id, r.name,
             COUNT(o.id) AS total_orders,
             COALESCE(SUM(
               CASE WHEN o.payment_status = 'paid'
               THEN o.grand_total ELSE 0 END
             ), 0) AS revenue
      FROM restaurants r
      LEFT JOIN orders o ON r.id = o.restaurant_id
      GROUP BY r.id, r.name
      ORDER BY revenue DESC
      LIMIT 10
    `).all();

    const customerGrowth = db.prepare(`
      SELECT DATE(created_at) AS date,
             COUNT(*) AS new_customers
      FROM users
      WHERE role = 'customer'
        AND created_at >= DATE('now', '-30 days')
      GROUP BY DATE(created_at)
      ORDER BY date ASC
    `).all();

    res.json({
      success: true,
      dailyOrders,
      orderStatus,
      paymentStats,
      topRestaurants,
      customerGrowth
    });

  } catch (error) {
    console.error('Admin analytics error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to load admin analytics'
    });
  }
});

// Manage Restaurants
router.get('/restaurants', (req, res) => {
  const list = db.prepare(`
    SELECT r.*, u.name as owner_name, u.email as owner_email,
           (SELECT COUNT(*) FROM food_items WHERE restaurant_id = r.id) as item_count,
           (SELECT COUNT(*) FROM orders WHERE restaurant_id = r.id) as order_count
    FROM restaurants r
    JOIN users u ON r.owner_id = u.id
    ORDER BY r.created_at DESC
  `).all().map(r => ({
    ...r,
    cuisines: JSON.parse(r.cuisines || '[]')
  }));
  res.json(list);
});

// Approve or toggle restaurant
router.put('/restaurants/:id/approve', (req, res) => {
  const { is_approved } = req.body;
  db.prepare('UPDATE restaurants SET is_approved = ? WHERE id = ?').run(is_approved ? 1 : 0, req.params.id);
  res.json({ message: `Restaurant ${is_approved ? 'approved' : 'suspended'}` });
});

// Delete restaurant
router.delete('/restaurants/:id', (req, res) => {
  db.prepare('DELETE FROM restaurants WHERE id = ?').run(req.params.id);
  res.json({ message: 'Restaurant deleted' });
});

// Add new restaurant directly by Admin
router.post('/restaurants', (req, res) => {
  const { name, owner_id, description, address, city = 'Bangalore', phone, email, banner_url, logo_url, cost_for_two = 400, cuisines = ['Multi-Cuisine'] } = req.body;
  if (!name || !owner_id || !address) {
    return res.status(400).json({ error: 'Name, owner ID, and address are required' });
  }

  const id = 'rest-' + uuidv4().substring(0, 8);
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Math.floor(100 + Math.random() * 900);

  db.prepare(`
    INSERT INTO restaurants (
      id, owner_id, name, slug, description, address, city, phone, email,
      banner_url, logo_url, cost_for_two, cuisines, is_active, is_approved
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, 1, 1
    )
  `).run(
    id, owner_id, name, slug, description || '', address, city, phone || '', email || '',
    banner_url || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1200&q=80',
    logo_url || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=300&q=80',
    cost_for_two, JSON.stringify(cuisines)
  );

  const created = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(id);
  res.status(201).json(created);
});

// Manage Users
router.get('/users', (req, res) => {
  const users = db.prepare(`
    SELECT u.id, u.name, u.email, u.phone, u.role, u.is_verified, u.created_at,
           (SELECT COUNT(*) FROM orders WHERE user_id = u.id) as order_count
    FROM users u
    ORDER BY u.created_at DESC
  `).all();
  res.json(users);
});

// Update User Role
router.put('/users/:id/role', (req, res) => {
  const { role } = req.body;
  if (!['customer', 'restaurant', 'delivery', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, req.params.id);
  res.json({ message: 'User role updated' });
});

// Delete user
router.delete('/users/:id', (req, res) => {
  if (req.params.id === req.user.id) {
    return res.status(400).json({ error: 'Cannot delete current logged in admin' });
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ message: 'User deleted' });
});

// Manage Delivery Partners
router.get('/delivery-partners', (req, res) => {
  const partners = db.prepare(`
    SELECT dp.*, u.name, u.email, u.phone, u.avatar
    FROM delivery_partners dp
    JOIN users u ON dp.user_id = u.id
    ORDER BY dp.total_deliveries DESC
  `).all();
  res.json(partners);
});

// All platform orders
router.get('/orders', (req, res) => {
  const orders = db.prepare(`
    SELECT o.*, r.name as restaurant_name, u.name as customer_name,
           dp_u.name as delivery_partner_name
    FROM orders o
    JOIN restaurants r ON o.restaurant_id = r.id
    JOIN users u ON o.user_id = u.id
    LEFT JOIN delivery_partners dp ON o.delivery_partner_id = dp.id
    LEFT JOIN users dp_u ON dp.user_id = dp_u.id
    ORDER BY o.created_at DESC
  `).all().map(ord => {
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(ord.id);
    return { ...ord, items };
  });
  res.json(orders);
});

// Manage Coupons
router.get('/coupons', (req, res) => {
  const coupons = db.prepare('SELECT * FROM coupons ORDER BY is_active DESC, valid_until ASC').all();
  res.json(coupons);
});

router.post('/coupons', (req, res) => {
  const { code, description, discount_type = 'PERCENTAGE', discount_value, min_order_value = 199, max_discount = 100 } = req.body;
  if (!code || !discount_value) {
    return res.status(400).json({ error: 'Code and discount value are required' });
  }
  const id = 'cp-' + uuidv4().substring(0, 8);
  db.prepare(`
    INSERT INTO coupons (id, code, description, discount_type, discount_value, min_order_value, max_discount, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `).run(id, code.toUpperCase(), description || '', discount_type, discount_value, min_order_value, max_discount);

  const created = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
  res.status(201).json(created);
});

router.delete('/coupons/:id', (req, res) => {
  db.prepare('DELETE FROM coupons WHERE id = ?').run(req.params.id);
  res.json({ message: 'Coupon deleted' });
});

// Platform Settings (fees, commissions)
router.get('/settings', (req, res) => {
  const settings = db.prepare('SELECT * FROM settings').all();
  const obj = {};
  settings.forEach(s => { obj[s.key] = s.value; });
  res.json(obj);
});

router.put('/settings', (req, res) => {
  const upsert = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  Object.entries(req.body).forEach(([k, v]) => {
    upsert.run(k, String(v));
  });
  res.json({ message: 'Settings updated successfully' });
});

// Platform Reviews
router.get('/reviews', (req, res) => {
  const reviews = db.prepare(`
    SELECT rev.*, r.name as restaurant_name, u.name as user_name
    FROM reviews rev
    JOIN restaurants r ON rev.restaurant_id = r.id
    JOIN users u ON rev.user_id = u.id
    ORDER BY rev.created_at DESC
  `).all();
  res.json(reviews);
});

// â”€â”€â”€ Food Items (Admin CRUD) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/food-items', (req, res) => {
  const { restaurant_id, category_id } = req.query;
  let query = `
    SELECT fi.*, r.name as restaurant_name, c.name as category_name
    FROM food_items fi
    JOIN restaurants r ON fi.restaurant_id = r.id
    JOIN categories c ON fi.category_id = c.id
  `;
  const params = [];
  const wheres = [];
  if (restaurant_id) { wheres.push('fi.restaurant_id = ?'); params.push(restaurant_id); }
  if (category_id)   { wheres.push('fi.category_id = ?'); params.push(category_id); }
  if (wheres.length) query += ' WHERE ' + wheres.join(' AND ');
  query += ' ORDER BY fi.created_at DESC';
  const items = db.prepare(query).all(...params).map(fi => ({
    ...fi,
    customization_options: JSON.parse(fi.customization_options || '[]')
  }));
  res.json(items);
});

router.post('/food-items', (req, res) => {
  const { restaurant_id, category_id, name, description, price, original_price, image_url, is_veg = 1, is_bestseller = 0, preparation_time = 15, calories = 350, customization_options = [] } = req.body;
  if (!restaurant_id || !category_id || !name || !price) {
    return res.status(400).json({ error: 'restaurant_id, category_id, name, and price are required' });
  }
  const id = 'food-' + uuidv4().substring(0, 8);
  db.prepare(`
    INSERT INTO food_items (id, restaurant_id, category_id, name, description, price, original_price, image_url, is_veg, is_available, is_bestseller, preparation_time, calories, customization_options)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `).run(id, restaurant_id, category_id, name, description || '', price, original_price || price, image_url || '', is_veg ? 1 : 0, is_bestseller ? 1 : 0, preparation_time, calories, JSON.stringify(customization_options));
  res.status(201).json(db.prepare('SELECT * FROM food_items WHERE id = ?').get(id));
});

router.put('/food-items/:id', (req, res) => {
  const { name, category_id, description, price, original_price, image_url, is_veg, is_available, is_bestseller, preparation_time, calories, customization_options } = req.body;
  db.prepare(`
    UPDATE food_items SET
      name = COALESCE(?, name), category_id = COALESCE(?, category_id),
      description = COALESCE(?, description), price = COALESCE(?, price),
      original_price = COALESCE(?, original_price), image_url = COALESCE(?, image_url),
      is_veg = COALESCE(?, is_veg), is_available = COALESCE(?, is_available),
      is_bestseller = COALESCE(?, is_bestseller), preparation_time = COALESCE(?, preparation_time),
      calories = COALESCE(?, calories),
      customization_options = COALESCE(?, customization_options)
    WHERE id = ?
  `).run(name, category_id, description, price, original_price, image_url,
         is_veg !== undefined ? (is_veg ? 1 : 0) : null,
         is_available !== undefined ? (is_available ? 1 : 0) : null,
         is_bestseller !== undefined ? (is_bestseller ? 1 : 0) : null,
         preparation_time, calories,
         customization_options ? JSON.stringify(customization_options) : null,
         req.params.id);
  res.json(db.prepare('SELECT * FROM food_items WHERE id = ?').get(req.params.id));
});

router.delete('/food-items/:id', (req, res) => {
  db.prepare('DELETE FROM food_items WHERE id = ?').run(req.params.id);
  res.json({ message: 'Food item deleted' });
});

router.put('/food-items/:id/availability', (req, res) => {
  const { is_available } = req.body;
  db.prepare('UPDATE food_items SET is_available = ? WHERE id = ?').run(is_available ? 1 : 0, req.params.id);
  res.json({ message: `Food item ${is_available ? 'enabled' : 'disabled'}` });
});

// â”€â”€â”€ Categories (Admin CRUD) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/categories', (req, res) => {
  res.json(db.prepare('SELECT * FROM categories ORDER BY sort_order ASC').all());
});

router.post('/categories', (req, res) => {
  const { name, description, image_url, sort_order = 0 } = req.body;
  if (!name) return res.status(400).json({ error: 'Category name is required' });
  const id = 'cat-' + uuidv4().substring(0, 8);
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  db.prepare('INSERT INTO categories (id, name, slug, image_url, description, sort_order) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, name, slug, image_url || '', description || '', sort_order);
  res.status(201).json(db.prepare('SELECT * FROM categories WHERE id = ?').get(id));
});

router.put('/categories/:id', (req, res) => {
  const { name, description, image_url, sort_order, is_active } = req.body;
  db.prepare(`UPDATE categories SET
    name = COALESCE(?, name), description = COALESCE(?, description),
    image_url = COALESCE(?, image_url), sort_order = COALESCE(?, sort_order),
    is_active = COALESCE(?, is_active)
    WHERE id = ?
  `).run(name, description, image_url, sort_order,
         is_active !== undefined ? (is_active ? 1 : 0) : null, req.params.id);
  res.json(db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id));
});

router.delete('/categories/:id', (req, res) => {
  db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  res.json({ message: 'Category deleted' });
});

// â”€â”€â”€ Admin order management â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.put('/orders/:id/status', (req, res) => {
  const { status } = req.body;
  db.prepare('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, req.params.id);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (req.io) {
    req.io.to(`order_${req.params.id}`).emit('order:status_update', { orderId: req.params.id, status });
    req.io.to(`restaurant_${order?.restaurant_id}`).emit('restaurant:order_status_change', { orderId: req.params.id, status });
  }
  res.json({ message: `Order status updated to ${status}` });
});

router.put('/orders/:id/assign-delivery', (req, res) => {
  const { delivery_partner_id } = req.body;
  db.prepare('UPDATE orders SET delivery_partner_id = ?, status = \'delivery_partner_assigned\', updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(delivery_partner_id, req.params.id);
  if (delivery_partner_id) {
    db.prepare('UPDATE delivery_partners SET is_available = 0, active_order_id = ? WHERE id = ?')
      .run(req.params.id, delivery_partner_id);
  }
  res.json({ message: 'Delivery partner assigned' });
});

router.put('/orders/:id/cancel', (req, res) => {
  const { reason } = req.body;
  db.prepare('UPDATE orders SET status = \'cancelled\', cancel_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(reason || 'Cancelled by admin', req.params.id);
  res.json({ message: 'Order cancelled' });
});

router.post('/orders/:id/refund', (req, res) => {
  db.prepare("UPDATE orders SET payment_status = 'refunded' WHERE id = ?").run(req.params.id);
  db.prepare("UPDATE payments SET status = 'refunded' WHERE order_id = ?").run(req.params.id);
  res.json({ message: 'Refund initiated' });
});

// â”€â”€â”€ Admin restaurant update â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.put('/restaurants/:id', (req, res) => {
  const { name, description, address, city, phone, email, banner_url, logo_url, cost_for_two, cuisines } = req.body;
  db.prepare(`UPDATE restaurants SET
    name = COALESCE(?, name), description = COALESCE(?, description),
    address = COALESCE(?, address), city = COALESCE(?, city),
    phone = COALESCE(?, phone), email = COALESCE(?, email),
    banner_url = COALESCE(?, banner_url), logo_url = COALESCE(?, logo_url),
    cost_for_two = COALESCE(?, cost_for_two),
    cuisines = COALESCE(?, cuisines)
    WHERE id = ?
  `).run(name, description, address, city, phone, email, banner_url, logo_url, cost_for_two,
         cuisines ? JSON.stringify(cuisines) : null, req.params.id);
  const updated = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(req.params.id);
  if (updated) updated.cuisines = JSON.parse(updated.cuisines || '[]');
  res.json(updated);
});

// â”€â”€â”€ Delivery partner status â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.put('/delivery-partners/:id/status', (req, res) => {
  const { is_online, is_available } = req.body;
  db.prepare('UPDATE delivery_partners SET is_online = COALESCE(?, is_online), is_available = COALESCE(?, is_available) WHERE id = ?')
    .run(is_online !== undefined ? (is_online ? 1 : 0) : null,
         is_available !== undefined ? (is_available ? 1 : 0) : null,
         req.params.id);
  res.json({ message: 'Delivery partner status updated' });
});

// â”€â”€â”€ Payments admin â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/payments', (req, res) => {
  const payments = db.prepare(`
    SELECT p.*, o.grand_total as order_total, o.status as order_status,
           u.name as customer_name, u.email as customer_email,
           r.name as restaurant_name
    FROM payments p
    JOIN orders o ON p.order_id = o.id
    JOIN users u ON p.user_id = u.id
    JOIN restaurants r ON o.restaurant_id = r.id
    ORDER BY p.created_at DESC
  `).all();
  res.json({ success: true, payments });
});

router.get('/revenue-breakdown', (req, res) => {
  const totalRevenue = db.prepare("SELECT COALESCE(SUM(grand_total),0) as total FROM orders WHERE payment_status='paid'").get().total;
  const dailyRevenue = db.prepare(`
    SELECT DATE(created_at) as date, SUM(grand_total) as revenue, COUNT(*) as orders
    FROM orders WHERE payment_status='paid'
    GROUP BY DATE(created_at) ORDER BY date DESC LIMIT 30
  `).all();
  const byRestaurant = db.prepare(`
    SELECT r.name, SUM(o.grand_total) as revenue, COUNT(*) as orders
    FROM orders o JOIN restaurants r ON o.restaurant_id = r.id
    WHERE o.payment_status='paid'
    GROUP BY r.id ORDER BY revenue DESC LIMIT 10
  `).all();
  const byMethod = db.prepare(`
    SELECT payment_method, COUNT(*) as count, SUM(grand_total) as total
    FROM orders WHERE payment_status='paid'
    GROUP BY payment_method
  `).all();
  res.json({ success: true, totalRevenue, dailyRevenue, byRestaurant, byMethod });
});

router.post('/payments/manual/:id/approve', (req, res) => {
  const { note } = req.body;
  const payment = db.prepare('SELECT * FROM manual_payments WHERE id = ?').get(req.params.id);
  if (!payment) return res.status(404).json({ error: 'Manual payment not found' });
  db.transaction(() => {
    db.prepare("UPDATE manual_payments SET status='approved', admin_note=?, reviewed_by=?, reviewed_at=CURRENT_TIMESTAMP WHERE id=?")
      .run(note || 'Approved', req.user.id, req.params.id);
    db.prepare("UPDATE orders SET payment_status='paid' WHERE id=?").run(payment.order_id);
    db.prepare("UPDATE payments SET status='paid' WHERE order_id=?").run(payment.order_id);
  })();
  res.json({ success: true, message: 'Manual payment approved' });
});

router.post('/payments/manual/:id/reject', (req, res) => {
  const { note } = req.body;
  const payment = db.prepare('SELECT * FROM manual_payments WHERE id = ?').get(req.params.id);
  if (!payment) return res.status(404).json({ error: 'Manual payment not found' });
  db.prepare("UPDATE manual_payments SET status='rejected', admin_note=?, reviewed_by=?, reviewed_at=CURRENT_TIMESTAMP WHERE id=?")
    .run(note || 'Rejected', req.user.id, req.params.id);
  res.json({ success: true, message: 'Manual payment rejected' });
});

router.get('/payments/settings', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  rows.forEach(r => { map[r.key] = r.value; });
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const isConfigured = keyId.startsWith('rzp_') && !keyId.includes('REPLACE');
  res.json({ success: true, settings: { ...map, razorpay_key_id: keyId, razorpay_configured: isConfigured } });
});

router.put('/payments/settings', (req, res) => {
  const allowedKeys = ['upi_id','upi_merchant_name','upi_qr_image','upi_enabled','upi_qr_enabled','manual_upi_enabled','razorpay_enabled','cod_enabled','card_enabled','netbanking_enabled','payment_instructions','delivery_fee','platform_fee','gst_rate'];
  const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  Object.entries(req.body).forEach(([k, v]) => {
    if (allowedKeys.includes(k) && v !== undefined) upsert.run(k, String(v));
  });
  res.json({ success: true, message: 'Payment settings updated' });
});

router.post('/payments/upload-qr', (req, res) => {
  // QR upload â€” without file middleware here just store passed URL
  const { qr_url } = req.body;
  if (!qr_url) return res.status(400).json({ error: 'qr_url is required' });
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('upi_qr_image', qr_url);
  res.json({ success: true, qrUrl: qr_url });
});

// â”€â”€â”€ Coupon update â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.put('/coupons/:id', (req, res) => {
  const { code, description, discount_type, discount_value, min_order_value, max_discount, is_active } = req.body;
  db.prepare(`UPDATE coupons SET
    code = COALESCE(?, code), description = COALESCE(?, description),
    discount_type = COALESCE(?, discount_type), discount_value = COALESCE(?, discount_value),
    min_order_value = COALESCE(?, min_order_value), max_discount = COALESCE(?, max_discount),
    is_active = COALESCE(?, is_active)
    WHERE id = ?
  `).run(code, description, discount_type, discount_value, min_order_value, max_discount,
         is_active !== undefined ? (is_active ? 1 : 0) : null, req.params.id);
  res.json(db.prepare('SELECT * FROM coupons WHERE id = ?').get(req.params.id));
});

// â”€â”€â”€ Banners â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/banners', (req, res) => {
  res.json(db.prepare('SELECT * FROM banners ORDER BY sort_order ASC').all());
});

router.post('/banners', (req, res) => {
  const { title, subtitle, image_url, link_url, sort_order = 0 } = req.body;
  if (!title || !image_url) return res.status(400).json({ error: 'title and image_url are required' });
  const id = 'ban-' + uuidv4().substring(0, 8);
  db.prepare('INSERT INTO banners (id, title, subtitle, image_url, link_url, sort_order) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, title, subtitle || '', image_url, link_url || '', sort_order);
  res.status(201).json(db.prepare('SELECT * FROM banners WHERE id = ?').get(id));
});

router.put('/banners/:id', (req, res) => {
  const { title, subtitle, image_url, link_url, is_active, sort_order } = req.body;
  db.prepare(`UPDATE banners SET title=COALESCE(?,title), subtitle=COALESCE(?,subtitle), image_url=COALESCE(?,image_url), link_url=COALESCE(?,link_url), is_active=COALESCE(?,is_active), sort_order=COALESCE(?,sort_order) WHERE id=?`)
    .run(title, subtitle, image_url, link_url, is_active !== undefined ? (is_active ? 1 : 0) : null, sort_order, req.params.id);
  res.json(db.prepare('SELECT * FROM banners WHERE id = ?').get(req.params.id));
});

router.delete('/banners/:id', (req, res) => {
  db.prepare('DELETE FROM banners WHERE id = ?').run(req.params.id);
  res.json({ message: 'Banner deleted' });
});

// â”€â”€â”€ Reviews admin â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.delete('/reviews/:id', (req, res) => {
  db.prepare('DELETE FROM reviews WHERE id = ?').run(req.params.id);
  res.json({ message: 'Review deleted' });
});

// â”€â”€â”€ Complaints â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/complaints', (req, res) => {
  const rows = db.prepare(`
    SELECT c.*, u.name as user_name, u.email as user_email
    FROM complaints c JOIN users u ON c.user_id = u.id
    ORDER BY c.created_at DESC
  `).all();
  res.json(rows);
});

router.put('/complaints/:id', (req, res) => {
  const { status, admin_response } = req.body;
  db.prepare('UPDATE complaints SET status=COALESCE(?,status), admin_response=COALESCE(?,admin_response), updated_at=CURRENT_TIMESTAMP WHERE id=?')
    .run(status, admin_response, req.params.id);
  res.json(db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id));
});

// â”€â”€â”€ Notifications / Broadcast â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/notifications', (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50').all();
  res.json(rows);
});

router.post('/notifications/broadcast', (req, res) => {
  const { title, message, type = 'info' } = req.body;
  if (!title || !message) return res.status(400).json({ error: 'title and message are required' });
  // Send to all via socket
  if (req.io) {
    req.io.emit('platform:notification', { title, message, type, timestamp: new Date().toISOString() });
  }
  res.json({ success: true, message: 'Broadcast sent' });
});

// â”€â”€â”€ Activity Logs (simulated) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/activity-logs', (req, res) => {
  const logs = db.prepare(`
    SELECT 'order_created' as action, o.id as entity_id, u.name as actor, o.created_at as timestamp
    FROM orders o JOIN users u ON o.user_id = u.id
    ORDER BY o.created_at DESC LIMIT 100
  `).all();
  res.json(logs);
});

// â”€â”€â”€ Reports â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get('/reports/:type', (req, res) => {
  const { type } = req.params;
  let data = {};

  if (type === 'orders') {
    data = db.prepare(`
      SELECT DATE(created_at) as date, COUNT(*) as count, SUM(grand_total) as revenue
      FROM orders GROUP BY DATE(created_at) ORDER BY date DESC LIMIT 30
    `).all();
  } else if (type === 'customers') {
    data = db.prepare(`
      SELECT DATE(created_at) as date, COUNT(*) as new_customers
      FROM users WHERE role='customer'
      GROUP BY DATE(created_at) ORDER BY date DESC LIMIT 30
    `).all();
  } else if (type === 'restaurants') {
    data = db.prepare(`
      SELECT r.name, COUNT(o.id) as orders, COALESCE(SUM(o.grand_total),0) as revenue
      FROM restaurants r LEFT JOIN orders o ON r.id = o.restaurant_id
      GROUP BY r.id ORDER BY revenue DESC
    `).all();
  } else {
    data = { message: `Report type '${type}' not implemented` };
  }

  res.json({ success: true, type, data });
});

// ─── Customers (alias for users filtered to customer role) ───────────────────

// GET /admin/customers — list all customers with order stats
router.get('/customers', (req, res) => {
  const { search, status } = req.query;
  let query = `
    SELECT u.id, u.name, u.email, u.phone, u.role, u.is_verified, u.created_at, u.avatar,
           COALESCE(u.status, 'active') AS status,
           (SELECT COUNT(*) FROM orders WHERE user_id = u.id) AS order_count,
           (SELECT COALESCE(SUM(grand_total), 0) FROM orders WHERE user_id = u.id AND payment_status = 'paid') AS total_spent
    FROM users u
    WHERE u.role = 'customer'
  `;
  const params = [];
  if (search) {
    query += ` AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)`;
    const t = `%${search}%`;
    params.push(t, t, t);
  }
  if (status) {
    query += ` AND COALESCE(u.status, 'active') = ?`;
    params.push(status);
  }
  query += ` ORDER BY u.created_at DESC`;
  try {
    res.json(db.prepare(query).all(...params));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /admin/customers/:id — customer detail with order history and addresses
router.get('/customers/:id', (req, res) => {
  const customer = db.prepare(`
    SELECT id, name, email, phone, role, avatar, is_verified, created_at,
           COALESCE(status, 'active') AS status
    FROM users WHERE id = ?
  `).get(req.params.id);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  const orders = db.prepare(`
    SELECT o.*, r.name AS restaurant_name
    FROM orders o
    JOIN restaurants r ON o.restaurant_id = r.id
    WHERE o.user_id = ?
    ORDER BY o.created_at DESC LIMIT 20
  `).all(req.params.id);

  let addresses = [];
  try {
    addresses = db.prepare('SELECT * FROM addresses WHERE user_id = ?').all(req.params.id);
  } catch (_) { /* addresses table may not exist */ }

  const stats = db.prepare(`
    SELECT COUNT(*) AS total_orders,
           COALESCE(SUM(grand_total), 0) AS total_spent
    FROM orders WHERE user_id = ? AND payment_status = 'paid'
  `).get(req.params.id);

  res.json({ customer, orders, addresses, stats });
});

// PUT /admin/customers/:id/status — toggle active / suspended / banned
router.put('/customers/:id/status', (req, res) => {
  const { status } = req.body;
  if (!['active', 'suspended', 'banned'].includes(status)) {
    return res.status(400).json({ error: "status must be 'active', 'suspended', or 'banned'" });
  }
  try {
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, req.params.id);
    res.json({ success: true, message: `User status updated to ${status}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /admin/customers/:id — update customer profile (name, phone, etc.)
router.put('/customers/:id', (req, res) => {
  const { name, phone, is_verified } = req.body;
  db.prepare(`
    UPDATE users SET
      name = COALESCE(?, name),
      phone = COALESCE(?, phone),
      is_verified = COALESCE(?, is_verified)
    WHERE id = ? AND role = 'customer'
  `).run(name, phone, is_verified !== undefined ? (is_verified ? 1 : 0) : null, req.params.id);
  const updated = db.prepare('SELECT id, name, email, phone, role, is_verified FROM users WHERE id = ?').get(req.params.id);
  res.json(updated || { error: 'Customer not found' });
});

// DELETE /admin/customers/:id — remove customer account
router.delete('/customers/:id', (req, res) => {
  if (req.params.id === req.user.id) {
    return res.status(400).json({ error: 'Cannot delete your own admin account via customer endpoint' });
  }
  db.prepare("DELETE FROM users WHERE id = ? AND role = 'customer'").run(req.params.id);
  res.json({ success: true, message: 'Customer deleted' });
});

// ─── Complaints ───────────────────────────────────────────────────────────────

router.get('/complaints', (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT c.*, u.name AS user_name, u.email AS user_email
      FROM complaints c
      LEFT JOIN users u ON c.user_id = u.id
      ORDER BY c.created_at DESC
    `).all();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/complaints/:id', (req, res) => {
  const { status, resolution } = req.body;
  try {
    db.prepare(`
      UPDATE complaints SET
        status = COALESCE(?, status),
        resolution = COALESCE(?, resolution),
        resolved_at = CASE WHEN ? = 'resolved' THEN CURRENT_TIMESTAMP ELSE resolved_at END
      WHERE id = ?
    `).run(status, resolution, status, req.params.id);
    res.json(db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── QR Code upload (supports both file upload and URL) ──────────────────────

router.post('/payments/upload-qr-file', (req, res) => {
  // Multer-based file upload version — requires upload middleware
  const { upload: uploadMiddleware, uploadImage } = require('../middleware/upload');
  uploadMiddleware.single('qr_image')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: 'File upload error: ' + err.message });
    try {
      let qrUrl;
      if (req.file) {
        const result = await uploadImage(req.file, 'snakky/qr_codes');
        qrUrl = result && result.url ? result.url : null;
        if (!qrUrl) return res.status(500).json({ error: 'Image upload to Cloudinary failed' });
      } else if (req.body && req.body.qr_url) {
        qrUrl = req.body.qr_url;
      } else {
        return res.status(400).json({ error: 'qr_image file or qr_url is required' });
      }
      db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run('upi_qr_image', qrUrl);
      res.json({ success: true, qrUrl });
    } catch (uploadErr) {
      res.status(500).json({ error: 'QR upload failed: ' + uploadErr.message });
    }
  });
});

module.exports = router;


