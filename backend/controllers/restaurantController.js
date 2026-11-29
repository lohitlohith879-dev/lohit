const { pool } = require('../config/db');
const { uploadImage } = require('../middleware/uploadMiddleware');

/**
 * Public: Get restaurants with filters (Search, Cuisine, Pure Veg, Ratings, Sorting)
 */
exports.getRestaurants = async (req, res) => {
  try {
    const { search, cuisine, category, pureVeg, sort, rating } = req.query;

    let query = `
      SELECT r.*,
             (SELECT COUNT(*) FROM food_items WHERE restaurant_id = r.id AND is_available = TRUE) as item_count
      FROM restaurants r
      WHERE r.is_active = TRUE AND r.is_approved = TRUE
    `;
    const params = [];

    if (search) {
      query += ` AND (r.name LIKE ? OR r.address LIKE ? OR JSON_SEARCH(r.cuisines, 'one', ?) IS NOT NULL)`;
      const term = `%${search}%`;
      params.push(term, term, `%${search}%`);
    }

    if (cuisine) {
      query += ` AND JSON_SEARCH(r.cuisines, 'one', ?) IS NOT NULL`;
      params.push(`%${cuisine}%`);
    }

    if (pureVeg === 'true' || pureVeg === '1') {
      query += ` AND r.is_pure_veg = TRUE`;
    }

    if (rating) {
      query += ` AND r.rating >= ?`;
      params.push(parseFloat(rating));
    }

    if (category) {
      query += ` AND EXISTS (
        SELECT 1 FROM food_items fi
        JOIN categories c ON fi.category_id = c.id
        WHERE fi.restaurant_id = r.id AND (c.slug = ? OR c.name = ?)
      )`;
      params.push(category, category);
    }

    if (sort === 'rating') {
      query += ` ORDER BY r.rating DESC`;
    } else if (sort === 'delivery_time') {
      query += ` ORDER BY r.delivery_time_min ASC`;
    } else if (sort === 'cost_low') {
      query += ` ORDER BY r.cost_for_two ASC`;
    } else if (sort === 'cost_high') {
      query += ` ORDER BY r.cost_for_two DESC`;
    } else {
      query += ` ORDER BY r.rating DESC, r.total_ratings DESC`;
    }

    const [rows] = await pool.query(query, params);

    const formatted = rows.map(r => ({
      ...r,
      cuisines: typeof r.cuisines === 'string' ? JSON.parse(r.cuisines || '[]') : (r.cuisines || [])
    }));

    return res.json(formatted);
  } catch (error) {
    console.error('Get restaurants error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve restaurants.' });
  }
};

/**
 * Public: Get single restaurant details + menu grouped by category + reviews
 */
exports.getRestaurantById = async (req, res) => {
  try {
    const { id } = req.params;
    const isNumeric = /^\d+$/.test(id);

    const [restRows] = await pool.query(
      `SELECT * FROM restaurants WHERE ${isNumeric ? 'id = ?' : 'slug = ?'}`,
      [id]
    );

    if (restRows.length === 0) {
      return res.status(404).json({ success: false, error: 'Restaurant not found.' });
    }

    const restaurant = restRows[0];
    restaurant.cuisines = typeof restaurant.cuisines === 'string'
      ? JSON.parse(restaurant.cuisines || '[]')
      : (restaurant.cuisines || []);

    // Get food items
    const [foodItems] = await pool.query(`
      SELECT fi.*, c.name as category_name, c.slug as category_slug
      FROM food_items fi
      JOIN categories c ON fi.category_id = c.id
      WHERE fi.restaurant_id = ? AND fi.is_available = TRUE
      ORDER BY fi.is_bestseller DESC, fi.price ASC
    `, [restaurant.id]);

    const formattedFood = foodItems.map(item => ({
      ...item,
      customization_options: typeof item.customization_options === 'string'
        ? JSON.parse(item.customization_options || '[]')
        : (item.customization_options || [])
    }));

    // Group items by category
    const menuByCategory = {};
    formattedFood.forEach(item => {
      const cat = item.category_name || 'Recommended';
      if (!menuByCategory[cat]) menuByCategory[cat] = [];
      menuByCategory[cat].push(item);
    });

    // Reviews
    const [reviews] = await pool.query(`
      SELECT rev.*, u.name as user_name, u.avatar as user_avatar
      FROM reviews rev
      JOIN users u ON rev.user_id = u.id
      WHERE rev.restaurant_id = ?
      ORDER BY rev.created_at DESC
      LIMIT 10
    `, [restaurant.id]);

    return res.json({
      restaurant,
      foodItems: formattedFood,
      menuByCategory,
      reviews
    });
  } catch (error) {
    console.error('Get restaurant by id error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve restaurant details.' });
  }
};

/**
 * Restaurant Owner: Get My Restaurant Profile
 */
exports.getMyRestaurant = async (req, res) => {
  try {
    let query = 'SELECT * FROM restaurants WHERE owner_id = ? LIMIT 1';
    let params = [req.user.id];

    // If admin is testing restaurant portal, allow viewing the first restaurant
    if (req.user.role === 'admin') {
      query = 'SELECT * FROM restaurants LIMIT 1';
      params = [];
    }

    const [rows] = await pool.query(query, params);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'No restaurant associated with this owner account.' });
    }

    const rest = rows[0];
    rest.cuisines = typeof rest.cuisines === 'string' ? JSON.parse(rest.cuisines || '[]') : (rest.cuisines || []);
    return res.json(rest);
  } catch (error) {
    console.error('Get my restaurant error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve restaurant profile.' });
  }
};

/**
 * Restaurant Owner: Toggle Active (Online / Offline)
 */
exports.updateStatus = async (req, res) => {
  try {
    const { is_active } = req.body;
    let query = 'UPDATE restaurants SET is_active = ? WHERE owner_id = ?';
    let params = [is_active ? 1 : 0, req.user.id];

    if (req.user.role === 'admin') {
      query = 'UPDATE restaurants SET is_active = ? WHERE id = (SELECT id FROM (SELECT id FROM restaurants LIMIT 1) as t)';
      params = [is_active ? 1 : 0];
    }

    await pool.query(query, params);
    return res.json({
      success: true,
      message: `Kitchen is now ${is_active ? 'Online & Accepting Orders' : 'Offline'}.`
    });
  } catch (error) {
    console.error('Update status error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update kitchen status.' });
  }
};

/**
 * Restaurant Owner: Get Orders for this restaurant
 */
exports.getRestaurantOrders = async (req, res) => {
  try {
    const { status } = req.query;

    // Get restaurant id
    let restId;
    if (req.user.role === 'admin') {
      const [r] = await pool.query('SELECT id FROM restaurants LIMIT 1');
      if (r.length > 0) restId = r[0].id;
    } else {
      const [r] = await pool.query('SELECT id FROM restaurants WHERE owner_id = ?', [req.user.id]);
      if (r.length > 0) restId = r[0].id;
    }

    if (!restId) {
      return res.json([]);
    }

    let query = `
      SELECT o.*, u.name as customer_name, u.phone as customer_phone
      FROM orders o
      JOIN users u ON o.user_id = u.id
      WHERE o.restaurant_id = ?
        AND o.status != 'pending_payment'
    `;
    const params = [restId];

    if (status && status !== 'all') {
      query += ' AND o.status = ?';
      params.push(status);
    }

    query += ' ORDER BY o.created_at DESC';

    const [orders] = await pool.query(query, params);

    // Attach items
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
    console.error('Get restaurant orders error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve restaurant orders.' });
  }
};

/**
 * Restaurant Owner: Update Order Status (accept, preparing, ready_for_pickup, cancelled)
 */
exports.updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, cancelReason } = req.body;

    const [orders] = await pool.query('SELECT * FROM orders WHERE id = ?', [id]);
    if (orders.length === 0) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const order = orders[0];

    // Verify ownership
    if (req.user.role === 'restaurant') {
      const [rests] = await pool.query('SELECT id FROM restaurants WHERE owner_id = ? AND id = ?', [req.user.id, order.restaurant_id]);
      if (rests.length === 0) {
        return res.status(403).json({ success: false, error: 'Unauthorized to modify this order.' });
      }
    }

    if (status === 'cancelled') {
      await pool.query(
        'UPDATE orders SET status = "cancelled", cancel_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [cancelReason || 'Cancelled by restaurant', id]
      );
    } else {
      await pool.query(
        'UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [status, id]
      );
    }

    // If marked ready for pickup and no rider assigned, find available online delivery partner
    if (status === 'ready_for_pickup' && !order.delivery_partner_id) {
      const [dps] = await pool.query('SELECT id FROM delivery_partners WHERE is_online = TRUE AND is_available = TRUE LIMIT 1');
      if (dps.length > 0) {
        await pool.query('UPDATE orders SET delivery_partner_id = ?, status = "delivery_partner_assigned" WHERE id = ?', [dps[0].id, id]);
        await pool.query('UPDATE delivery_partners SET is_available = FALSE WHERE id = ?', [dps[0].id]);
      }
    }

    const [updated] = await pool.query('SELECT * FROM orders WHERE id = ?', [id]);
    const updatedOrder = updated[0];

    // Real-time broadcast
    if (req.io) {
      req.io.to(`order_${updatedOrder.order_number}`).emit('order:status_update', {
        orderId: updatedOrder.order_number,
        status: updatedOrder.status,
        delivery_partner_id: updatedOrder.delivery_partner_id
      });
      req.io.to('admin_room').emit('admin:order_updated', updatedOrder);
      if (status === 'ready_for_pickup') {
        req.io.emit('delivery:new_job_available', { orderId: updatedOrder.order_number });
      }
    }

    return res.json({
      success: true,
      message: `Order status updated to ${updatedOrder.status}.`,
      order: updatedOrder
    });
  } catch (error) {
    console.error('Update order status error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update order status.' });
  }
};

/**
 * Restaurant Owner: Get Menu
 */
exports.getRestaurantMenu = async (req, res) => {
  try {
    let restId;
    if (req.user.role === 'admin') {
      const [r] = await pool.query('SELECT id FROM restaurants LIMIT 1');
      if (r.length > 0) restId = r[0].id;
    } else {
      const [r] = await pool.query('SELECT id FROM restaurants WHERE owner_id = ?', [req.user.id]);
      if (r.length > 0) restId = r[0].id;
    }

    if (!restId) {
      return res.json({ items: [], categories: [] });
    }

    const [items] = await pool.query(`
      SELECT fi.*, c.name as category_name
      FROM food_items fi
      JOIN categories c ON fi.category_id = c.id
      WHERE fi.restaurant_id = ?
      ORDER BY fi.created_at DESC
    `, [restId]);

    const formatted = items.map(it => ({
      ...it,
      customization_options: typeof it.customization_options === 'string'
        ? JSON.parse(it.customization_options || '[]')
        : (it.customization_options || [])
    }));

    const [categories] = await pool.query('SELECT * FROM categories WHERE is_active = TRUE ORDER BY sort_order ASC');

    return res.json({ items: formatted, categories });
  } catch (error) {
    console.error('Get restaurant menu error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve menu.' });
  }
};

/**
 * Restaurant Owner: Sales Analytics
 */
exports.getAnalytics = async (req, res) => {
  try {
    let restId;
    if (req.user.role === 'admin') {
      const [r] = await pool.query('SELECT id FROM restaurants LIMIT 1');
      if (r.length > 0) restId = r[0].id;
    } else {
      const [r] = await pool.query('SELECT id FROM restaurants WHERE owner_id = ?', [req.user.id]);
      if (r.length > 0) restId = r[0].id;
    }

    if (!restId) {
      return res.json({ stats: {}, recentOrders: [] });
    }

    const [totalOrders] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE restaurant_id = ?', [restId]);
    const [rev] = await pool.query('SELECT COALESCE(SUM(grand_total), 0) as revenue FROM orders WHERE restaurant_id = ? AND payment_status = "paid"', [restId]);
    const [pending] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE restaurant_id = ? AND status IN ("placed", "accepted", "preparing")', [restId]);
    const [completed] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE restaurant_id = ? AND status = "delivered"', [restId]);
    const [cancelled] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE restaurant_id = ? AND status = "cancelled"', [restId]);

    const [recentOrders] = await pool.query(`
      SELECT o.*, u.name as customer_name
      FROM orders o
      JOIN users u ON o.user_id = u.id
      WHERE o.restaurant_id = ?
      ORDER BY o.created_at DESC
      LIMIT 5
    `, [restId]);

    return res.json({
      stats: {
        totalOrders: totalOrders[0].count,
        todayRevenue: Math.round(rev[0].revenue),
        pendingOrders: pending[0].count,
        completedOrders: completed[0].count,
        cancelledOrders: cancelled[0].count
      },
      recentOrders
    });
  } catch (error) {
    console.error('Get analytics error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve analytics.' });
  }
};
