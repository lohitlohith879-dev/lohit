const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { uploadImage } = require('../middleware/uploadMiddleware');
const { notifyUser } = require('../utils/notificationHelper');
const { JWT_SECRET } = require('../middleware/authMiddleware');
const { getActiveMembership } = require('./membershipController');

function tryDecodeUserId(req) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const decoded = jwt.verify(authHeader.split(' ')[1], JWT_SECRET);
    return decoded?.id || null;
  } catch (_) {
    return null;
  }
}

/**
 * Public: Get restaurants with multi-criteria discovery filters
 * (Search across restaurant/dish/cuisine, Pure Veg, Rating, Price Range, Delivery Time, Offers, Collection, Nearby)
 */
exports.getRestaurants = async (req, res) => {
  try {
    const {
      search,
      cuisine,
      category,
      pureVeg,
      rating,
      maxPrice,
      maxDeliveryTime,
      hasOffers,
      collection,
      city,
      lat,
      lng,
      sort
    } = req.query;

    const hasCoords = lat !== undefined && lng !== undefined && !Number.isNaN(parseFloat(lat)) && !Number.isNaN(parseFloat(lng));
    const userLat = hasCoords ? parseFloat(lat) : 12.9716;
    const userLng = hasCoords ? parseFloat(lng) : 77.5946;

    let query = `
      SELECT r.*,
             (SELECT COUNT(*) FROM food_items WHERE restaurant_id = r.id AND is_available = TRUE) as item_count,
             ROUND(6371 * ACOS(LEAST(1, GREATEST(-1,
               COS(RADIANS(?)) * COS(RADIANS(COALESCE(r.latitude, 12.9716))) *
               COS(RADIANS(COALESCE(r.longitude, 77.5946)) - RADIANS(?)) +
               SIN(RADIANS(?)) * SIN(RADIANS(COALESCE(r.latitude, 12.9716)))
             ))), 2) as distance_km
      FROM restaurants r
      WHERE r.is_active = TRUE AND r.is_approved = TRUE
    `;
    const params = [userLat, userLng, userLat];

    if (search) {
      const term = `%${search.trim()}%`;
      query += ` AND (
        r.name LIKE ?
        OR r.address LIKE ?
        OR JSON_SEARCH(r.cuisines, 'one', ?) IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM food_items fi
          WHERE fi.restaurant_id = r.id AND fi.is_available = TRUE
            AND (fi.name LIKE ? OR fi.description LIKE ?)
        )
      )`;
      params.push(term, term, term, term, term);
    }

    if (cuisine) {
      query += ` AND JSON_SEARCH(r.cuisines, 'one', ?) IS NOT NULL`;
      params.push(`%${cuisine.trim()}%`);
    }

    if (pureVeg === 'true' || pureVeg === '1') {
      query += ` AND r.is_pure_veg = TRUE`;
    }

    if (rating) {
      query += ` AND r.rating >= ?`;
      params.push(parseFloat(rating));
    }

    if (maxPrice) {
      query += ` AND r.cost_for_two <= ?`;
      params.push(parseFloat(maxPrice));
    }

    if (maxDeliveryTime) {
      query += ` AND r.delivery_time_max <= ?`;
      params.push(parseInt(maxDeliveryTime, 10));
    }

    if (hasOffers === 'true' || hasOffers === '1') {
      query += ` AND (r.discount_percent > 0 OR (r.offer_text IS NOT NULL AND r.offer_text != ''))`;
    }

    if (collection) {
      query += ` AND r.collection_tag = ?`;
      params.push(collection.trim());
    }

    if (city) {
      query += ` AND (r.city LIKE ? OR r.address LIKE ?)`;
      const cityTerm = `%${city.trim()}%`;
      params.push(cityTerm, cityTerm);
    }

    if (category) {
      query += ` AND EXISTS (
        SELECT 1 FROM food_items fi
        JOIN categories c ON fi.category_id = c.id
        WHERE fi.restaurant_id = r.id AND (c.slug = ? OR c.name = ?)
      )`;
      params.push(category, category);
    }

    if (sort === 'popularity') {
      query += ` ORDER BY r.total_ratings DESC, r.rating DESC`;
    } else if (sort === 'rating') {
      query += ` ORDER BY r.rating DESC, r.total_ratings DESC`;
    } else if (sort === 'delivery_time') {
      query += ` ORDER BY r.delivery_time_min ASC`;
    } else if (sort === 'cost_low') {
      query += ` ORDER BY r.cost_for_two ASC`;
    } else if (sort === 'cost_high') {
      query += ` ORDER BY r.cost_for_two DESC`;
    } else if (sort === 'nearby') {
      query += ` ORDER BY distance_km ASC, r.rating DESC`;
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
 * Public: Unified Homepage Discovery Payload
 */
exports.getDiscovery = async (req, res) => {
  try {
    const userId = tryDecodeUserId(req);
    const { lat, lng, city } = req.query;
    const hasCoords = lat !== undefined && lng !== undefined && !Number.isNaN(parseFloat(lat)) && !Number.isNaN(parseFloat(lng));
    const userLat = hasCoords ? parseFloat(lat) : 12.9716;
    const userLng = hasCoords ? parseFloat(lng) : 77.5946;

    const [categories] = await pool.query('SELECT * FROM categories WHERE is_active = TRUE ORDER BY sort_order ASC');

    const [allRests] = await pool.query(`
      SELECT r.*,
             (SELECT COUNT(*) FROM food_items WHERE restaurant_id = r.id AND is_available = TRUE) as item_count,
             ROUND(6371 * ACOS(LEAST(1, GREATEST(-1,
               COS(RADIANS(?)) * COS(RADIANS(COALESCE(r.latitude, 12.9716))) *
               COS(RADIANS(COALESCE(r.longitude, 77.5946)) - RADIANS(?)) +
               SIN(RADIANS(?)) * SIN(RADIANS(COALESCE(r.latitude, 12.9716)))
             ))), 2) as distance_km
      FROM restaurants r
      WHERE r.is_active = TRUE AND r.is_approved = TRUE
      ORDER BY r.total_ratings DESC, r.rating DESC
    `, [userLat, userLng, userLat]);

    const parsedRests = allRests.map(r => ({
      ...r,
      cuisines: typeof r.cuisines === 'string' ? JSON.parse(r.cuisines || '[]') : (r.cuisines || [])
    }));

    // Collections grouped dynamically from restaurants
    const collectionMap = new Map();
    parsedRests.forEach(r => {
      if (r.collection_tag) {
        if (!collectionMap.has(r.collection_tag)) {
          collectionMap.set(r.collection_tag, {
            tag: r.collection_tag,
            count: 0,
            cover_url: r.banner_url
          });
        }
        collectionMap.get(r.collection_tag).count += 1;
      }
    });
    const collections = Array.from(collectionMap.values());

    const trendingRestaurants = [...parsedRests].sort((a, b) => (b.total_ratings || 0) - (a.total_ratings || 0)).slice(0, 6);
    const recommendedRestaurants = [...parsedRests].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 6);
    const bestOffers = parsedRests.filter(r => (r.discount_percent || 0) > 0 || r.offer_text).sort((a, b) => (b.discount_percent || 0) - (a.discount_percent || 0));
    const nearbyRestaurants = city
      ? parsedRests.filter(r => (r.address || '').toLowerCase().includes(city.toLowerCase()) || (r.city || '').toLowerCase().includes(city.toLowerCase()))
      : [...parsedRests].sort((a, b) => (a.distance_km || 0) - (b.distance_km || 0));

    const [popularDishesRaw] = await pool.query(`
      SELECT fi.*, r.name as restaurant_name, r.rating as restaurant_rating,
             r.delivery_time_min, r.delivery_time_max, r.slug as restaurant_slug,
             c.name as category_name
      FROM food_items fi
      JOIN restaurants r ON fi.restaurant_id = r.id
      JOIN categories c ON fi.category_id = c.id
      WHERE fi.is_available = TRUE AND r.is_active = TRUE AND r.is_approved = TRUE
      ORDER BY fi.total_orders DESC, fi.is_bestseller DESC, fi.rating DESC
      LIMIT 12
    `);

    const popularDishes = popularDishesRaw.map(item => ({
      ...item,
      customization_options: typeof item.customization_options === 'string'
        ? JSON.parse(item.customization_options || '[]')
        : (item.customization_options || [])
    }));

    let banners = [];
    try {
      const [bRows] = await pool.query('SELECT * FROM banners WHERE is_active = TRUE ORDER BY sort_order ASC, id DESC');
      banners = bRows;
    } catch (_) {}

    let recentlyOrderedDishes = [];
    let recentlyViewed = [];
    let favoriteFoodIds = [];
    let favoriteRestaurantIds = [];
    let activeMembership = null;

    if (userId) {
      const [recentDishes] = await pool.query(`
        SELECT DISTINCT fi.*, r.name as restaurant_name, r.rating as restaurant_rating,
               r.delivery_time_min, r.delivery_time_max, c.name as category_name,
               MAX(o.created_at) as last_ordered_at
        FROM order_items oi
        JOIN orders o ON oi.order_id = o.id
        JOIN food_items fi ON oi.food_item_id = fi.id
        JOIN restaurants r ON fi.restaurant_id = r.id
        JOIN categories c ON fi.category_id = c.id
        WHERE o.user_id = ? AND fi.is_available = TRUE AND o.status != 'cancelled'
        GROUP BY fi.id, r.name, r.rating, r.delivery_time_min, r.delivery_time_max, c.name
        ORDER BY last_ordered_at DESC
        LIMIT 6
      `, [userId]);

      recentlyOrderedDishes = recentDishes.map(item => ({
        ...item,
        customization_options: typeof item.customization_options === 'string'
          ? JSON.parse(item.customization_options || '[]')
          : (item.customization_options || [])
      }));

      const [rvRows] = await pool.query(`
        SELECT r.*, rv.viewed_at
        FROM recently_viewed_restaurants rv
        JOIN restaurants r ON rv.restaurant_id = r.id
        WHERE rv.user_id = ? AND r.is_active = TRUE AND r.is_approved = TRUE
        ORDER BY rv.viewed_at DESC
        LIMIT 6
      `, [userId]);

      recentlyViewed = rvRows.map(r => ({
        ...r,
        cuisines: typeof r.cuisines === 'string' ? JSON.parse(r.cuisines || '[]') : (r.cuisines || [])
      }));

      const [ffRows] = await pool.query('SELECT food_item_id FROM favorite_foods WHERE user_id = ?', [userId]);
      favoriteFoodIds = ffRows.map(f => f.food_item_id);

      const [frRows] = await pool.query('SELECT restaurant_id FROM favorites WHERE user_id = ?', [userId]);
      favoriteRestaurantIds = frRows.map(f => f.restaurant_id);

      activeMembership = await getActiveMembership(pool, userId);
    }

    return res.json({
      categories,
      collections,
      trendingRestaurants,
      recommendedRestaurants,
      bestOffers,
      nearbyRestaurants: nearbyRestaurants.length > 0 ? nearbyRestaurants : parsedRests,
      popularDishes,
      banners,
      recentlyOrderedDishes,
      recentlyViewed,
      favoriteFoodIds,
      favoriteRestaurantIds,
      activeMembership
    });
  } catch (error) {
    console.error('Get discovery error:', error);
    return res.status(500).json({ success: false, error: 'Failed to load discovery feed.' });
  }
};

/**
 * Authenticated: Record restaurant view for Recently Viewed list
 */
exports.recordView = async (req, res) => {
  try {
    const { id } = req.params;
    const isNumeric = /^\d+$/.test(id);
    const [rests] = await pool.query(`SELECT id FROM restaurants WHERE ${isNumeric ? 'id = ?' : 'slug = ?'}`, [id]);
    if (rests.length === 0) {
      return res.status(404).json({ success: false, error: 'Restaurant not found.' });
    }
    await pool.query(
      `INSERT INTO recently_viewed_restaurants (user_id, restaurant_id, viewed_at)
       VALUES (?, ?, CURRENT_TIMESTAMP)
       ON DUPLICATE KEY UPDATE viewed_at = CURRENT_TIMESTAMP`,
      [req.user.id, rests[0].id]
    );
    return res.json({ success: true });
  } catch (error) {
    console.error('Record restaurant view error:', error);
    return res.status(500).json({ success: false, error: 'Failed to record view.' });
  }
};

exports.getRecentlyViewed = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.*, rv.viewed_at
      FROM recently_viewed_restaurants rv
      JOIN restaurants r ON rv.restaurant_id = r.id
      WHERE rv.user_id = ? AND r.is_active = TRUE AND r.is_approved = TRUE
      ORDER BY rv.viewed_at DESC
      LIMIT 8
    `, [req.user.id]);
    return res.json(rows.map(r => ({
      ...r,
      cuisines: typeof r.cuisines === 'string' ? JSON.parse(r.cuisines || '[]') : (r.cuisines || [])
    })));
  } catch (error) {
    console.error('Get recently viewed error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve recently viewed restaurants.' });
  }
};

/**
 * Public: Get single restaurant details + menu grouped by category + approved reviews
 */
exports.getRestaurantById = async (req, res) => {
  try {
    const { id } = req.params;
    const isNumeric = /^\d+$/.test(id);
    const userId = tryDecodeUserId(req);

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

    const recommendedItems = formattedFood
      .filter(it => it.is_bestseller || it.is_recommended)
      .slice(0, 6);

    // Group items by category
    const menuByCategory = {};
    formattedFood.forEach(item => {
      const cat = item.category_name || 'Recommended';
      if (!menuByCategory[cat]) menuByCategory[cat] = [];
      menuByCategory[cat].push(item);
    });

    // Approved Verified Reviews
    const [reviews] = await pool.query(`
      SELECT rev.*, u.name as user_name, u.avatar as user_avatar
      FROM reviews rev
      JOIN users u ON rev.user_id = u.id
      WHERE rev.restaurant_id = ? AND COALESCE(rev.is_approved, TRUE) = TRUE
      ORDER BY rev.created_at DESC
      LIMIT 20
    `, [restaurant.id]);

    const formattedReviews = reviews.map(rev => ({
      ...rev,
      photos: typeof rev.photos === 'string' ? JSON.parse(rev.photos || '[]') : (rev.photos || [])
    }));

    let isFavorite = false;
    if (userId) {
      const [fav] = await pool.query(
        'SELECT 1 FROM favorites WHERE user_id = ? AND restaurant_id = ?',
        [userId, restaurant.id]
      );
      isFavorite = fav.length > 0;
    }

    return res.json({
      restaurant,
      foodItems: formattedFood,
      recommendedItems,
      menuByCategory,
      reviews: formattedReviews,
      isFavorite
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

    const notifMap = {
      accepted: {
        title: 'Restaurant Accepted Your Order! 👨‍🍳',
        message: `Your order #${updatedOrder.order_number} has been accepted and is queued in the kitchen.`
      },
      preparing: {
        title: 'Chef is Preparing Your Food! 🍳',
        message: `Your order #${updatedOrder.order_number} is now being freshly prepared.`
      },
      ready_for_pickup: {
        title: 'Order Packed & Ready! 📦',
        message: `Your order #${updatedOrder.order_number} is ready and awaiting rider pickup.`
      },
      cancelled: {
        title: 'Order Cancelled by Restaurant',
        message: `Order #${updatedOrder.order_number} was cancelled.${cancelReason ? ` Reason: ${cancelReason}` : ''}`
      }
    };

    if (notifMap[status]) {
      await notifyUser(req, {
        userId: updatedOrder.user_id,
        title: notifMap[status].title,
        message: notifMap[status].message,
        type: 'order',
        link: `/track/${updatedOrder.order_number}`
      });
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
 * Restaurant Owner: Sales Analytics (Daily/Monthly Revenue + Best-Selling Dishes + Status Stats)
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
      return res.json({
        stats: {},
        recentOrders: [],
        dailyRevenue: [],
        monthlyRevenue: [],
        bestSellingDishes: [],
        orderStats: []
      });
    }

    const [totalOrders] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE restaurant_id = ?', [restId]);
    const [rev] = await pool.query('SELECT COALESCE(SUM(grand_total), 0) as revenue FROM orders WHERE restaurant_id = ? AND payment_status = "paid"', [restId]);
    const [todayRev] = await pool.query('SELECT COALESCE(SUM(grand_total), 0) as revenue FROM orders WHERE restaurant_id = ? AND payment_status = "paid" AND DATE(created_at) = CURDATE()', [restId]);
    const [monthRev] = await pool.query('SELECT COALESCE(SUM(grand_total), 0) as revenue FROM orders WHERE restaurant_id = ? AND payment_status = "paid" AND YEAR(created_at) = YEAR(CURDATE()) AND MONTH(created_at) = MONTH(CURDATE())', [restId]);
    const [pending] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE restaurant_id = ? AND status IN ("placed", "accepted", "preparing")', [restId]);
    const [completed] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE restaurant_id = ? AND status = "delivered"', [restId]);
    const [cancelled] = await pool.query('SELECT COUNT(*) as count FROM orders WHERE restaurant_id = ? AND status = "cancelled"', [restId]);

    const [dailyRevenue] = await pool.query(`
      SELECT DATE_FORMAT(created_at, '%Y-%m-%d') as date,
             DATE_FORMAT(created_at, '%a') as day,
             COUNT(*) as order_count,
             COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN grand_total ELSE 0 END), 0) as revenue
      FROM orders
      WHERE restaurant_id = ? AND created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
      GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d'), DATE_FORMAT(created_at, '%a')
      ORDER BY date ASC
    `, [restId]);

    const [monthlyRevenue] = await pool.query(`
      SELECT DATE_FORMAT(created_at, '%Y-%m') as month,
             COUNT(*) as order_count,
             COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN grand_total ELSE 0 END), 0) as revenue
      FROM orders
      WHERE restaurant_id = ? AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
      GROUP BY DATE_FORMAT(created_at, '%Y-%m')
      ORDER BY month ASC
    `, [restId]);

    const [bestSellingDishes] = await pool.query(`
      SELECT oi.food_item_id, oi.name,
             SUM(oi.quantity) as total_quantity,
             SUM(oi.item_total) as total_sales,
             COUNT(DISTINCT oi.order_id) as order_count
      FROM order_items oi
      JOIN orders o ON oi.order_id = o.id
      WHERE o.restaurant_id = ? AND o.status != 'cancelled'
      GROUP BY oi.food_item_id, oi.name
      ORDER BY total_quantity DESC
      LIMIT 8
    `, [restId]);

    const [orderStats] = await pool.query(`
      SELECT status, COUNT(*) as count
      FROM orders
      WHERE restaurant_id = ?
      GROUP BY status
    `, [restId]);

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
        totalRevenue: Math.round(rev[0].revenue),
        todayRevenue: Math.round(todayRev[0].revenue || rev[0].revenue),
        monthlyRevenue: Math.round(monthRev[0].revenue),
        pendingOrders: pending[0].count,
        completedOrders: completed[0].count,
        cancelledOrders: cancelled[0].count
      },
      dailyRevenue,
      monthlyRevenue,
      bestSellingDishes,
      orderStats,
      recentOrders
    });
  } catch (error) {
    console.error('Get analytics error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve analytics.' });
  }
};

/**
 * Restaurant Owner: Get Customer Reviews for Own Kitchen
 */
exports.getRestaurantReviews = async (req, res) => {
  try {
    let restId;
    if (req.user.role === 'admin') {
      const [r] = await pool.query('SELECT id FROM restaurants LIMIT 1');
      if (r.length > 0) restId = r[0].id;
    } else {
      const [r] = await pool.query('SELECT id FROM restaurants WHERE owner_id = ?', [req.user.id]);
      if (r.length > 0) restId = r[0].id;
    }

    if (!restId) return res.json([]);

    const [reviews] = await pool.query(`
      SELECT rev.*, u.name as customer_name, u.avatar as customer_avatar, o.order_number
      FROM reviews rev
      JOIN users u ON rev.user_id = u.id
      JOIN orders o ON rev.order_id = o.id
      WHERE rev.restaurant_id = ?
      ORDER BY rev.created_at DESC
    `, [restId]);

    return res.json(reviews.map(rev => ({
      ...rev,
      photos: typeof rev.photos === 'string' ? JSON.parse(rev.photos || '[]') : (rev.photos || [])
    })));
  } catch (error) {
    console.error('Get restaurant reviews error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve restaurant reviews.' });
  }
};

/**
 * Restaurant Owner: Reply to a Customer Review
 */
exports.replyToReview = async (req, res) => {
  try {
    const { id } = req.params;
    const { reply } = req.body;
    if (!reply || !reply.trim()) {
      return res.status(400).json({ success: false, error: 'Reply message is required.' });
    }

    const [rows] = await pool.query('SELECT * FROM reviews WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Review not found.' });
    }
    const review = rows[0];

    if (req.user.role === 'restaurant') {
      const [rest] = await pool.query(
        'SELECT id, name FROM restaurants WHERE id = ? AND owner_id = ?',
        [review.restaurant_id, req.user.id]
      );
      if (rest.length === 0) {
        return res.status(403).json({ success: false, error: 'Unauthorized to reply to this review.' });
      }
    }

    await pool.query(
      'UPDATE reviews SET restaurant_reply = ?, restaurant_replied_at = CURRENT_TIMESTAMP WHERE id = ?',
      [reply.trim(), id]
    );

    await notifyUser(req, {
      userId: review.user_id,
      title: 'Restaurant Replied to Your Review 💬',
      message: `The kitchen responded to your review: "${reply.trim().slice(0, 90)}"`,
      type: 'order',
      link: '/profile'
    });

    return res.json({ success: true, message: 'Reply published successfully.' });
  } catch (error) {
    console.error('Reply to review error:', error);
    return res.status(500).json({ success: false, error: 'Failed to submit review reply.' });
  }
};
