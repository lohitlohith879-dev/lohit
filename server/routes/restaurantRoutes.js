const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');

// List categories
router.get('/categories', (req, res) => {
  const categories = db.prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC').all();
  res.json(categories);
});

// List restaurants with filters
router.get('/restaurants', (req, res) => {
  try {
    const { search, cuisine, category, pureVeg, sort, rating } = req.query;

    let query = `
      SELECT r.*,
        (SELECT COUNT(*) FROM food_items WHERE restaurant_id = r.id) as item_count
      FROM restaurants r
      WHERE r.is_active = 1 AND r.is_approved = 1
    `;
    const params = [];

    if (search) {
      query += ` AND (r.name LIKE ? OR r.cuisines LIKE ? OR r.address LIKE ?)`;
      const term = `%${search}%`;
      params.push(term, term, term);
    }

    if (cuisine) {
      query += ` AND r.cuisines LIKE ?`;
      params.push(`%${cuisine}%`);
    }

    if (pureVeg === 'true' || pureVeg === '1') {
      query += ` AND r.is_pure_veg = 1`;
    }

    if (rating) {
      query += ` AND r.rating >= ?`;
      params.push(parseFloat(rating));
    }

    if (category) {
      // Restaurants that have items belonging to this category slug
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

    const restaurants = db.prepare(query).all(...params).map(r => ({
      ...r,
      cuisines: JSON.parse(r.cuisines || '[]')
    }));

    res.json(restaurants);
  } catch (err) {
    console.error('Fetch restaurants error:', err);
    res.status(500).json({ error: 'Failed to fetch restaurants' });
  }
});

// Single restaurant with menu items grouped by categories & reviews
router.get('/restaurants/:id', (req, res) => {
  try {
    const { id } = req.params;
    const restaurant = db.prepare('SELECT * FROM restaurants WHERE id = ? OR slug = ?').get(id, id);
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    restaurant.cuisines = JSON.parse(restaurant.cuisines || '[]');

    // Get food items
    const foodItems = db.prepare(`
      SELECT fi.*, c.name as category_name, c.slug as category_slug
      FROM food_items fi
      JOIN categories c ON fi.category_id = c.id
      WHERE fi.restaurant_id = ? AND fi.is_available = 1
      ORDER BY fi.is_bestseller DESC, fi.price ASC
    `).all(restaurant.id).map(item => ({
      ...item,
      customization_options: JSON.parse(item.customization_options || '[]')
    }));

    // Group items by category
    const menuByCategory = {};
    foodItems.forEach(item => {
      const cat = item.category_name || 'Recommended';
      if (!menuByCategory[cat]) {
        menuByCategory[cat] = [];
      }
      menuByCategory[cat].push(item);
    });

    // Get reviews
    const reviews = db.prepare(`
      SELECT r.*, u.name as user_name, u.avatar as user_avatar
      FROM reviews r
      JOIN users u ON r.user_id = u.id
      WHERE r.restaurant_id = ?
      ORDER BY r.created_at DESC
      LIMIT 10
    `).all(restaurant.id);

    res.json({
      restaurant,
      foodItems,
      menuByCategory,
      reviews
    });
  } catch (err) {
    console.error('Fetch restaurant details error:', err);
    res.status(500).json({ error: 'Failed to fetch restaurant details' });
  }
});

// Recommended and trending dishes
router.get('/food/recommended', (req, res) => {
  try {
    const items = db.prepare(`
      SELECT fi.*, r.name as restaurant_name, r.rating as restaurant_rating,
             r.delivery_time_min, r.delivery_time_max, r.slug as restaurant_slug,
             c.name as category_name
      FROM food_items fi
      JOIN restaurants r ON fi.restaurant_id = r.id
      JOIN categories c ON fi.category_id = c.id
      WHERE fi.is_available = 1 AND r.is_active = 1
      ORDER BY fi.is_bestseller DESC, r.rating DESC
      LIMIT 12
    `).all().map(item => ({
      ...item,
      customization_options: JSON.parse(item.customization_options || '[]')
    }));
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch recommended dishes' });
  }
});

// Toggle favorite restaurant
router.post('/favorites/toggle', authenticateToken, (req, res) => {
  const { restaurantId } = req.body;
  const exists = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND restaurant_id = ?').get(req.user.id, restaurantId);
  if (exists) {
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND restaurant_id = ?').run(req.user.id, restaurantId);
    res.json({ isFavorite: false });
  } else {
    db.prepare('INSERT INTO favorites (user_id, restaurant_id) VALUES (?, ?)').run(req.user.id, restaurantId);
    res.json({ isFavorite: true });
  }
});

// Get user favorites
router.get('/favorites', authenticateToken, (req, res) => {
  const favs = db.prepare(`
    SELECT r.* FROM restaurants r
    JOIN favorites f ON r.id = f.restaurant_id
    WHERE f.user_id = ?
  `).all(req.user.id).map(r => ({
    ...r,
    cuisines: JSON.parse(r.cuisines || '[]')
  }));
  res.json(favs);
});

module.exports = router;
