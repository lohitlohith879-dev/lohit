const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');

// List categories
router.get('/categories', async (req, res) => {
  try {
    const categories = await db.getAll(
      'SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC'
    );
    res.json(categories);
  } catch (err) {
    console.error('Fetch categories error:', err);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

// List restaurants with filters
router.get('/restaurants', async (req, res) => {
  try {
    const { search, cuisine, category, pureVeg, sort, rating } = req.query;

    let query = `
      SELECT r.*,
        (SELECT COUNT(*)::int FROM food_items WHERE restaurant_id = r.id) AS item_count
      FROM restaurants r
      WHERE r.is_active = 1 AND r.is_approved = 1
    `;
    const params = [];
    let idx = 1;

    if (search) {
      query += ` AND (r.name ILIKE $${idx} OR r.cuisines ILIKE $${idx + 1} OR r.address ILIKE $${idx + 2})`;
      const term = `%${search}%`;
      params.push(term, term, term);
      idx += 3;
    }

    if (cuisine) {
      query += ` AND r.cuisines ILIKE $${idx}`;
      params.push(`%${cuisine}%`);
      idx += 1;
    }

    if (pureVeg === 'true' || pureVeg === '1') {
      query += ` AND r.is_pure_veg = 1`;
    }

    if (rating) {
      query += ` AND r.rating >= $${idx}`;
      params.push(parseFloat(rating));
      idx += 1;
    }

    if (category) {
      query += ` AND EXISTS (
        SELECT 1 FROM food_items fi
        JOIN categories c ON fi.category_id = c.id
        WHERE fi.restaurant_id = r.id AND (c.slug = $${idx} OR c.name = $${idx + 1})
      )`;
      params.push(category, category);
      idx += 2;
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

    const rows = await db.getAll(query, params);
    const restaurants = rows.map(r => ({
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
router.get('/restaurants/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const restaurant = await db.getOne(
      'SELECT * FROM restaurants WHERE id = $1 OR slug = $2',
      [id, id]
    );
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    restaurant.cuisines = JSON.parse(restaurant.cuisines || '[]');

    const foodRows = await db.getAll(
      `SELECT fi.*, c.name AS category_name, c.slug AS category_slug
       FROM food_items fi
       JOIN categories c ON fi.category_id = c.id
       WHERE fi.restaurant_id = $1 AND fi.is_available = 1
       ORDER BY fi.is_bestseller DESC, fi.price ASC`,
      [restaurant.id]
    );
    const foodItems = foodRows.map(item => ({
      ...item,
      customization_options: JSON.parse(item.customization_options || '[]')
    }));

    const menuByCategory = {};
    foodItems.forEach(item => {
      const cat = item.category_name || 'Recommended';
      if (!menuByCategory[cat]) {
        menuByCategory[cat] = [];
      }
      menuByCategory[cat].push(item);
    });

    const reviews = await db.getAll(
      `SELECT r.*, u.name AS user_name, u.avatar AS user_avatar
       FROM reviews r
       JOIN users u ON r.user_id = u.id
       WHERE r.restaurant_id = $1
       ORDER BY r.created_at DESC
       LIMIT 10`,
      [restaurant.id]
    );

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
router.get('/food/recommended', async (req, res) => {
  try {
    const rows = await db.getAll(
      `SELECT fi.*, r.name AS restaurant_name, r.rating AS restaurant_rating,
              r.delivery_time_min, r.delivery_time_max, r.slug AS restaurant_slug,
              c.name AS category_name
       FROM food_items fi
       JOIN restaurants r ON fi.restaurant_id = r.id
       JOIN categories c ON fi.category_id = c.id
       WHERE fi.is_available = 1 AND r.is_active = 1
       ORDER BY fi.is_bestseller DESC, r.rating DESC
       LIMIT 12`
    );
    const items = rows.map(item => ({
      ...item,
      customization_options: JSON.parse(item.customization_options || '[]')
    }));
    res.json(items);
  } catch (err) {
    console.error('Fetch recommended error:', err);
    res.status(500).json({ error: 'Failed to fetch recommended dishes' });
  }
});

// Toggle favorite restaurant
router.post('/favorites/toggle', authenticateToken, async (req, res) => {
  try {
    const { restaurantId } = req.body;
    const exists = await db.getOne(
      'SELECT 1 FROM favorites WHERE user_id = $1 AND restaurant_id = $2',
      [req.user.id, restaurantId]
    );
    if (exists) {
      await db.run(
        'DELETE FROM favorites WHERE user_id = $1 AND restaurant_id = $2',
        [req.user.id, restaurantId]
      );
      res.json({ isFavorite: false });
    } else {
      await db.run(
        'INSERT INTO favorites (user_id, restaurant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [req.user.id, restaurantId]
      );
      res.json({ isFavorite: true });
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to toggle favorite' });
  }
});

// Get user favorites
router.get('/favorites', authenticateToken, async (req, res) => {
  try {
    const rows = await db.getAll(
      `SELECT r.* FROM restaurants r
       JOIN favorites f ON r.id = f.restaurant_id
       WHERE f.user_id = $1`,
      [req.user.id]
    );
    const favs = rows.map(r => ({
      ...r,
      cuisines: JSON.parse(r.cuisines || '[]')
    }));
    res.json(favs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch favorites' });
  }
});

module.exports = router;
