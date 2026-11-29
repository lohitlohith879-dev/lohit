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
 * Validates email+password, then verifies role === 'admin' before issuing JWT.
 * Non-admin credentials are explicitly rejected with 403.
 */
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const userRecord = await db.getOne(
      'SELECT * FROM users WHERE email = $1',
      [email.toLowerCase().trim()]
    );
    if (!userRecord) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const match = await bcrypt.compare(password, userRecord.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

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

    const record = await db.getOne('SELECT * FROM users WHERE id = $1', [req.user.id]);
    const match = await bcrypt.compare(currentPassword, record.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await db.run(
      'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
      [newHash, req.user.id]
    );
    return res.json({ message: 'Admin password updated successfully' });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'Failed to update password' });
  }
});

/**
 * POST /api/admin/create-admin
 */
router.post('/create-admin', authenticateToken, requireRole('admin'), async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email, and password are required' });
    }

    const existing = await db.getOne('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
    if (existing) {
      return res.status(400).json({ error: 'Email is already registered' });
    }

    const hash = await bcrypt.hash(password, 10);
    const newId = 'usr-' + uuidv4().substring(0, 8);
    await db.run(
      `INSERT INTO users (id, name, email, phone, password_hash, role, is_verified)
       VALUES ($1, $2, $3, $4, $5, 'admin', 1)`,
      [newId, name, email.toLowerCase(), phone || '', hash]
    );

    const created = await db.getOne('SELECT id, name, email, phone, role FROM users WHERE id = $1', [newId]);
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
router.get('/metrics', async (req, res) => {
  try {
    const totalCustomers = (await db.getOne("SELECT COUNT(*)::int AS count FROM users WHERE role = 'customer'")).count;
    const totalRestaurants = (await db.getOne('SELECT COUNT(*)::int AS count FROM restaurants')).count;
    const totalDeliveryPartners = (await db.getOne('SELECT COUNT(*)::int AS count FROM delivery_partners')).count;
    const totalOrders = (await db.getOne('SELECT COUNT(*)::int AS count FROM orders')).count;

    const totalRevenue = (await db.getOne("SELECT COALESCE(SUM(grand_total), 0)::float AS rev FROM orders WHERE payment_status = 'paid'")).rev;
    const pendingOrders = (await db.getOne("SELECT COUNT(*)::int AS count FROM orders WHERE status IN ('placed', 'accepted', 'preparing')")).count;
    const activeDeliveries = (await db.getOne("SELECT COUNT(*)::int AS count FROM orders WHERE status IN ('ready_for_pickup', 'delivery_partner_assigned', 'picked_up', 'out_for_delivery')")).count;
    const cancelledOrders = (await db.getOne("SELECT COUNT(*)::int AS count FROM orders WHERE status = 'cancelled'")).count;

    const recentOrders = await db.getAll(`
      SELECT o.*, r.name AS restaurant_name, u.name AS customer_name
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      JOIN users u ON o.user_id = u.id
      ORDER BY o.created_at DESC
      LIMIT 10
    `);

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
  } catch (err) {
    console.error('Admin metrics error:', err);
    res.status(500).json({ error: 'Failed to load admin metrics' });
  }
});

// Admin Dashboard Analytics
router.get('/analytics', async (req, res) => {
  try {
    const dailyOrders = await db.getAll(`
      SELECT TO_CHAR(created_at::date, 'YYYY-MM-DD') AS date,
             COUNT(*)::int AS total_orders,
             COALESCE(SUM(grand_total), 0)::float AS revenue
      FROM orders
      WHERE created_at >= NOW() - INTERVAL '30 days'
      GROUP BY created_at::date
      ORDER BY date ASC
    `);

    const orderStatus = await db.getAll(`
      SELECT status, COUNT(*)::int AS count
      FROM orders
      GROUP BY status
    `);

    const paymentStats = await db.getAll(`
      SELECT payment_status,
             COUNT(*)::int AS count,
             COALESCE(SUM(grand_total), 0)::float AS amount
      FROM orders
      GROUP BY payment_status
    `);

    const topRestaurants = await db.getAll(`
      SELECT r.id, r.name,
             COUNT(o.id)::int AS total_orders,
             COALESCE(SUM(
               CASE WHEN o.payment_status = 'paid'
               THEN o.grand_total ELSE 0 END
             ), 0)::float AS revenue
      FROM restaurants r
      LEFT JOIN orders o ON r.id = o.restaurant_id
      GROUP BY r.id, r.name
      ORDER BY revenue DESC
      LIMIT 10
    `);

    const customerGrowth = await db.getAll(`
      SELECT TO_CHAR(created_at::date, 'YYYY-MM-DD') AS date,
             COUNT(*)::int AS new_customers
      FROM users
      WHERE role = 'customer'
        AND created_at >= NOW() - INTERVAL '30 days'
      GROUP BY created_at::date
      ORDER BY date ASC
    `);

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
router.get('/restaurants', async (req, res) => {
  try {
    const rows = await db.getAll(`
      SELECT r.*, u.name AS owner_name, u.email AS owner_email,
             (SELECT COUNT(*)::int FROM food_items WHERE restaurant_id = r.id) AS item_count,
             (SELECT COUNT(*)::int FROM orders WHERE restaurant_id = r.id) AS order_count
      FROM restaurants r
      JOIN users u ON r.owner_id = u.id
      ORDER BY r.created_at DESC
    `);
    const list = rows.map(r => ({
      ...r,
      cuisines: JSON.parse(r.cuisines || '[]')
    }));
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch restaurants' });
  }
});

router.put('/restaurants/:id/approve', async (req, res) => {
  try {
    const { is_approved } = req.body;
    await db.run('UPDATE restaurants SET is_approved = $1 WHERE id = $2', [is_approved ? 1 : 0, req.params.id]);
    res.json({ message: `Restaurant ${is_approved ? 'approved' : 'suspended'}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update restaurant approval' });
  }
});

router.delete('/restaurants/:id', async (req, res) => {
  try {
    await db.run('DELETE FROM restaurants WHERE id = $1', [req.params.id]);
    res.json({ message: 'Restaurant deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete restaurant' });
  }
});

router.post('/restaurants', async (req, res) => {
  try {
    const {
      name,
      owner_id,
      description,
      address,
      city = 'Bangalore',
      phone,
      email,
      banner_url,
      logo_url,
      cost_for_two = 400,
      cuisines = ['Multi-Cuisine']
    } = req.body;
    if (!name || !owner_id || !address) {
      return res.status(400).json({ error: 'Name, owner ID, and address are required' });
    }

    const id = 'rest-' + uuidv4().substring(0, 8);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Math.floor(100 + Math.random() * 900);

    await db.run(
      `INSERT INTO restaurants (
        id, owner_id, name, slug, description, address, city, phone, email,
        banner_url, logo_url, cost_for_two, cuisines, is_active, is_approved
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9,
        $10, $11, $12, $13, 1, 1
      )`,
      [
        id, owner_id, name, slug, description || '', address, city, phone || '', email || '',
        banner_url || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1200&q=80',
        logo_url || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=300&q=80',
        cost_for_two, JSON.stringify(cuisines)
      ]
    );

    const created = await db.getOne('SELECT * FROM restaurants WHERE id = $1', [id]);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create restaurant' });
  }
});

// Manage Users
router.get('/users', async (req, res) => {
  try {
    const users = await db.getAll(`
      SELECT u.id, u.name, u.email, u.phone, u.role, u.is_verified, u.created_at,
             (SELECT COUNT(*)::int FROM orders WHERE user_id = u.id) AS order_count
      FROM users u
      ORDER BY u.created_at DESC
    `);
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

router.put('/users/:id/role', async (req, res) => {
  try {
    const { role } = req.body;
    if (!['customer', 'restaurant', 'delivery', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }
    await db.run('UPDATE users SET role = $1 WHERE id = $2', [role, req.params.id]);
    res.json({ message: 'User role updated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update user role' });
  }
});

router.delete('/users/:id', async (req, res) => {
  try {
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'Cannot delete current logged in admin' });
    }
    await db.run('DELETE FROM users WHERE id = $1', [req.params.id]);
    res.json({ message: 'User deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// Manage Delivery Partners
router.get('/delivery-partners', async (req, res) => {
  try {
    const partners = await db.getAll(`
      SELECT dp.*, u.name, u.email, u.phone, u.avatar
      FROM delivery_partners dp
      JOIN users u ON dp.user_id = u.id
      ORDER BY dp.total_deliveries DESC
    `);
    res.json(partners);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch delivery partners' });
  }
});

// All platform orders
router.get('/orders', async (req, res) => {
  try {
    const rawOrders = await db.getAll(`
      SELECT o.*, r.name AS restaurant_name, u.name AS customer_name,
             dp_u.name AS delivery_partner_name
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      JOIN users u ON o.user_id = u.id
      LEFT JOIN delivery_partners dp ON o.delivery_partner_id = dp.id
      LEFT JOIN users dp_u ON dp.user_id = dp_u.id
      ORDER BY o.created_at DESC
    `);
    const orders = await Promise.all(
      rawOrders.map(async (ord) => {
        const items = await db.getAll('SELECT * FROM order_items WHERE order_id = $1', [ord.id]);
        return { ...ord, items };
      })
    );
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// Manage Coupons
router.get('/coupons', async (req, res) => {
  try {
    const coupons = await db.getAll('SELECT * FROM coupons ORDER BY is_active DESC, valid_until ASC');
    res.json(coupons);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch coupons' });
  }
});

router.post('/coupons', async (req, res) => {
  try {
    const {
      code,
      description,
      discount_type = 'PERCENTAGE',
      discount_value,
      min_order_value = 199,
      max_discount = 100
    } = req.body;
    if (!code || !discount_value) {
      return res.status(400).json({ error: 'Code and discount value are required' });
    }
    const id = 'cp-' + uuidv4().substring(0, 8);
    await db.run(
      `INSERT INTO coupons (id, code, description, discount_type, discount_value, min_order_value, max_discount, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1)`,
      [id, code.toUpperCase(), description || '', discount_type, discount_value, min_order_value, max_discount]
    );

    const created = await db.getOne('SELECT * FROM coupons WHERE id = $1', [id]);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create coupon' });
  }
});

router.delete('/coupons/:id', async (req, res) => {
  try {
    await db.run('DELETE FROM coupons WHERE id = $1', [req.params.id]);
    res.json({ message: 'Coupon deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete coupon' });
  }
});

// Platform Settings
router.get('/settings', async (req, res) => {
  try {
    const settings = await db.getAll('SELECT * FROM settings');
    const obj = {};
    settings.forEach(s => { obj[s.key] = s.value; });
    res.json(obj);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

router.put('/settings', async (req, res) => {
  try {
    for (const [k, v] of Object.entries(req.body)) {
      await db.run(
        `INSERT INTO settings (key, value) VALUES ($1, $2)
         ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`,
        [k, String(v)]
      );
    }
    res.json({ message: 'Settings updated successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

// Platform Reviews
router.get('/reviews', async (req, res) => {
  try {
    const reviews = await db.getAll(`
      SELECT rev.*, r.name AS restaurant_name, u.name AS user_name
      FROM reviews rev
      JOIN restaurants r ON rev.restaurant_id = r.id
      JOIN users u ON rev.user_id = u.id
      ORDER BY rev.created_at DESC
    `);
    res.json(reviews);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch reviews' });
  }
});

// ─── Food Items (Admin CRUD) ────────────────────────────────────────────────
router.get('/food-items', async (req, res) => {
  try {
    const { restaurant_id, category_id } = req.query;
    let query = `
      SELECT fi.*, r.name AS restaurant_name, c.name AS category_name
      FROM food_items fi
      JOIN restaurants r ON fi.restaurant_id = r.id
      JOIN categories c ON fi.category_id = c.id
    `;
    const params = [];
    const wheres = [];
    let idx = 1;
    if (restaurant_id) { wheres.push(`fi.restaurant_id = $${idx++}`); params.push(restaurant_id); }
    if (category_id)   { wheres.push(`fi.category_id = $${idx++}`); params.push(category_id); }
    if (wheres.length) query += ' WHERE ' + wheres.join(' AND ');
    query += ' ORDER BY fi.created_at DESC';

    const rows = await db.getAll(query, params);
    const items = rows.map(fi => ({
      ...fi,
      customization_options: JSON.parse(fi.customization_options || '[]')
    }));
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch food items' });
  }
});

router.post('/food-items', async (req, res) => {
  try {
    const {
      restaurant_id,
      category_id,
      name,
      description,
      price,
      original_price,
      image_url,
      is_veg = 1,
      is_bestseller = 0,
      preparation_time = 15,
      calories = 350,
      customization_options = []
    } = req.body;
    if (!restaurant_id || !category_id || !name || !price) {
      return res.status(400).json({ error: 'restaurant_id, category_id, name, and price are required' });
    }
    const id = 'food-' + uuidv4().substring(0, 8);
    await db.run(
      `INSERT INTO food_items (id, restaurant_id, category_id, name, description, price, original_price, image_url, is_veg, is_available, is_bestseller, preparation_time, calories, customization_options)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, $10, $11, $12, $13)`,
      [
        id, restaurant_id, category_id, name, description || '', price, original_price || price,
        image_url || '', is_veg ? 1 : 0, is_bestseller ? 1 : 0, preparation_time, calories,
        JSON.stringify(customization_options)
      ]
    );
    res.status(201).json(await db.getOne('SELECT * FROM food_items WHERE id = $1', [id]));
  } catch (err) {
    res.status(500).json({ error: 'Failed to create food item' });
  }
});

router.put('/food-items/:id', async (req, res) => {
  try {
    const {
      name, category_id, description, price, original_price, image_url,
      is_veg, is_available, is_bestseller, preparation_time, calories, customization_options
    } = req.body;
    await db.run(
      `UPDATE food_items SET
        name = COALESCE($1::text, name),
        category_id = COALESCE($2::text, category_id),
        description = COALESCE($3::text, description),
        price = COALESCE($4::double precision, price),
        original_price = COALESCE($5::double precision, original_price),
        image_url = COALESCE($6::text, image_url),
        is_veg = COALESCE($7::integer, is_veg),
        is_available = COALESCE($8::integer, is_available),
        is_bestseller = COALESCE($9::integer, is_bestseller),
        preparation_time = COALESCE($10::integer, preparation_time),
        calories = COALESCE($11::integer, calories),
        customization_options = COALESCE($12::text, customization_options)
       WHERE id = $13`,
      [
        name ?? null,
        category_id ?? null,
        description ?? null,
        price ?? null,
        original_price ?? null,
        image_url ?? null,
        is_veg !== undefined ? (is_veg ? 1 : 0) : null,
        is_available !== undefined ? (is_available ? 1 : 0) : null,
        is_bestseller !== undefined ? (is_bestseller ? 1 : 0) : null,
        preparation_time ?? null,
        calories ?? null,
        customization_options ? JSON.stringify(customization_options) : null,
        req.params.id
      ]
    );
    res.json(await db.getOne('SELECT * FROM food_items WHERE id = $1', [req.params.id]));
  } catch (err) {
    res.status(500).json({ error: 'Failed to update food item' });
  }
});

router.delete('/food-items/:id', async (req, res) => {
  try {
    await db.run('DELETE FROM food_items WHERE id = $1', [req.params.id]);
    res.json({ message: 'Food item deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete food item' });
  }
});

router.put('/food-items/:id/availability', async (req, res) => {
  try {
    const { is_available } = req.body;
    await db.run('UPDATE food_items SET is_available = $1 WHERE id = $2', [is_available ? 1 : 0, req.params.id]);
    res.json({ message: `Food item ${is_available ? 'enabled' : 'disabled'}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update availability' });
  }
});

// ─── Categories (Admin CRUD) ────────────────────────────────────────────────
router.get('/categories', async (req, res) => {
  try {
    res.json(await db.getAll('SELECT * FROM categories ORDER BY sort_order ASC'));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

router.post('/categories', async (req, res) => {
  try {
    const { name, description, image_url, sort_order = 0 } = req.body;
    if (!name) return res.status(400).json({ error: 'Category name is required' });
    const id = 'cat-' + uuidv4().substring(0, 8);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await db.run(
      'INSERT INTO categories (id, name, slug, image_url, description, sort_order) VALUES ($1, $2, $3, $4, $5, $6)',
      [id, name, slug, image_url || '', description || '', sort_order]
    );
    res.status(201).json(await db.getOne('SELECT * FROM categories WHERE id = $1', [id]));
  } catch (err) {
    res.status(500).json({ error: 'Failed to create category' });
  }
});

router.put('/categories/:id', async (req, res) => {
  try {
    const { name, description, image_url, sort_order, is_active } = req.body;
    await db.run(
      `UPDATE categories SET
        name = COALESCE($1::text, name),
        description = COALESCE($2::text, description),
        image_url = COALESCE($3::text, image_url),
        sort_order = COALESCE($4::integer, sort_order),
        is_active = COALESCE($5::integer, is_active)
       WHERE id = $6`,
      [
        name ?? null,
        description ?? null,
        image_url ?? null,
        sort_order ?? null,
        is_active !== undefined ? (is_active ? 1 : 0) : null,
        req.params.id
      ]
    );
    res.json(await db.getOne('SELECT * FROM categories WHERE id = $1', [req.params.id]));
  } catch (err) {
    res.status(500).json({ error: 'Failed to update category' });
  }
});

router.delete('/categories/:id', async (req, res) => {
  try {
    await db.run('DELETE FROM categories WHERE id = $1', [req.params.id]);
    res.json({ message: 'Category deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete category' });
  }
});

// ─── Admin order management ─────────────────────────────────────────────────
router.put('/orders/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    await db.run('UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2', [status, req.params.id]);
    const order = await db.getOne('SELECT * FROM orders WHERE id = $1', [req.params.id]);
    if (req.io) {
      req.io.to(`order_${req.params.id}`).emit('order:status_update', { orderId: req.params.id, status });
      req.io.to(`restaurant_${order?.restaurant_id}`).emit('restaurant:order_status_change', { orderId: req.params.id, status });
    }
    res.json({ message: `Order status updated to ${status}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update order status' });
  }
});

router.put('/orders/:id/assign-delivery', async (req, res) => {
  try {
    const { delivery_partner_id } = req.body;
    await db.run(
      `UPDATE orders SET delivery_partner_id = $1, status = 'delivery_partner_assigned', updated_at = NOW() WHERE id = $2`,
      [delivery_partner_id, req.params.id]
    );
    if (delivery_partner_id) {
      await db.run(
        'UPDATE delivery_partners SET is_available = 0, active_order_id = $1 WHERE id = $2',
        [req.params.id, delivery_partner_id]
      );
    }
    res.json({ message: 'Delivery partner assigned' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to assign delivery partner' });
  }
});

router.put('/orders/:id/cancel', async (req, res) => {
  try {
    const { reason } = req.body;
    await db.run(
      `UPDATE orders SET status = 'cancelled', cancel_reason = $1, updated_at = NOW() WHERE id = $2`,
      [reason || 'Cancelled by admin', req.params.id]
    );
    res.json({ message: 'Order cancelled' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to cancel order' });
  }
});

router.post('/orders/:id/refund', async (req, res) => {
  try {
    await db.transaction(async (tx) => {
      await tx.run(`UPDATE orders SET payment_status = 'refunded' WHERE id = $1`, [req.params.id]);
      await tx.run(`UPDATE payments SET status = 'refunded' WHERE order_id = $1`, [req.params.id]);
    });
    res.json({ message: 'Refund initiated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to initiate refund' });
  }
});

// ─── Admin restaurant update ────────────────────────────────────────────────
router.put('/restaurants/:id', async (req, res) => {
  try {
    const { name, description, address, city, phone, email, banner_url, logo_url, cost_for_two, cuisines } = req.body;
    await db.run(
      `UPDATE restaurants SET
        name = COALESCE($1::text, name),
        description = COALESCE($2::text, description),
        address = COALESCE($3::text, address),
        city = COALESCE($4::text, city),
        phone = COALESCE($5::text, phone),
        email = COALESCE($6::text, email),
        banner_url = COALESCE($7::text, banner_url),
        logo_url = COALESCE($8::text, logo_url),
        cost_for_two = COALESCE($9::double precision, cost_for_two),
        cuisines = COALESCE($10::text, cuisines)
       WHERE id = $11`,
      [
        name ?? null,
        description ?? null,
        address ?? null,
        city ?? null,
        phone ?? null,
        email ?? null,
        banner_url ?? null,
        logo_url ?? null,
        cost_for_two ?? null,
        cuisines ? JSON.stringify(cuisines) : null,
        req.params.id
      ]
    );
    const updated = await db.getOne('SELECT * FROM restaurants WHERE id = $1', [req.params.id]);
    if (updated) updated.cuisines = JSON.parse(updated.cuisines || '[]');
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update restaurant' });
  }
});

// ─── Delivery partner status ────────────────────────────────────────────────
router.put('/delivery-partners/:id/status', async (req, res) => {
  try {
    const { is_online, is_available } = req.body;
    await db.run(
      `UPDATE delivery_partners SET
        is_online = COALESCE($1::integer, is_online),
        is_available = COALESCE($2::integer, is_available)
       WHERE id = $3`,
      [
        is_online !== undefined ? (is_online ? 1 : 0) : null,
        is_available !== undefined ? (is_available ? 1 : 0) : null,
        req.params.id
      ]
    );
    res.json({ message: 'Delivery partner status updated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update delivery partner status' });
  }
});

// ─── Payments admin ─────────────────────────────────────────────────────────
router.get('/payments', async (req, res) => {
  try {
    const payments = await db.getAll(`
      SELECT p.*, o.grand_total AS order_total, o.status AS order_status,
             u.name AS customer_name, u.email AS customer_email,
             r.name AS restaurant_name
      FROM payments p
      JOIN orders o ON p.order_id = o.id
      JOIN users u ON p.user_id = u.id
      JOIN restaurants r ON o.restaurant_id = r.id
      ORDER BY p.created_at DESC
    `);
    res.json({ success: true, payments });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch payments' });
  }
});

router.get('/revenue-breakdown', async (req, res) => {
  try {
    const totalRevenue = (await db.getOne("SELECT COALESCE(SUM(grand_total), 0)::float AS total FROM orders WHERE payment_status = 'paid'")).total;
    const dailyRevenue = await db.getAll(`
      SELECT TO_CHAR(created_at::date, 'YYYY-MM-DD') AS date,
             SUM(grand_total)::float AS revenue,
             COUNT(*)::int AS orders
      FROM orders WHERE payment_status = 'paid'
      GROUP BY created_at::date ORDER BY date DESC LIMIT 30
    `);
    const byRestaurant = await db.getAll(`
      SELECT r.name, SUM(o.grand_total)::float AS revenue, COUNT(*)::int AS orders
      FROM orders o JOIN restaurants r ON o.restaurant_id = r.id
      WHERE o.payment_status = 'paid'
      GROUP BY r.id, r.name ORDER BY revenue DESC LIMIT 10
    `);
    const byMethod = await db.getAll(`
      SELECT payment_method, COUNT(*)::int AS count, SUM(grand_total)::float AS total
      FROM orders WHERE payment_status = 'paid'
      GROUP BY payment_method
    `);
    res.json({ success: true, totalRevenue, dailyRevenue, byRestaurant, byMethod });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load revenue breakdown' });
  }
});

router.post('/payments/manual/:id/approve', async (req, res) => {
  try {
    const { note } = req.body;
    const payment = await db.getOne('SELECT * FROM manual_payments WHERE id = $1', [req.params.id]);
    if (!payment) return res.status(404).json({ error: 'Manual payment not found' });

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE manual_payments SET status = 'approved', admin_note = $1, reviewed_by = $2, reviewed_at = NOW() WHERE id = $3`,
        [note || 'Approved', req.user.id, req.params.id]
      );
      await tx.run(`UPDATE orders SET payment_status = 'paid' WHERE id = $1`, [payment.order_id]);
      await tx.run(`UPDATE payments SET status = 'paid' WHERE order_id = $1`, [payment.order_id]);
    });
    res.json({ success: true, message: 'Manual payment approved' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to approve manual payment' });
  }
});

router.post('/payments/manual/:id/reject', async (req, res) => {
  try {
    const { note } = req.body;
    const payment = await db.getOne('SELECT * FROM manual_payments WHERE id = $1', [req.params.id]);
    if (!payment) return res.status(404).json({ error: 'Manual payment not found' });

    await db.run(
      `UPDATE manual_payments SET status = 'rejected', admin_note = $1, reviewed_by = $2, reviewed_at = NOW() WHERE id = $3`,
      [note || 'Rejected', req.user.id, req.params.id]
    );
    res.json({ success: true, message: 'Manual payment rejected' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to reject manual payment' });
  }
});

router.get('/payments/settings', async (req, res) => {
  try {
    const rows = await db.getAll('SELECT key, value FROM settings');
    const map = {};
    rows.forEach(r => { map[r.key] = r.value; });
    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const isConfigured = keyId.startsWith('rzp_') && !keyId.includes('REPLACE');
    res.json({ success: true, settings: { ...map, razorpay_key_id: keyId, razorpay_configured: isConfigured } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch payment settings' });
  }
});

router.put('/payments/settings', async (req, res) => {
  try {
    const allowedKeys = [
      'upi_id', 'upi_merchant_name', 'upi_qr_image', 'upi_enabled', 'upi_qr_enabled',
      'manual_upi_enabled', 'razorpay_enabled', 'cod_enabled', 'card_enabled',
      'netbanking_enabled', 'payment_instructions', 'delivery_fee', 'platform_fee', 'gst_rate'
    ];
    for (const [k, v] of Object.entries(req.body)) {
      if (allowedKeys.includes(k) && v !== undefined) {
        await db.run(
          `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`,
          [k, String(v)]
        );
      }
    }
    res.json({ success: true, message: 'Payment settings updated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update payment settings' });
  }
});

router.post('/payments/upload-qr', async (req, res) => {
  try {
    const { qr_url } = req.body;
    if (!qr_url) return res.status(400).json({ error: 'qr_url is required' });
    await db.run(
      `INSERT INTO settings (key, value) VALUES ('upi_qr_image', $1) ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`,
      [qr_url]
    );
    res.json({ success: true, qrUrl: qr_url });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save QR URL' });
  }
});

router.post('/payments/upload-qr-file', (req, res) => {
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
      await db.run(
        `INSERT INTO settings (key, value) VALUES ('upi_qr_image', $1) ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`,
        [qrUrl]
      );
      res.json({ success: true, qrUrl });
    } catch (uploadErr) {
      res.status(500).json({ error: 'QR upload failed: ' + uploadErr.message });
    }
  });
});

// ─── Coupon update ──────────────────────────────────────────────────────────
router.put('/coupons/:id', async (req, res) => {
  try {
    const { code, description, discount_type, discount_value, min_order_value, max_discount, is_active } = req.body;
    await db.run(
      `UPDATE coupons SET
        code = COALESCE($1::text, code),
        description = COALESCE($2::text, description),
        discount_type = COALESCE($3::text, discount_type),
        discount_value = COALESCE($4::double precision, discount_value),
        min_order_value = COALESCE($5::double precision, min_order_value),
        max_discount = COALESCE($6::double precision, max_discount),
        is_active = COALESCE($7::integer, is_active)
       WHERE id = $8`,
      [
        code ?? null,
        description ?? null,
        discount_type ?? null,
        discount_value ?? null,
        min_order_value ?? null,
        max_discount ?? null,
        is_active !== undefined ? (is_active ? 1 : 0) : null,
        req.params.id
      ]
    );
    res.json(await db.getOne('SELECT * FROM coupons WHERE id = $1', [req.params.id]));
  } catch (err) {
    res.status(500).json({ error: 'Failed to update coupon' });
  }
});

// ─── Banners ────────────────────────────────────────────────────────────────
router.get('/banners', async (req, res) => {
  try {
    res.json(await db.getAll('SELECT * FROM banners ORDER BY sort_order ASC'));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch banners' });
  }
});

router.post('/banners', async (req, res) => {
  try {
    const { title, subtitle, image_url, link_url, sort_order = 0 } = req.body;
    if (!title || !image_url) return res.status(400).json({ error: 'title and image_url are required' });
    const id = 'ban-' + uuidv4().substring(0, 8);
    await db.run(
      'INSERT INTO banners (id, title, subtitle, image_url, link_url, sort_order) VALUES ($1, $2, $3, $4, $5, $6)',
      [id, title, subtitle || '', image_url, link_url || '', sort_order]
    );
    res.status(201).json(await db.getOne('SELECT * FROM banners WHERE id = $1', [id]));
  } catch (err) {
    res.status(500).json({ error: 'Failed to create banner' });
  }
});

router.put('/banners/:id', async (req, res) => {
  try {
    const { title, subtitle, image_url, link_url, is_active, sort_order } = req.body;
    await db.run(
      `UPDATE banners SET
        title = COALESCE($1::text, title),
        subtitle = COALESCE($2::text, subtitle),
        image_url = COALESCE($3::text, image_url),
        link_url = COALESCE($4::text, link_url),
        is_active = COALESCE($5::integer, is_active),
        sort_order = COALESCE($6::integer, sort_order)
       WHERE id = $7`,
      [
        title ?? null,
        subtitle ?? null,
        image_url ?? null,
        link_url ?? null,
        is_active !== undefined ? (is_active ? 1 : 0) : null,
        sort_order ?? null,
        req.params.id
      ]
    );
    res.json(await db.getOne('SELECT * FROM banners WHERE id = $1', [req.params.id]));
  } catch (err) {
    res.status(500).json({ error: 'Failed to update banner' });
  }
});

router.delete('/banners/:id', async (req, res) => {
  try {
    await db.run('DELETE FROM banners WHERE id = $1', [req.params.id]);
    res.json({ message: 'Banner deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete banner' });
  }
});

// ─── Reviews admin ──────────────────────────────────────────────────────────
router.delete('/reviews/:id', async (req, res) => {
  try {
    await db.run('DELETE FROM reviews WHERE id = $1', [req.params.id]);
    res.json({ message: 'Review deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete review' });
  }
});

// ─── Complaints ─────────────────────────────────────────────────────────────
router.get('/complaints', async (req, res) => {
  try {
    const rows = await db.getAll(`
      SELECT c.*, u.name AS user_name, u.email AS user_email
      FROM complaints c
      LEFT JOIN users u ON c.user_id = u.id
      ORDER BY c.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/complaints/:id', async (req, res) => {
  try {
    const { status, admin_response, resolution } = req.body;
    const responseText = admin_response ?? resolution ?? null;
    await db.run(
      `UPDATE complaints SET
        status = COALESCE($1::text, status),
        admin_response = COALESCE($2::text, admin_response),
        updated_at = NOW()
       WHERE id = $3`,
      [status ?? null, responseText, req.params.id]
    );
    res.json(await db.getOne('SELECT * FROM complaints WHERE id = $1', [req.params.id]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Notifications / Broadcast ──────────────────────────────────────────────
router.get('/notifications', async (req, res) => {
  try {
    const rows = await db.getAll('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

router.post('/notifications/broadcast', (req, res) => {
  const { title, message, type = 'info' } = req.body;
  if (!title || !message) return res.status(400).json({ error: 'title and message are required' });
  if (req.io) {
    req.io.emit('platform:notification', { title, message, type, timestamp: new Date().toISOString() });
  }
  res.json({ success: true, message: 'Broadcast sent' });
});

// ─── Activity Logs ──────────────────────────────────────────────────────────
router.get('/activity-logs', async (req, res) => {
  try {
    const logs = await db.getAll(`
      SELECT 'order_created' AS action, o.id AS entity_id, u.name AS actor, o.created_at AS timestamp
      FROM orders o JOIN users u ON o.user_id = u.id
      ORDER BY o.created_at DESC LIMIT 100
    `);
    res.json(logs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch activity logs' });
  }
});

// ─── Reports ────────────────────────────────────────────────────────────────
router.get('/reports/:type', async (req, res) => {
  try {
    const { type } = req.params;
    let data = {};

    if (type === 'orders') {
      data = await db.getAll(`
        SELECT TO_CHAR(created_at::date, 'YYYY-MM-DD') AS date,
               COUNT(*)::int AS count,
               COALESCE(SUM(grand_total), 0)::float AS revenue
        FROM orders GROUP BY created_at::date ORDER BY date DESC LIMIT 30
      `);
    } else if (type === 'customers') {
      data = await db.getAll(`
        SELECT TO_CHAR(created_at::date, 'YYYY-MM-DD') AS date,
               COUNT(*)::int AS new_customers
        FROM users WHERE role = 'customer'
        GROUP BY created_at::date ORDER BY date DESC LIMIT 30
      `);
    } else if (type === 'restaurants') {
      data = await db.getAll(`
        SELECT r.name, COUNT(o.id)::int AS orders, COALESCE(SUM(o.grand_total), 0)::float AS revenue
        FROM restaurants r LEFT JOIN orders o ON r.id = o.restaurant_id
        GROUP BY r.id, r.name ORDER BY revenue DESC
      `);
    } else {
      data = { message: `Report type '${type}' not implemented` };
    }

    res.json({ success: true, type, data });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate report' });
  }
});

// ─── Customers ──────────────────────────────────────────────────────────────
router.get('/customers', async (req, res) => {
  try {
    const { search, status } = req.query;
    let query = `
      SELECT u.id, u.name, u.email, u.phone, u.role, u.is_verified, u.created_at, u.avatar,
             COALESCE(u.status, 'active') AS status,
             (SELECT COUNT(*)::int FROM orders WHERE user_id = u.id) AS order_count,
             (SELECT COALESCE(SUM(grand_total), 0)::float FROM orders WHERE user_id = u.id AND payment_status = 'paid') AS total_spent
      FROM users u
      WHERE u.role = 'customer'
    `;
    const params = [];
    let idx = 1;
    if (search) {
      query += ` AND (u.name ILIKE $${idx} OR u.email ILIKE $${idx + 1} OR u.phone ILIKE $${idx + 2})`;
      const t = `%${search}%`;
      params.push(t, t, t);
      idx += 3;
    }
    if (status) {
      query += ` AND COALESCE(u.status, 'active') = $${idx}`;
      params.push(status);
      idx += 1;
    }
    query += ` ORDER BY u.created_at DESC`;
    res.json(await db.getAll(query, params));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/customers/:id', async (req, res) => {
  try {
    const customer = await db.getOne(
      `SELECT id, name, email, phone, role, avatar, is_verified, created_at,
              COALESCE(status, 'active') AS status
       FROM users WHERE id = $1`,
      [req.params.id]
    );
    if (!customer) return res.status(404).json({ error: 'Customer not found' });

    const orders = await db.getAll(
      `SELECT o.*, r.name AS restaurant_name
       FROM orders o
       JOIN restaurants r ON o.restaurant_id = r.id
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC LIMIT 20`,
      [req.params.id]
    );

    const addresses = await db.getAll('SELECT * FROM addresses WHERE user_id = $1', [req.params.id]);

    const stats = await db.getOne(
      `SELECT COUNT(*)::int AS total_orders,
              COALESCE(SUM(grand_total), 0)::float AS total_spent
       FROM orders WHERE user_id = $1 AND payment_status = 'paid'`,
      [req.params.id]
    );

    res.json({ customer, orders, addresses, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/customers/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!['active', 'suspended', 'banned'].includes(status)) {
      return res.status(400).json({ error: "status must be 'active', 'suspended', or 'banned'" });
    }
    await db.run('UPDATE users SET status = $1 WHERE id = $2', [status, req.params.id]);
    res.json({ success: true, message: `User status updated to ${status}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/customers/:id', async (req, res) => {
  try {
    const { name, phone, is_verified } = req.body;
    await db.run(
      `UPDATE users SET
        name = COALESCE($1::text, name),
        phone = COALESCE($2::text, phone),
        is_verified = COALESCE($3::integer, is_verified)
       WHERE id = $4 AND role = 'customer'`,
      [name ?? null, phone ?? null, is_verified !== undefined ? (is_verified ? 1 : 0) : null, req.params.id]
    );
    const updated = await db.getOne('SELECT id, name, email, phone, role, is_verified FROM users WHERE id = $1', [req.params.id]);
    res.json(updated || { error: 'Customer not found' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/customers/:id', async (req, res) => {
  try {
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'Cannot delete your own admin account via customer endpoint' });
    }
    await db.run(`DELETE FROM users WHERE id = $1 AND role = 'customer'`, [req.params.id]);
    res.json({ success: true, message: 'Customer deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
