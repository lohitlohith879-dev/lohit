const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { JWT_SECRET } = require('../middleware/authMiddleware');

const toNullable = (val) => (val === undefined ? null : val);

const toNullableBit = (val) => {
  if (val === undefined || val === null || val === '') return null;
  return val === true || val === 'true' || val === 1 || val === '1' ? 1 : 0;
};

const toNullableFloat = (val) => {
  if (val === undefined || val === null || val === '') return null;
  const parsed = parseFloat(val);
  return Number.isNaN(parsed) ? null : parsed;
};

const toNullableInt = (val) => {
  if (val === undefined || val === null || val === '') return null;
  const parsed = parseInt(val, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

async function emitOrderUpdate(req, orderId, payload) {
  const io = req.app.get('io');
  if (!io) return;
  try {
    const [rows] = await pool.query('SELECT order_number FROM orders WHERE id = ?', [orderId]);
    const orderNumber = rows[0]?.order_number;
    if (orderNumber) {
      io.to(`order_${orderNumber}`).emit('order:status_update', {
        orderId: orderNumber,
        ...payload,
        timestamp: new Date().toISOString()
      });
    }
    io.to('admin_room').emit('admin:order_updated', {
      orderId: orderNumber || orderId,
      ...payload
    });
  } catch (err) {
    console.warn('Socket emit warning:', err.message);
  }
}

/**
 * Helper to log all administrative actions to MySQL audit trail
 */
async function logAdminAction(adminId, adminName, action, targetType, targetId, details, req) {
  try {
    const ip = req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || '127.0.0.1';
    await pool.query(`
      INSERT INTO admin_activity_logs (admin_id, admin_name, action, target_type, target_id, details, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      adminId,
      adminName || 'SNAKKY Super Admin',
      action,
      targetType || null,
      String(targetId || ''),
      String(details || ''),
      String(ip).replace('::ffff:', '')
    ]);
  } catch (err) {
    console.error('Failed to record admin activity log:', err.message);
  }
}

// =========================================================================
// 1. ADMIN AUTHENTICATION, PROFILE & SECURITY
// =========================================================================

exports.adminLogin = async (req, res) => {
  try {
    let { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ success: false, error: 'Administrator email and password are required.' });
    }

    email = email.trim().toLowerCase();
    const [rows] = await pool.query(
      'SELECT id, name, email, phone, password_hash, role, avatar, status FROM users WHERE email = ?',
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ success: false, error: 'Invalid administrator credentials.' });
    }

    const user = rows[0];

    if (user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'Access denied. This portal is strictly restricted to Super Administrators. Customers, restaurants, and delivery partners must use their designated portals.'
      });
    }

    if (user.status !== 'active') {
      return res.status(403).json({
        success: false,
        error: `Administrator account is currently ${user.status}. Access denied.`
      });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: 'Invalid administrator credentials.' });
    }

    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    delete user.password_hash;

    await logAdminAction(user.id, user.name, 'ADMIN_LOGIN', 'session', user.id, 'Super Admin logged in successfully', req);

    return res.json({
      success: true,
      message: 'Super Administrator authenticated successfully.',
      token,
      user
    });
  } catch (error) {
    console.error('Admin login error:', error);
    return res.status(500).json({ success: false, error: 'Internal server error during administrator login.' });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      return res.status(400).json({ success: false, error: 'New password must be at least 6 characters long.' });
    }

    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (rows.length === 0) return res.status(404).json({ success: false, error: 'Admin account not found.' });

    const isMatch = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: 'Current password does not match.' });
    }

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(newPassword, salt);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);

    await logAdminAction(req.user.id, req.user.name, 'PASSWORD_CHANGE', 'admin', req.user.id, 'Super Admin passphrase updated', req);

    return res.json({ success: true, message: 'Password updated successfully.' });
  } catch (error) {
    console.error('Admin change password error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update password.' });
  }
};

exports.createAdminAccount = async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;
    if (!name || !email || !password || password.length < 6) {
      return res.status(400).json({ success: false, error: 'Name, valid email, and minimum 6-character password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing.length > 0) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    const avatar = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}`;

    const [result] = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role, avatar, status, is_verified)
       VALUES (?, ?, ?, ?, 'admin', ?, 'active', TRUE)`,
      [name.trim(), cleanEmail, phone || null, passwordHash, avatar]
    );

    await logAdminAction(req.user.id, req.user.name, 'CREATE_ADMIN_ACCOUNT', 'user', result.insertId, `Created sub-admin account ${cleanEmail}`, req);

    return res.status(201).json({ success: true, message: 'Admin account created successfully.', adminId: result.insertId });
  } catch (error) {
    console.error('Create admin error:', error);
    return res.status(500).json({ success: false, error: 'Failed to create admin account.' });
  }
};

// =========================================================================
// 2. DASHBOARD OVERVIEW & ANALYTICS
// =========================================================================

exports.getMetrics = async (req, res) => {
  try {
    const [custRow] = await pool.query('SELECT COUNT(*) as count FROM users WHERE role = "customer"');
    const [restRow] = await pool.query('SELECT COUNT(*) as count FROM restaurants');
    const [dpRow] = await pool.query('SELECT COUNT(*) as count FROM delivery_partners');
    const [foodRow] = await pool.query('SELECT COUNT(*) as count FROM food_items');
    const [orderRow] = await pool.query('SELECT COUNT(*) as count FROM orders');

    // Revenue only from verified paid orders
    const [revRow] = await pool.query('SELECT COALESCE(SUM(grand_total), 0) as rev FROM orders WHERE payment_status = "paid"');

    // Today's orders
    const [todayOrderRow] = await pool.query('SELECT COUNT(*) as count, COALESCE(SUM(grand_total), 0) as rev FROM orders WHERE DATE(created_at) = CURDATE()');

    // Status breakdown
    const [pendingRow] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE status IN ("placed", "accepted", "preparing")');
    const [completedRow] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE status = "delivered"');
    const [cancelledRow] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE status = "cancelled"');
    const [activeRow] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE status IN ("ready_for_pickup", "delivery_partner_assigned", "picked_up", "out_for_delivery")');

    // Pending restaurant approvals
    const [pendingRestRow] = await pool.query('SELECT COUNT(*) as count FROM restaurants WHERE is_approved = FALSE');

    // Active riders online
    const [activeRidersRow] = await pool.query('SELECT COUNT(*) as count FROM delivery_partners WHERE is_online = TRUE');

    // Recent 10 platform orders
    const [recentOrders] = await pool.query(`
      SELECT o.*, r.name as restaurant_name, u.name as customer_name
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      JOIN users u ON o.user_id = u.id
      ORDER BY o.created_at DESC
      LIMIT 10
    `);

    return res.json({
      metrics: {
        totalCustomers: custRow[0].count,
        totalRestaurants: restRow[0].count,
        totalDeliveryPartners: dpRow[0].count,
        totalFoodItems: foodRow[0].count,
        totalOrders: orderRow[0].count,
        todayOrders: todayOrderRow[0].count,
        todayRevenue: Math.round(todayOrderRow[0].rev),
        totalRevenue: Math.round(revRow[0].rev),
        pendingOrders: pendingRow[0].count,
        completedOrders: completedRow[0].count,
        cancelledOrders: cancelledRow[0].count,
        activeDeliveries: activeRow[0].count,
        activeDeliveryPartners: activeRidersRow[0].count,
        pendingApprovals: pendingRestRow[0].count
      },
      recentOrders
    });
  } catch (error) {
    console.error('Admin metrics error:', error);
    return res.status(500).json({ success: false, error: 'Failed to calculate platform metrics.' });
  }
};

exports.getAnalytics = async (req, res) => {
  try {
    // 1. Daily revenue for the last 7 days
    const [dailyRev] = await pool.query(`
      SELECT DATE_FORMAT(created_at, '%Y-%m-%d') as date,
             DATE_FORMAT(created_at, '%a') as day,
             COUNT(*) as order_count,
             COALESCE(SUM(grand_total), 0) as total_revenue
      FROM orders
      WHERE payment_status = 'paid'
        AND created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
      GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d'), DATE_FORMAT(created_at, '%a')
      ORDER BY date ASC
    `);

    // 2. Order status breakdown
    const [statusBreakdown] = await pool.query(`
      SELECT status, COUNT(*) as count
      FROM orders
      GROUP BY status
    `);

    // 3. Top-performing restaurants by verified revenue
    const [topRestaurants] = await pool.query(`
      SELECT r.id, r.name, r.city, r.rating,
             COUNT(o.id) as total_orders,
             COALESCE(SUM(o.grand_total), 0) as total_revenue
      FROM restaurants r
      LEFT JOIN orders o ON r.id = o.restaurant_id AND o.payment_status = 'paid'
      GROUP BY r.id
      ORDER BY total_revenue DESC
      LIMIT 5
    `);

    // 4. Popular food items by orders
    const [popularFoods] = await pool.query(`
      SELECT oi.food_item_id, oi.name, r.name as restaurant_name,
             COUNT(oi.id) as order_count,
             SUM(oi.quantity) as total_quantity,
             SUM(oi.item_total) as total_sales
      FROM order_items oi
      JOIN orders o ON oi.order_id = o.id
      JOIN restaurants r ON o.restaurant_id = r.id
      GROUP BY oi.food_item_id, oi.name, r.name
      ORDER BY total_quantity DESC
      LIMIT 6
    `);

    // 5. Customer registration trajectory
    const [customerSignups] = await pool.query(`
      SELECT DATE_FORMAT(created_at, '%Y-%m-%d') as date, COUNT(*) as new_users
      FROM users
      WHERE role = 'customer'
        AND created_at >= DATE_SUB(CURDATE(), INTERVAL 14 DAY)
      GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')
      ORDER BY date ASC
    `);

    return res.json({
      dailyRevenue: dailyRev,
      statusBreakdown,
      topRestaurants,
      popularFoods,
      customerSignups
    });
  } catch (error) {
    console.error('Admin analytics error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve analytics data.' });
  }
};

// =========================================================================
// 3. CUSTOMER MANAGEMENT
// =========================================================================

exports.getCustomers = async (req, res) => {
  try {
    const { search } = req.query;
    let query = `
      SELECT u.id, u.name, u.email, u.phone, u.avatar, u.status, u.created_at,
             COUNT(DISTINCT o.id) as order_count,
             COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN o.grand_total ELSE 0 END), 0) as total_spent,
             COUNT(DISTINCT a.id) as address_count
      FROM users u
      LEFT JOIN orders o ON u.id = o.user_id
      LEFT JOIN addresses a ON u.id = a.user_id
      WHERE u.role = 'customer'
    `;
    const params = [];

    if (search) {
      query += ` AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)`;
      const term = `%${search.trim()}%`;
      params.push(term, term, term);
    }

    query += ` GROUP BY u.id ORDER BY u.created_at DESC`;

    const [customers] = await pool.query(query, params);
    return res.json(customers);
  } catch (error) {
    console.error('Admin get customers error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve customers.' });
  }
};

exports.getCustomerDetails = async (req, res) => {
  try {
    const userId = req.params.id;
    const [userRows] = await pool.query(
      'SELECT id, name, email, phone, avatar, status, is_verified, created_at FROM users WHERE id = ?',
      [userId]
    );

    if (userRows.length === 0) {
      return res.status(404).json({ success: false, error: 'Customer not found.' });
    }

    const [addresses] = await pool.query('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC', [userId]);
    const [orders] = await pool.query(`
      SELECT o.*, r.name as restaurant_name
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      WHERE o.user_id = ?
      ORDER BY o.created_at DESC
    `, [userId]);

    const [complaints] = await pool.query('SELECT * FROM complaints WHERE user_id = ? ORDER BY created_at DESC', [userId]);

    return res.json({
      customer: userRows[0],
      addresses,
      orders,
      complaints
    });
  } catch (error) {
    console.error('Admin get customer details error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve customer details.' });
  }
};

exports.updateCustomerStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!['active', 'inactive', 'suspended', 'blocked'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Invalid account status.' });
    }

    const userId = req.params.id;
    await pool.query('UPDATE users SET status = ? WHERE id = ?', [status, userId]);

    await logAdminAction(
      req.user.id,
      req.user.name,
      status === 'blocked' ? 'BLOCK_CUSTOMER' : 'UPDATE_CUSTOMER_STATUS',
      'user',
      userId,
      `Changed customer account status to ${status}`,
      req
    );

    return res.json({ success: true, message: `Customer account is now ${status}.` });
  } catch (error) {
    console.error('Update customer status error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update customer status.' });
  }
};

// =========================================================================
// 4. RESTAURANT MANAGEMENT
// =========================================================================

exports.getRestaurants = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.*, u.name as owner_name, u.email as owner_email, u.phone as owner_phone,
             (SELECT COUNT(*) FROM food_items WHERE restaurant_id = r.id) as item_count,
             (SELECT COUNT(*) FROM orders WHERE restaurant_id = r.id) as order_count,
             COALESCE((SELECT SUM(grand_total) FROM orders WHERE restaurant_id = r.id AND payment_status = 'paid'), 0) as total_revenue
      FROM restaurants r
      JOIN users u ON r.owner_id = u.id
      ORDER BY r.created_at DESC
    `);

    const formatted = rows.map(r => ({
      ...r,
      cuisines: typeof r.cuisines === 'string' ? JSON.parse(r.cuisines || '[]') : (r.cuisines || [])
    }));

    return res.json(formatted);
  } catch (error) {
    console.error('Admin get restaurants error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve restaurants.' });
  }
};

exports.createRestaurant = async (req, res) => {
  try {
    const {
      name, owner_id, description, address, city = 'Bangalore', phone, email,
      banner_url, logo_url, cost_for_two = 400, commission_rate = 15.00,
      opening_time = '09:00', closing_time = '23:00', cuisines = ['Multi-Cuisine']
    } = req.body;

    if (!name || !owner_id || !address) {
      return res.status(400).json({ success: false, error: 'Name, owner ID, and address are required.' });
    }

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Math.floor(100 + Math.random() * 900);
    const cuisinesJson = typeof cuisines === 'string' ? cuisines : JSON.stringify(cuisines);

    const [result] = await pool.query(`
      INSERT INTO restaurants (
        owner_id, name, slug, description, address, city, phone, email,
        banner_url, logo_url, cost_for_two, commission_rate, opening_time, closing_time,
        cuisines, is_active, is_approved
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, TRUE)
    `, [
      owner_id,
      name.trim(),
      slug,
      description || '',
      address.trim(),
      city,
      phone || '',
      email || '',
      banner_url || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1200&q=80',
      logo_url || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=300&q=80',
      parseFloat(cost_for_two),
      parseFloat(commission_rate),
      opening_time,
      closing_time,
      cuisinesJson
    ]);

    await logAdminAction(req.user.id, req.user.name, 'CREATE_RESTAURANT', 'restaurant', result.insertId, `Added restaurant: ${name}`, req);

    const [created] = await pool.query('SELECT * FROM restaurants WHERE id = ?', [result.insertId]);
    return res.status(201).json(created[0]);
  } catch (error) {
    console.error('Create restaurant error:', error);
    return res.status(500).json({ success: false, error: 'Failed to register restaurant.' });
  }
};

exports.updateRestaurant = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name, description, address, city, phone, email, banner_url, logo_url,
      cost_for_two, commission_rate, opening_time, closing_time, is_active, is_pure_veg
    } = req.body;

    await pool.query(`
      UPDATE restaurants SET
        name = COALESCE(?, name),
        description = COALESCE(?, description),
        address = COALESCE(?, address),
        city = COALESCE(?, city),
        phone = COALESCE(?, phone),
        email = COALESCE(?, email),
        banner_url = COALESCE(?, banner_url),
        logo_url = COALESCE(?, logo_url),
        cost_for_two = COALESCE(?, cost_for_two),
        commission_rate = COALESCE(?, commission_rate),
        opening_time = COALESCE(?, opening_time),
        closing_time = COALESCE(?, closing_time),
        is_active = COALESCE(?, is_active),
        is_pure_veg = COALESCE(?, is_pure_veg)
      WHERE id = ?
    `, [
      toNullable(name), toNullable(description), toNullable(address), toNullable(city),
      toNullable(phone), toNullable(email), toNullable(banner_url), toNullable(logo_url),
      toNullableFloat(cost_for_two), toNullableFloat(commission_rate),
      toNullable(opening_time), toNullable(closing_time),
      toNullableBit(is_active), toNullableBit(is_pure_veg),
      id
    ]);

    await logAdminAction(req.user.id, req.user.name, 'UPDATE_RESTAURANT', 'restaurant', id, `Updated details for restaurant ID ${id}`, req);

    return res.json({ success: true, message: 'Restaurant updated successfully.' });
  } catch (error) {
    console.error('Update restaurant error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update restaurant.' });
  }
};

exports.approveRestaurant = async (req, res) => {
  try {
    const { is_approved } = req.body;
    await pool.query('UPDATE restaurants SET is_approved = ? WHERE id = ?', [is_approved ? 1 : 0, req.params.id]);

    await logAdminAction(
      req.user.id,
      req.user.name,
      is_approved ? 'APPROVE_RESTAURANT' : 'SUSPEND_RESTAURANT',
      'restaurant',
      req.params.id,
      `${is_approved ? 'Approved' : 'Suspended'} restaurant ID ${req.params.id}`,
      req
    );

    return res.json({ success: true, message: `Restaurant ${is_approved ? 'approved' : 'suspended'}.` });
  } catch (error) {
    console.error('Approve restaurant error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update restaurant approval status.' });
  }
};

exports.deleteRestaurant = async (req, res) => {
  try {
    await pool.query('DELETE FROM restaurants WHERE id = ?', [req.params.id]);
    await logAdminAction(req.user.id, req.user.name, 'DELETE_RESTAURANT', 'restaurant', req.params.id, `Deleted restaurant ID ${req.params.id}`, req);
    return res.json({ success: true, message: 'Restaurant removed successfully.' });
  } catch (error) {
    console.error('Delete restaurant error:', error);
    return res.status(500).json({ success: false, error: 'Failed to delete restaurant.' });
  }
};

// =========================================================================
// 5. FOOD MANAGEMENT
// =========================================================================

exports.getFoodItems = async (req, res) => {
  try {
    const { restaurant_id, category_id, search } = req.query;
    let query = `
      SELECT f.*, r.name as restaurant_name, c.name as category_name
      FROM food_items f
      JOIN restaurants r ON f.restaurant_id = r.id
      JOIN categories c ON f.category_id = c.id
      WHERE 1=1
    `;
    const params = [];

    if (restaurant_id) {
      query += ' AND f.restaurant_id = ?';
      params.push(restaurant_id);
    }
    if (category_id) {
      query += ' AND f.category_id = ?';
      params.push(category_id);
    }
    if (search) {
      query += ' AND (f.name LIKE ? OR f.description LIKE ?)';
      params.push(`%${search.trim()}%`, `%${search.trim()}%`);
    }

    query += ' ORDER BY f.id DESC';

    const [rows] = await pool.query(query, params);
    return res.json(rows);
  } catch (error) {
    console.error('Admin get food items error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve food items.' });
  }
};

exports.createFoodItem = async (req, res) => {
  try {
    const {
      restaurant_id, category_id, name, description, price, original_price,
      image_url, is_veg = true, is_bestseller = false, is_featured = false,
      is_recommended = false, ingredients, preparation_time = 20, calories = 350
    } = req.body;

    if (!restaurant_id || !category_id || !name || price === undefined || price === '') {
      return res.status(400).json({ success: false, error: 'Restaurant, category, name, and price are required.' });
    }

    const numPrice = parseFloat(price);
    if (Number.isNaN(numPrice) || numPrice < 0) {
      return res.status(400).json({ success: false, error: 'Please provide a valid non-negative price.' });
    }
    const numOriginal = original_price ? parseFloat(original_price) : null;
    const discountPercent = numOriginal && numOriginal > numPrice
      ? Math.round(((numOriginal - numPrice) / numOriginal) * 100)
      : 0;

    const [result] = await pool.query(`
      INSERT INTO food_items (
        restaurant_id, category_id, name, description, ingredients, price, original_price, discount_percent,
        image_url, is_veg, is_available, is_bestseller, is_featured, is_recommended,
        preparation_time, calories
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?, ?, ?, ?)
    `, [
      restaurant_id,
      category_id,
      name.trim(),
      description || '',
      ingredients || '',
      numPrice,
      numOriginal,
      discountPercent,
      image_url || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80',
      is_veg ? 1 : 0,
      is_bestseller ? 1 : 0,
      is_featured ? 1 : 0,
      is_recommended ? 1 : 0,
      parseInt(preparation_time, 10) || 20,
      parseInt(calories, 10) || 350
    ]);

    await logAdminAction(req.user.id, req.user.name, 'CREATE_FOOD_ITEM', 'food', result.insertId, `Added food dish: ${name}`, req);
    req.app.get('io')?.emit('catalog:updated', { type: 'food', action: 'created', id: result.insertId });

    const [created] = await pool.query('SELECT * FROM food_items WHERE id = ?', [result.insertId]);
    return res.status(201).json(created[0]);
  } catch (error) {
    console.error('Create food item error:', error);
    return res.status(500).json({ success: false, error: 'Failed to create food item.' });
  }
};

exports.updateFoodItem = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name, description, ingredients, price, original_price, image_url,
      is_veg, is_available, is_bestseller, is_featured, is_recommended, category_id
    } = req.body;

    await pool.query(`
      UPDATE food_items SET
        name = COALESCE(?, name),
        description = COALESCE(?, description),
        ingredients = COALESCE(?, ingredients),
        price = COALESCE(?, price),
        original_price = COALESCE(?, original_price),
        image_url = COALESCE(?, image_url),
        is_veg = COALESCE(?, is_veg),
        is_available = COALESCE(?, is_available),
        is_bestseller = COALESCE(?, is_bestseller),
        is_featured = COALESCE(?, is_featured),
        is_recommended = COALESCE(?, is_recommended),
        category_id = COALESCE(?, category_id)
      WHERE id = ?
    `, [
      toNullable(name), toNullable(description), toNullable(ingredients),
      toNullableFloat(price), toNullableFloat(original_price), toNullable(image_url),
      toNullableBit(is_veg), toNullableBit(is_available), toNullableBit(is_bestseller),
      toNullableBit(is_featured), toNullableBit(is_recommended), toNullableInt(category_id),
      id
    ]);

    await logAdminAction(req.user.id, req.user.name, 'UPDATE_FOOD_ITEM', 'food', id, `Updated food item ID ${id}`, req);
    req.app.get('io')?.emit('catalog:updated', { type: 'food', action: 'updated', id });

    return res.json({ success: true, message: 'Food item updated successfully.' });
  } catch (error) {
    console.error('Update food item error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update food item.' });
  }
};

exports.deleteFoodItem = async (req, res) => {
  try {
    await pool.query('DELETE FROM food_items WHERE id = ?', [req.params.id]);
    await logAdminAction(req.user.id, req.user.name, 'DELETE_FOOD_ITEM', 'food', req.params.id, `Deleted food item ID ${req.params.id}`, req);
    req.app.get('io')?.emit('catalog:updated', { type: 'food', action: 'deleted', id: req.params.id });
    return res.json({ success: true, message: 'Food item deleted successfully.' });
  } catch (error) {
    console.error('Delete food item error:', error);
    return res.status(500).json({ success: false, error: 'Failed to delete food item.' });
  }
};

exports.toggleFoodAvailability = async (req, res) => {
  try {
    const { is_available } = req.body;
    await pool.query('UPDATE food_items SET is_available = ? WHERE id = ?', [is_available ? 1 : 0, req.params.id]);
    req.app.get('io')?.emit('catalog:updated', { type: 'food', action: 'toggled', id: req.params.id });
    return res.json({ success: true, message: `Food availability updated.` });
  } catch (error) {
    console.error('Toggle food availability error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update availability.' });
  }
};

// =========================================================================
// 6. CATEGORY MANAGEMENT
// =========================================================================

exports.getCategories = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT c.*, COUNT(f.id) as item_count
      FROM categories c
      LEFT JOIN food_items f ON c.id = f.category_id
      GROUP BY c.id
      ORDER BY c.sort_order ASC, c.name ASC
    `);
    return res.json(rows);
  } catch (error) {
    console.error('Admin get categories error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve categories.' });
  }
};

exports.createCategory = async (req, res) => {
  try {
    const { name, image_url, description, sort_order = 0 } = req.body;
    if (!name) return res.status(400).json({ success: false, error: 'Category name is required.' });

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Math.floor(100 + Math.random() * 900);

    const [result] = await pool.query(`
      INSERT INTO categories (name, slug, image_url, description, sort_order, is_active)
      VALUES (?, ?, ?, ?, ?, TRUE)
    `, [name.trim(), slug, image_url || '', description || '', parseInt(sort_order, 10) || 0]);

    await logAdminAction(req.user.id, req.user.name, 'CREATE_CATEGORY', 'category', result.insertId, `Created category: ${name}`, req);

    const [created] = await pool.query('SELECT * FROM categories WHERE id = ?', [result.insertId]);
    return res.status(201).json(created[0]);
  } catch (error) {
    console.error('Create category error:', error);
    return res.status(500).json({ success: false, error: 'Failed to create category.' });
  }
};

exports.updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, image_url, description, sort_order, is_active } = req.body;

    await pool.query(`
      UPDATE categories SET
        name = COALESCE(?, name),
        image_url = COALESCE(?, image_url),
        description = COALESCE(?, description),
        sort_order = COALESCE(?, sort_order),
        is_active = COALESCE(?, is_active)
      WHERE id = ?
    `, [toNullable(name), toNullable(image_url), toNullable(description), toNullableInt(sort_order), toNullableBit(is_active), id]);

    await logAdminAction(req.user.id, req.user.name, 'UPDATE_CATEGORY', 'category', id, `Updated category ID ${id}`, req);

    return res.json({ success: true, message: 'Category updated successfully.' });
  } catch (error) {
    console.error('Update category error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update category.' });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    await pool.query('DELETE FROM categories WHERE id = ?', [req.params.id]);
    await logAdminAction(req.user.id, req.user.name, 'DELETE_CATEGORY', 'category', req.params.id, `Deleted category ID ${req.params.id}`, req);
    return res.json({ success: true, message: 'Category deleted successfully.' });
  } catch (error) {
    console.error('Delete category error:', error);
    return res.status(500).json({ success: false, error: 'Failed to delete category.' });
  }
};

// =========================================================================
// 7. ORDER MANAGEMENT & LIVE DISPATCH
// =========================================================================

exports.getOrders = async (req, res) => {
  try {
    const { status, restaurant_id, search } = req.query;
    let query = `
      SELECT o.*, r.name as restaurant_name, r.phone as restaurant_phone,
             u.name as customer_name, u.email as customer_email, u.phone as customer_phone,
             dp_u.name as delivery_partner_name, dp_u.phone as delivery_partner_phone,
             p.razorpay_order_id, p.razorpay_payment_id, p.gateway_order_id, p.gateway_payment_id,
             p.verification_status, p.signature_verified
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      JOIN users u ON o.user_id = u.id
      LEFT JOIN delivery_partners dp ON o.delivery_partner_id = dp.id
      LEFT JOIN users dp_u ON dp.user_id = dp_u.id
      LEFT JOIN payments p ON o.id = p.order_id
      WHERE 1=1
    `;
    const params = [];

    if (status && status !== 'all') {
      query += ' AND o.status = ?';
      params.push(status);
    }
    if (restaurant_id) {
      query += ' AND o.restaurant_id = ?';
      params.push(restaurant_id);
    }
    if (search) {
      query += ' AND (o.order_number LIKE ? OR u.name LIKE ? OR r.name LIKE ?)';
      params.push(`%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`);
    }

    query += ' ORDER BY o.created_at DESC';

    const [orders] = await pool.query(query, params);

    const ordersWithItems = await Promise.all(
      orders.map(async (ord) => {
        const [items] = await pool.query('SELECT * FROM order_items WHERE order_id = ?', [ord.id]);
        return { ...ord, items };
      })
    );

    return res.json(ordersWithItems);
  } catch (error) {
    console.error('Admin get orders error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve platform orders.' });
  }
};

exports.updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const orderId = req.params.id;

    await pool.query('UPDATE orders SET status = ? WHERE id = ?', [status, orderId]);

    // Never mark unverified online payments as paid! Only COD payments collect on delivery.
    if (status === 'delivered') {
      await pool.query(
        'UPDATE orders SET payment_status = "paid" WHERE id = ? AND payment_method = "COD" AND payment_status = "pending"',
        [orderId]
      );
      await pool.query(
        'UPDATE payments SET status = "paid", verification_status = "verified", captured_at = COALESCE(captured_at, CURRENT_TIMESTAMP) WHERE order_id = ? AND payment_method = "COD" AND status = "pending"',
        [orderId]
      );
    }

    await emitOrderUpdate(req, orderId, { status });

    await logAdminAction(req.user.id, req.user.name, 'UPDATE_ORDER_STATUS', 'order', orderId, `Set order status to ${status}`, req);

    return res.json({ success: true, message: `Order status updated to ${status}.` });
  } catch (error) {
    console.error('Update order status error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update order status.' });
  }
};

exports.assignDeliveryPartner = async (req, res) => {
  try {
    const { delivery_partner_id } = req.body;
    const orderId = req.params.id;

    await pool.query(
      'UPDATE orders SET delivery_partner_id = ?, status = "delivery_partner_assigned" WHERE id = ?',
      [delivery_partner_id, orderId]
    );

    await emitOrderUpdate(req, orderId, { status: 'delivery_partner_assigned', delivery_partner_id });

    await logAdminAction(req.user.id, req.user.name, 'ASSIGN_DELIVERY_PARTNER', 'order', orderId, `Assigned delivery partner ID ${delivery_partner_id}`, req);

    return res.json({ success: true, message: 'Delivery partner assigned successfully.' });
  } catch (error) {
    console.error('Assign delivery partner error:', error);
    return res.status(500).json({ success: false, error: 'Failed to assign delivery partner.' });
  }
};

exports.cancelOrder = async (req, res) => {
  try {
    const { reason = 'Cancelled by platform administrator' } = req.body;
    const orderId = req.params.id;

    await pool.query(
      'UPDATE orders SET status = "cancelled", cancel_reason = ? WHERE id = ?',
      [reason, orderId]
    );

    await emitOrderUpdate(req, orderId, { status: 'cancelled', reason });

    await logAdminAction(req.user.id, req.user.name, 'CANCEL_ORDER', 'order', orderId, `Cancelled order. Reason: ${reason}`, req);

    return res.json({ success: true, message: 'Order cancelled successfully.' });
  } catch (error) {
    console.error('Cancel order error:', error);
    return res.status(500).json({ success: false, error: 'Failed to cancel order.' });
  }
};

exports.processOrderRefund = async (req, res) => {
  try {
    const orderId = req.params.id;
    const [orders] = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]);
    if (orders.length === 0) return res.status(404).json({ success: false, error: 'Order not found.' });

    const order = orders[0];

    // Update order payment status
    await pool.query('UPDATE orders SET payment_status = "refunded" WHERE id = ?', [orderId]);

    // Update payments table record
    await pool.query(`
      UPDATE payments SET
        refund_amount = ?,
        refund_reason = 'Authorized platform refund processed by administrator',
        refund_status = 'processed',
        status = 'refunded'
      WHERE order_id = ?
    `, [order.grand_total, orderId]);

    await logAdminAction(
      req.user.id,
      req.user.name,
      'PROCESS_REFUND',
      'order',
      orderId,
      `Authorized full refund of ₹${order.grand_total} for Order #${order.order_number}`,
      req
    );

    return res.json({ success: true, message: `Refund of ₹${order.grand_total} processed successfully.` });
  } catch (error) {
    console.error('Process refund error:', error);
    return res.status(500).json({ success: false, error: 'Failed to process refund.' });
  }
};

// =========================================================================
// 8. DELIVERY PARTNER MANAGEMENT
// =========================================================================

exports.getDeliveryPartners = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT dp.*, u.name, u.email, u.phone, u.avatar, u.status as user_status
      FROM delivery_partners dp
      JOIN users u ON dp.user_id = u.id
      ORDER BY dp.total_deliveries DESC
    `);
    return res.json(rows);
  } catch (error) {
    console.error('Admin get delivery partners error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve delivery fleet.' });
  }
};

exports.updateDeliveryPartnerStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { is_available, is_online, vehicle_type, vehicle_number } = req.body;

    await pool.query(`
      UPDATE delivery_partners SET
        is_available = COALESCE(?, is_available),
        is_online = COALESCE(?, is_online),
        vehicle_type = COALESCE(?, vehicle_type),
        vehicle_number = COALESCE(?, vehicle_number)
      WHERE id = ?
    `, [toNullableBit(is_available), toNullableBit(is_online), toNullable(vehicle_type), toNullable(vehicle_number), id]);

    await logAdminAction(req.user.id, req.user.name, 'UPDATE_DELIVERY_PARTNER', 'partner', id, `Updated delivery partner ID ${id}`, req);

    return res.json({ success: true, message: 'Delivery partner record updated.' });
  } catch (error) {
    console.error('Update delivery partner error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update partner.' });
  }
};

// =========================================================================
// 9. PAYMENT & REVENUE MANAGEMENT
// =========================================================================

exports.getPayments = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT p.*, o.order_number, o.payment_method as order_pay_method,
             u.name as customer_name, u.email as customer_email,
             r.name as restaurant_name
      FROM payments p
      JOIN orders o ON p.order_id = o.id
      JOIN users u ON p.user_id = u.id
      JOIN restaurants r ON o.restaurant_id = r.id
      ORDER BY p.created_at DESC
    `);
    return res.json(rows);
  } catch (error) {
    console.error('Admin get payments error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve payment records.' });
  }
};

exports.getRevenueReport = async (req, res) => {
  try {
    const [rev] = await pool.query(`
      SELECT 
        COALESCE(SUM(grand_total), 0) as gross_gmv,
        COALESCE(SUM(subtotal), 0) as food_subtotal,
        COALESCE(SUM(delivery_fee), 0) as total_delivery_fees,
        COALESCE(SUM(platform_fee), 0) as total_platform_fees,
        COALESCE(SUM(tax), 0) as total_gst
      FROM orders
      WHERE payment_status = 'paid'
    `);

    // Estimate platform commission at 15% of food subtotal + platform fees
    const grossGmv = parseFloat(rev[0].gross_gmv);
    const subtotal = parseFloat(rev[0].food_subtotal);
    const platformCommission = Math.round(subtotal * 0.15);
    const restaurantPayouts = Math.round(subtotal * 0.85);

    return res.json({
      grossGmv,
      foodSubtotal: subtotal,
      platformCommission,
      restaurantPayouts,
      totalDeliveryFees: parseFloat(rev[0].total_delivery_fees),
      totalPlatformFees: parseFloat(rev[0].total_platform_fees),
      totalGst: parseFloat(rev[0].total_gst)
    });
  } catch (error) {
    console.error('Revenue report error:', error);
    return res.status(500).json({ success: false, error: 'Failed to calculate revenue breakdown.' });
  }
};

// =========================================================================
// 10. COUPONS & PROMOTIONS MANAGEMENT
// =========================================================================

exports.getCoupons = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM coupons ORDER BY is_active DESC, id DESC');
    return res.json(rows);
  } catch (error) {
    console.error('Admin get coupons error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve coupons.' });
  }
};

exports.createCoupon = async (req, res) => {
  try {
    const { code, description, discount_type = 'PERCENTAGE', discount_value, min_order_value = 199, max_discount = 100 } = req.body;
    if (!code || !discount_value) {
      return res.status(400).json({ success: false, error: 'Coupon code and discount value are required.' });
    }

    const [result] = await pool.query(`
      INSERT INTO coupons (code, description, discount_type, discount_value, min_order_value, max_discount, is_active)
      VALUES (?, ?, ?, ?, ?, ?, TRUE)
    `, [
      code.trim().toUpperCase(),
      description || '',
      discount_type,
      parseFloat(discount_value),
      parseFloat(min_order_value),
      parseFloat(max_discount)
    ]);

    await logAdminAction(req.user.id, req.user.name, 'CREATE_COUPON', 'coupon', result.insertId, `Created coupon ${code.toUpperCase()}`, req);

    const [created] = await pool.query('SELECT * FROM coupons WHERE id = ?', [result.insertId]);
    return res.status(201).json(created[0]);
  } catch (error) {
    console.error('Admin create coupon error:', error);
    return res.status(500).json({ success: false, error: 'Failed to create coupon.' });
  }
};

exports.updateCoupon = async (req, res) => {
  try {
    const { id } = req.params;
    const { description, discount_type, discount_value, min_order_value, max_discount, is_active } = req.body;

    await pool.query(`
      UPDATE coupons SET
        description = COALESCE(?, description),
        discount_type = COALESCE(?, discount_type),
        discount_value = COALESCE(?, discount_value),
        min_order_value = COALESCE(?, min_order_value),
        max_discount = COALESCE(?, max_discount),
        is_active = COALESCE(?, is_active)
      WHERE id = ?
    `, [
      toNullable(description), toNullable(discount_type),
      toNullableFloat(discount_value), toNullableFloat(min_order_value),
      toNullableFloat(max_discount), toNullableBit(is_active), id
    ]);

    await logAdminAction(req.user.id, req.user.name, 'UPDATE_COUPON', 'coupon', id, `Updated coupon ID ${id}`, req);

    return res.json({ success: true, message: 'Coupon updated successfully.' });
  } catch (error) {
    console.error('Update coupon error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update coupon.' });
  }
};

exports.deleteCoupon = async (req, res) => {
  try {
    await pool.query('DELETE FROM coupons WHERE id = ?', [req.params.id]);
    await logAdminAction(req.user.id, req.user.name, 'DELETE_COUPON', 'coupon', req.params.id, `Deleted coupon ID ${req.params.id}`, req);
    return res.json({ success: true, message: 'Coupon deleted successfully.' });
  } catch (error) {
    console.error('Admin delete coupon error:', error);
    return res.status(500).json({ success: false, error: 'Failed to delete coupon.' });
  }
};

// =========================================================================
// 11. HOMEPAGE & BANNER MANAGEMENT
// =========================================================================

exports.getBanners = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM banners ORDER BY sort_order ASC, id DESC');
    return res.json(rows);
  } catch (error) {
    console.error('Admin get banners error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve banners.' });
  }
};

exports.createBanner = async (req, res) => {
  try {
    const { title, subtitle, image_url, badge_text = 'PROMO', sort_order = 0 } = req.body;
    if (!title || !image_url) {
      return res.status(400).json({ success: false, error: 'Banner title and image URL are required.' });
    }

    const [result] = await pool.query(`
      INSERT INTO banners (title, subtitle, image_url, badge_text, sort_order, is_active)
      VALUES (?, ?, ?, ?, ?, TRUE)
    `, [title.trim(), subtitle || '', image_url.trim(), badge_text, parseInt(sort_order, 10) || 0]);

    await logAdminAction(req.user.id, req.user.name, 'CREATE_BANNER', 'banner', result.insertId, `Created banner: ${title}`, req);

    const [created] = await pool.query('SELECT * FROM banners WHERE id = ?', [result.insertId]);
    return res.status(201).json(created[0]);
  } catch (error) {
    console.error('Create banner error:', error);
    return res.status(500).json({ success: false, error: 'Failed to create banner.' });
  }
};

exports.updateBanner = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, subtitle, image_url, badge_text, sort_order, is_active } = req.body;

    await pool.query(`
      UPDATE banners SET
        title = COALESCE(?, title),
        subtitle = COALESCE(?, subtitle),
        image_url = COALESCE(?, image_url),
        badge_text = COALESCE(?, badge_text),
        sort_order = COALESCE(?, sort_order),
        is_active = COALESCE(?, is_active)
      WHERE id = ?
    `, [toNullable(title), toNullable(subtitle), toNullable(image_url), toNullable(badge_text), toNullableInt(sort_order), toNullableBit(is_active), id]);

    await logAdminAction(req.user.id, req.user.name, 'UPDATE_BANNER', 'banner', id, `Updated banner ID ${id}`, req);

    return res.json({ success: true, message: 'Banner updated successfully.' });
  } catch (error) {
    console.error('Update banner error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update banner.' });
  }
};

exports.deleteBanner = async (req, res) => {
  try {
    await pool.query('DELETE FROM banners WHERE id = ?', [req.params.id]);
    await logAdminAction(req.user.id, req.user.name, 'DELETE_BANNER', 'banner', req.params.id, `Deleted banner ID ${req.params.id}`, req);
    return res.json({ success: true, message: 'Banner deleted successfully.' });
  } catch (error) {
    console.error('Delete banner error:', error);
    return res.status(500).json({ success: false, error: 'Failed to delete banner.' });
  }
};

// =========================================================================
// 12. CUSTOMER REVIEWS & COMPLAINTS
// =========================================================================

exports.getReviews = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT rev.*, r.name as restaurant_name, u.name as user_name, o.order_number
      FROM reviews rev
      JOIN restaurants r ON rev.restaurant_id = r.id
      JOIN users u ON rev.user_id = u.id
      LEFT JOIN orders o ON rev.order_id = o.id
      ORDER BY rev.created_at DESC
    `);
    return res.json(rows.map(rev => ({
      ...rev,
      photos: typeof rev.photos === 'string' ? JSON.parse(rev.photos || '[]') : (rev.photos || [])
    })));
  } catch (error) {
    console.error('Admin get reviews error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve reviews.' });
  }
};

exports.moderateReview = async (req, res) => {
  try {
    const { id } = req.params;
    const { is_approved, moderation_note } = req.body;

    const [rows] = await pool.query('SELECT restaurant_id FROM reviews WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Review not found.' });
    }

    await pool.query(
      'UPDATE reviews SET is_approved = ?, moderation_note = ? WHERE id = ?',
      [is_approved ? 1 : 0, toNullable(moderation_note), id]
    );

    const [stats] = await pool.query(
      'SELECT AVG(rating) as avg_rating FROM reviews WHERE restaurant_id = ? AND is_approved = TRUE',
      [rows[0].restaurant_id]
    );
    if (stats[0]?.avg_rating !== null && stats[0]?.avg_rating !== undefined) {
      await pool.query(
        'UPDATE restaurants SET rating = ? WHERE id = ?',
        [parseFloat(Number(stats[0].avg_rating).toFixed(1)), rows[0].restaurant_id]
      );
    }

    await logAdminAction(
      req.user.id,
      req.user.name,
      is_approved ? 'APPROVE_REVIEW' : 'HIDE_REVIEW',
      'review',
      id,
      `${is_approved ? 'Approved' : 'Hidden'} review ID ${id}${moderation_note ? `: ${moderation_note}` : ''}`,
      req
    );

    return res.json({ success: true, message: `Review ${is_approved ? 'approved' : 'hidden'} successfully.` });
  } catch (error) {
    console.error('Moderate review error:', error);
    return res.status(500).json({ success: false, error: 'Failed to moderate review.' });
  }
};

exports.deleteReview = async (req, res) => {
  try {
    await pool.query('DELETE FROM reviews WHERE id = ?', [req.params.id]);
    await logAdminAction(req.user.id, req.user.name, 'DELETE_REVIEW', 'review', req.params.id, `Moderated review ID ${req.params.id}`, req);
    return res.json({ success: true, message: 'Review deleted successfully.' });
  } catch (error) {
    console.error('Delete review error:', error);
    return res.status(500).json({ success: false, error: 'Failed to delete review.' });
  }
};

exports.getComplaints = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT c.*, u.name as user_name, u.email as user_email, u.phone as user_phone,
             o.order_number, r.name as restaurant_name
      FROM complaints c
      JOIN users u ON c.user_id = u.id
      LEFT JOIN orders o ON c.order_id = o.id
      LEFT JOIN restaurants r ON c.restaurant_id = r.id
      ORDER BY c.created_at DESC
    `);
    return res.json(rows);
  } catch (error) {
    console.error('Admin get complaints error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve complaints.' });
  }
};

exports.updateComplaint = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, admin_response } = req.body;

    await pool.query(`
      UPDATE complaints SET
        status = COALESCE(?, status),
        admin_response = COALESCE(?, admin_response)
      WHERE id = ?
    `, [toNullable(status), toNullable(admin_response), id]);

    await logAdminAction(req.user.id, req.user.name, 'UPDATE_COMPLAINT', 'complaint', id, `Updated complaint ID ${id} to ${status}`, req);

    return res.json({ success: true, message: 'Complaint updated successfully.' });
  } catch (error) {
    console.error('Update complaint error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update complaint.' });
  }
};

// =========================================================================
// 13. NOTIFICATION MANAGEMENT & BROADCASTS
// =========================================================================

exports.getNotifications = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT n.*, u.name as recipient_name, u.role as recipient_role
      FROM notifications n
      JOIN users u ON n.user_id = u.id
      ORDER BY n.created_at DESC
      LIMIT 100
    `);
    return res.json(rows);
  } catch (error) {
    console.error('Admin get notifications error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve notifications.' });
  }
};

exports.broadcastNotification = async (req, res) => {
  try {
    const { title, message, type = 'promo', target_role = 'all' } = req.body;
    if (!title || !message) {
      return res.status(400).json({ success: false, error: 'Notification title and message are required.' });
    }

    let userQuery = 'SELECT id FROM users WHERE status = "active"';
    const params = [];
    if (target_role && target_role !== 'all') {
      userQuery += ' AND role = ?';
      params.push(target_role);
    }

    const [users] = await pool.query(userQuery, params);

    for (const u of users) {
      await pool.query(
        'INSERT INTO notifications (user_id, title, message, type, link) VALUES (?, ?, ?, ?, "/home")',
        [u.id, title.trim(), message.trim(), type]
      );
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('broadcast:announcement', { title, message, type });
      users.forEach((u) => {
        io.to(`user_${u.id}`).emit('user:notification', {
          title: title.trim(),
          message: message.trim(),
          type,
          link: '/home',
          is_read: 0,
          created_at: new Date().toISOString()
        });
      });
    }

    await logAdminAction(
      req.user.id,
      req.user.name,
      'BROADCAST_NOTIFICATION',
      'notification',
      target_role,
      `Broadcasted to ${users.length} users (${target_role}): ${title}`,
      req
    );

    return res.json({ success: true, message: `Notification broadcasted to ${users.length} users successfully.` });
  } catch (error) {
    console.error('Broadcast notification error:', error);
    return res.status(500).json({ success: false, error: 'Failed to broadcast notification.' });
  }
};

// =========================================================================
// 14. ADMIN ACTIVITY AUDIT LOG
// =========================================================================

exports.getActivityLogs = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM admin_activity_logs ORDER BY created_at DESC LIMIT 150');
    return res.json(rows);
  } catch (error) {
    console.error('Admin get activity logs error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve activity logs.' });
  }
};

// =========================================================================
// 15. REPORTS EXPORT
// =========================================================================

exports.getReportData = async (req, res) => {
  try {
    const { type } = req.params;

    if (type === 'sales') {
      const [rows] = await pool.query(`
        SELECT o.order_number, o.created_at, u.name as customer, r.name as restaurant,
               o.subtotal, o.delivery_fee, o.tax, o.platform_fee, o.grand_total, o.payment_method, o.payment_status
        FROM orders o
        JOIN users u ON o.user_id = u.id
        JOIN restaurants r ON o.restaurant_id = r.id
        ORDER BY o.created_at DESC
      `);
      return res.json({ title: 'Daily Sales & Orders Report', data: rows });
    }

    if (type === 'restaurants') {
      const [rows] = await pool.query(`
        SELECT r.name, r.city, r.commission_rate, r.rating,
               COUNT(o.id) as orders_count,
               COALESCE(SUM(o.grand_total), 0) as total_volume,
               COALESCE(SUM(o.subtotal * (r.commission_rate / 100)), 0) as platform_commission
        FROM restaurants r
        LEFT JOIN orders o ON r.id = o.restaurant_id AND o.payment_status = 'paid'
        GROUP BY r.id
        ORDER BY total_volume DESC
      `);
      return res.json({ title: 'Restaurant Performance & Commission Report', data: rows });
    }

    if (type === 'customers') {
      const [rows] = await pool.query(`
        SELECT u.id, u.name, u.email, u.phone, u.status, u.created_at,
               COUNT(o.id) as total_orders,
               COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN o.grand_total ELSE 0 END), 0) as total_spent
        FROM users u
        LEFT JOIN orders o ON u.id = o.user_id
        WHERE u.role = 'customer'
        GROUP BY u.id
        ORDER BY total_spent DESC
      `);
      return res.json({ title: 'Customer Lifetime Value Report', data: rows });
    }

    if (type === 'riders') {
      const [rows] = await pool.query(`
        SELECT dp.id, u.name, u.phone, dp.vehicle_type, dp.vehicle_number,
               dp.total_deliveries, dp.total_earnings, dp.rating, dp.is_online
        FROM delivery_partners dp
        JOIN users u ON dp.user_id = u.id
        ORDER BY dp.total_deliveries DESC
      `);
      return res.json({ title: 'Delivery Fleet Performance Report', data: rows });
    }

    return res.status(400).json({ success: false, error: 'Invalid report type requested.' });
  } catch (error) {
    console.error('Admin report data error:', error);
    return res.status(500).json({ success: false, error: 'Failed to generate report.' });
  }
};

// =========================================================================
// 16. PLATFORM SETTINGS
// =========================================================================

exports.getSettings = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM settings');
    let payRows = [];
    try {
      const [pr] = await pool.query('SELECT setting_key, setting_value FROM payment_settings');
      payRows = pr;
    } catch (_) {
      // Ignore if table not yet migrated
    }
    const settings = {
      upi_enabled: 'true',
      manual_upi_enabled: 'true',
      razorpay_enabled: 'true',
      upi_id: '8123670980-2@ibl',
      upi_merchant_name: 'SNAKKY TECHNOLOGIES PVT LTD',
      upi_qr_image: '/uploads/qr/snakky_upi_qr.jpg',
      upi_qr_enabled: 'true',
      cod_enabled: 'true',
      card_enabled: 'true',
      netbanking_enabled: 'true',
      delivery_fee: '35',
      platform_fee: '5',
      default_commission: '15',
      gst_rate: '5',
      support_email: 'support@snakky.com',
      razorpay_key_id: (process.env.RAZORPAY_KEY_ID && !['REPLACE_ME', 'YOUR_KEY'].some(m => process.env.RAZORPAY_KEY_ID.includes(m))) ? process.env.RAZORPAY_KEY_ID : '',
      cancellation_policy: 'Orders can be cancelled free of charge within 60 seconds of restaurant acceptance.'
    };
    rows.forEach(r => { settings[r.key_name] = r.value; });
    payRows.forEach(r => { settings[r.setting_key] = r.setting_value; });
    return res.json(settings);
  } catch (error) {
    console.error('Admin get settings error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve settings.' });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const paymentKeys = new Set([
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
    ]);

    for (const [key, val] of Object.entries(req.body)) {
      if (val === undefined || key === 'razorpay_key_secret' || key === 'razorpay_webhook_secret') continue;
      await pool.query(
        'INSERT INTO settings (key_name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = ?',
        [key, String(val), String(val)]
      );
      if (paymentKeys.has(key)) {
        await pool.query(
          'INSERT INTO payment_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = ?',
          [key, String(val), String(val)]
        );
      }
    }

    await logAdminAction(req.user.id, req.user.name, 'UPDATE_SETTINGS', 'settings', 'global', 'Updated platform fees, GST & operational policies', req);

    return res.json({ success: true, message: 'Platform settings updated successfully.' });
  } catch (error) {
    console.error('Admin update settings error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update settings.' });
  }
};

// =========================================================================
// 17. SNAKKY GOLD MEMBERSHIP MANAGEMENT
// =========================================================================

exports.getMemberships = async (req, res) => {
  try {
    const [plans] = await pool.query('SELECT * FROM membership_plans ORDER BY price ASC');
    const [subscriptions] = await pool.query(`
      SELECT um.*, u.name as user_name, u.email as user_email,
             mp.name as plan_name, mp.code as plan_code
      FROM user_memberships um
      JOIN users u ON um.user_id = u.id
      JOIN membership_plans mp ON um.plan_id = mp.id
      ORDER BY um.created_at DESC
      LIMIT 100
    `);
    const activeCount = subscriptions.filter(s => s.status === 'active' && new Date(s.expires_at) > new Date()).length;
    const totalRevenue = subscriptions
      .filter(s => ['active', 'expired'].includes(s.status))
      .reduce((sum, s) => sum + parseFloat(s.amount_paid || 0), 0);

    return res.json({
      plans,
      subscriptions,
      stats: {
        activeSubscribers: activeCount,
        totalSubscriptions: subscriptions.length,
        membershipRevenue: Math.round(totalRevenue)
      }
    });
  } catch (error) {
    console.error('Admin get memberships error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve membership data.' });
  }
};

exports.createMembershipPlan = async (req, res) => {
  try {
    const { code, name, description, price, duration_days = 30, free_delivery_min_order = 149, extra_discount_percent = 10 } = req.body;
    if (!code || !name || price === undefined) {
      return res.status(400).json({ success: false, error: 'Plan code, name, and price are required.' });
    }
    const [result] = await pool.query(
      `INSERT INTO membership_plans (code, name, description, price, duration_days, free_delivery_min_order, extra_discount_percent, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        code.trim().toUpperCase(),
        name.trim(),
        description || '',
        parseFloat(price),
        parseInt(duration_days, 10) || 30,
        parseFloat(free_delivery_min_order) || 0,
        parseInt(extra_discount_percent, 10) || 0
      ]
    );
    await logAdminAction(req.user.id, req.user.name, 'CREATE_MEMBERSHIP_PLAN', 'membership_plan', result.insertId, `Created Gold plan ${name}`, req);
    const [created] = await pool.query('SELECT * FROM membership_plans WHERE id = ?', [result.insertId]);
    return res.status(201).json(created[0]);
  } catch (error) {
    console.error('Create membership plan error:', error);
    return res.status(500).json({ success: false, error: 'Failed to create membership plan.' });
  }
};

exports.updateMembershipPlan = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, price, duration_days, free_delivery_min_order, extra_discount_percent, is_active } = req.body;
    await pool.query(
      `UPDATE membership_plans SET
         name = COALESCE(?, name),
         description = COALESCE(?, description),
         price = COALESCE(?, price),
         duration_days = COALESCE(?, duration_days),
         free_delivery_min_order = COALESCE(?, free_delivery_min_order),
         extra_discount_percent = COALESCE(?, extra_discount_percent),
         is_active = COALESCE(?, is_active)
       WHERE id = ?`,
      [
        toNullable(name),
        toNullable(description),
        toNullableFloat(price),
        toNullableInt(duration_days),
        toNullableFloat(free_delivery_min_order),
        toNullableInt(extra_discount_percent),
        toNullableBit(is_active),
        id
      ]
    );
    await logAdminAction(req.user.id, req.user.name, 'UPDATE_MEMBERSHIP_PLAN', 'membership_plan', id, `Updated Gold plan ID ${id}`, req);
    return res.json({ success: true, message: 'Membership plan updated.' });
  } catch (error) {
    console.error('Update membership plan error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update membership plan.' });
  }
};

exports.updateUserMembershipStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, extend_days } = req.body;
    if (extend_days) {
      await pool.query(
        `UPDATE user_memberships
         SET status = 'active',
             starts_at = COALESCE(starts_at, NOW()),
             expires_at = DATE_ADD(GREATEST(COALESCE(expires_at, NOW()), NOW()), INTERVAL ? DAY)
         WHERE id = ?`,
        [parseInt(extend_days, 10), id]
      );
    } else if (status) {
      await pool.query('UPDATE user_memberships SET status = ? WHERE id = ?', [status, id]);
    }
    await logAdminAction(req.user.id, req.user.name, 'UPDATE_USER_MEMBERSHIP', 'user_membership', id, `Updated subscription ID ${id}`, req);
    return res.json({ success: true, message: 'User membership updated.' });
  } catch (error) {
    console.error('Update user membership error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update user membership.' });
  }
};
