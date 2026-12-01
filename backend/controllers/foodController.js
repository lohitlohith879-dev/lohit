const { pool } = require('../config/db');
const { uploadImage } = require('../middleware/uploadMiddleware');

function safeJsonParse(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch (_) {
    return fallback;
  }
}

/**
 * Get all food items with multi-criteria filtering
 */
exports.getAllFood = async (req, res) => {
  try {
    const {
      search,
      category,
      categoryId,
      restaurantId,
      isVeg,
      minPrice,
      maxPrice,
      maxTime,
      hasOffer,
      isAvailable,
      includeUnavailable,
      isBestseller,
      sort
    } = req.query;

    let query = `
      SELECT fi.*,
             r.name as restaurant_name, r.slug as restaurant_slug, r.rating as restaurant_rating,
             r.delivery_time_min, r.delivery_time_max,
             c.name as category_name, c.slug as category_slug
      FROM food_items fi
      JOIN restaurants r ON fi.restaurant_id = r.id
      JOIN categories c ON fi.category_id = c.id
      WHERE 1=1
    `;
    const params = [];

    // Filter available unless explicitly requested or includeUnavailable=true
    if (isAvailable !== undefined) {
      query += ' AND fi.is_available = ?';
      params.push(isAvailable === 'true' || isAvailable === '1' ? 1 : 0);
    } else if (includeUnavailable === 'true' || includeUnavailable === '1') {
      query += ' AND r.is_active = TRUE AND r.is_approved = TRUE';
    } else {
      query += ' AND fi.is_available = TRUE AND r.is_active = TRUE AND r.is_approved = TRUE';
    }

    if (search) {
      query += ' AND (fi.name LIKE ? OR fi.description LIKE ? OR r.name LIKE ? OR c.name LIKE ?)';
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term);
    }

    if (category) {
      query += ' AND (c.slug = ? OR c.name = ?)';
      params.push(category, category);
    }

    if (categoryId) {
      query += ' AND fi.category_id = ?';
      params.push(parseInt(categoryId, 10));
    }

    if (restaurantId) {
      query += ' AND fi.restaurant_id = ?';
      params.push(parseInt(restaurantId, 10));
    }

    if (isVeg !== undefined) {
      query += ' AND fi.is_veg = ?';
      params.push(isVeg === 'true' || isVeg === '1' ? 1 : 0);
    }

    if (minPrice) {
      query += ' AND fi.price >= ?';
      params.push(parseFloat(minPrice));
    }

    if (maxPrice) {
      query += ' AND fi.price <= ?';
      params.push(parseFloat(maxPrice));
    }

    if (maxTime) {
      query += ' AND COALESCE(fi.preparation_time, 15) <= ?';
      params.push(parseInt(maxTime, 10));
    }

    if (hasOffer === 'true' || hasOffer === '1') {
      query += ' AND (COALESCE(fi.discount_percent, 0) > 0 OR (fi.original_price IS NOT NULL AND fi.original_price > fi.price))';
    }

    if (isBestseller === 'true' || isBestseller === '1') {
      query += ' AND fi.is_bestseller = TRUE';
    }

    // Sorting
    if (sort === 'popularity') {
      query += ' ORDER BY fi.total_orders DESC, fi.is_bestseller DESC, fi.rating DESC';
    } else if (sort === 'price_asc') {
      query += ' ORDER BY fi.price ASC';
    } else if (sort === 'price_desc') {
      query += ' ORDER BY fi.price DESC';
    } else if (sort === 'rating') {
      query += ' ORDER BY fi.rating DESC, r.rating DESC';
    } else {
      query += ' ORDER BY fi.is_bestseller DESC, fi.id DESC';
    }

    const [rows] = await pool.query(query, params);

    const formatted = rows.map(item => ({
      ...item,
      customization_options: safeJsonParse(item.customization_options, [])
    }));

    return res.json(formatted);
  } catch (error) {
    console.error('Get all food error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve food items.' });
  }
};

/**
 * Get single food item by ID
 */
exports.getFoodById = async (req, res) => {
  try {
    const { id } = req.params;
    const [rows] = await pool.query(`
      SELECT fi.*,
             r.name as restaurant_name, r.slug as restaurant_slug, r.rating as restaurant_rating,
             r.address as restaurant_address,
             c.name as category_name
      FROM food_items fi
      JOIN restaurants r ON fi.restaurant_id = r.id
      JOIN categories c ON fi.category_id = c.id
      WHERE fi.id = ?
    `, [id]);

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Food item not found.' });
    }

    const item = rows[0];
    item.customization_options = safeJsonParse(item.customization_options, []);

    return res.json(item);
  } catch (error) {
    console.error('Get food by id error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve food details.' });
  }
};

/**
 * Get Recommended & Trending Dishes
 */
exports.getRecommended = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT fi.*, r.name as restaurant_name, r.rating as restaurant_rating,
             r.delivery_time_min, r.delivery_time_max, r.slug as restaurant_slug,
             c.name as category_name
      FROM food_items fi
      JOIN restaurants r ON fi.restaurant_id = r.id
      JOIN categories c ON fi.category_id = c.id
      WHERE fi.is_available = TRUE AND r.is_active = TRUE AND r.is_approved = TRUE
      ORDER BY fi.is_bestseller DESC, r.rating DESC
      LIMIT 12
    `);

    const formatted = rows.map(item => ({
      ...item,
      customization_options: safeJsonParse(item.customization_options, [])
    }));

    return res.json(formatted);
  } catch (error) {
    console.error('Get recommended dishes error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve recommendations.' });
  }
};

/**
 * Add Food Item (Restaurant Owner or Admin)
 */
exports.addFood = async (req, res) => {
  try {
    let {
      restaurant_id,
      category_id,
      name,
      description,
      price,
      original_price,
      discount_percent,
      image_url,
      is_veg = true,
      is_bestseller = false,
      preparation_time = 15,
      calories = 350,
      customization_options = []
    } = req.body;

    // If restaurant owner, enforce adding only to own restaurant
    if (req.user.role === 'restaurant') {
      const [userRests] = await pool.query('SELECT id FROM restaurants WHERE owner_id = ?', [req.user.id]);
      if (userRests.length === 0) {
        return res.status(403).json({ success: false, error: 'You do not own an active restaurant.' });
      }
      restaurant_id = userRests[0].id;
    }

    if (!name || !restaurant_id || !category_id || price === undefined) {
      return res.status(400).json({ success: false, error: 'Name, restaurant, category, and price are required.' });
    }

    // If file was uploaded via multipart/form-data
    if (req.file) {
      const uploaded = await uploadImage(req.file, 'snakky_dishes');
      if (uploaded) image_url = uploaded.url;
    }

    const customJson = typeof customization_options === 'string'
      ? customization_options
      : JSON.stringify(customization_options);

    const numPrice = parseFloat(price);
    const numOriginal = original_price ? parseFloat(original_price) : numPrice;
    const computedDiscount = discount_percent !== undefined
      ? parseInt(discount_percent, 10) || 0
      : (numOriginal > numPrice ? Math.round(((numOriginal - numPrice) / numOriginal) * 100) : 0);

    const [result] = await pool.query(`
      INSERT INTO food_items (
        restaurant_id, category_id, name, description, price, original_price, discount_percent,
        image_url, is_veg, is_available, is_bestseller, preparation_time, calories,
        customization_options
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?, ?, ?)
    `, [
      restaurant_id,
      category_id,
      name.trim(),
      description || '',
      numPrice,
      numOriginal,
      computedDiscount,
      image_url || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80',
      is_veg === true || is_veg === 'true' || is_veg === 1 ? 1 : 0,
      is_bestseller === true || is_bestseller === 'true' || is_bestseller === 1 ? 1 : 0,
      parseInt(preparation_time, 10) || 15,
      parseInt(calories, 10) || 350,
      customJson
    ]);

    const [created] = await pool.query('SELECT * FROM food_items WHERE id = ?', [result.insertId]);
    req.io?.emit('catalog:updated', { type: 'food', action: 'created', id: result.insertId });
    return res.status(201).json({
      success: true,
      message: 'Food item added successfully.',
      food: created[0]
    });
  } catch (error) {
    console.error('Add food error:', error);
    return res.status(500).json({ success: false, error: 'Failed to add food item.' });
  }
};

/**
 * Update Food Item
 */
exports.updateFood = async (req, res) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.query('SELECT * FROM food_items WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: 'Food item not found.' });
    }

    // Role check: Restaurant owner can only edit their own restaurant's food
    if (req.user.role === 'restaurant') {
      const [rest] = await pool.query('SELECT owner_id FROM restaurants WHERE id = ?', [existing[0].restaurant_id]);
      if (rest.length === 0 || rest[0].owner_id !== req.user.id) {
        return res.status(403).json({ success: false, error: 'Unauthorized to modify food for another restaurant.' });
      }
    }

    let {
      name,
      category_id,
      description,
      price,
      original_price,
      discount_percent,
      image_url,
      is_veg,
      is_available,
      is_bestseller,
      preparation_time,
      calories,
      customization_options
    } = req.body;

    if (req.file) {
      const uploaded = await uploadImage(req.file, 'snakky_dishes');
      if (uploaded) image_url = uploaded.url;
    }

    const customJson = customization_options !== undefined
      ? (typeof customization_options === 'string' ? customization_options : JSON.stringify(customization_options))
      : null;

    await pool.query(`
      UPDATE food_items
      SET name = COALESCE(?, name),
          category_id = COALESCE(?, category_id),
          description = COALESCE(?, description),
          price = COALESCE(?, price),
          original_price = COALESCE(?, original_price),
          discount_percent = COALESCE(?, discount_percent),
          image_url = COALESCE(?, image_url),
          is_veg = COALESCE(?, is_veg),
          is_available = COALESCE(?, is_available),
          is_bestseller = COALESCE(?, is_bestseller),
          preparation_time = COALESCE(?, preparation_time),
          calories = COALESCE(?, calories),
          customization_options = COALESCE(?, customization_options)
      WHERE id = ?
    `, [
      name || null,
      category_id || null,
      description !== undefined ? description : null,
      price !== undefined ? parseFloat(price) : null,
      original_price !== undefined ? parseFloat(original_price) : null,
      discount_percent !== undefined ? parseInt(discount_percent, 10) : null,
      image_url || null,
      is_veg !== undefined ? (is_veg === true || is_veg === 'true' || is_veg === 1 ? 1 : 0) : null,
      is_available !== undefined ? (is_available === true || is_available === 'true' || is_available === 1 ? 1 : 0) : null,
      is_bestseller !== undefined ? (is_bestseller === true || is_bestseller === 'true' || is_bestseller === 1 ? 1 : 0) : null,
      preparation_time ? parseInt(preparation_time, 10) : null,
      calories ? parseInt(calories, 10) : null,
      customJson,
      id
    ]);

    const [updated] = await pool.query('SELECT * FROM food_items WHERE id = ?', [id]);
    req.io?.emit('catalog:updated', { type: 'food', action: 'updated', id });
    return res.json({
      success: true,
      message: 'Food item updated successfully.',
      food: updated[0]
    });
  } catch (error) {
    console.error('Update food error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update food item.' });
  }
};

/**
 * Delete Food Item
 */
exports.deleteFood = async (req, res) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.query('SELECT * FROM food_items WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: 'Food item not found.' });
    }

    if (req.user.role === 'restaurant') {
      const [rest] = await pool.query('SELECT owner_id FROM restaurants WHERE id = ?', [existing[0].restaurant_id]);
      if (rest.length === 0 || rest[0].owner_id !== req.user.id) {
        return res.status(403).json({ success: false, error: 'Unauthorized to delete this dish.' });
      }
    }

    await pool.query('DELETE FROM food_items WHERE id = ?', [id]);
    req.io?.emit('catalog:updated', { type: 'food', action: 'deleted', id });
    return res.json({ success: true, message: 'Food item deleted successfully.' });
  } catch (error) {
    console.error('Delete food error:', error);
    return res.status(500).json({ success: false, error: 'Failed to delete food item.' });
  }
};

/**
 * Categories Listing
 */
exports.getCategories = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM categories WHERE is_active = TRUE ORDER BY sort_order ASC');
    return res.json(rows);
  } catch (error) {
    console.error('Get categories error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve categories.' });
  }
};

/**
 * Toggle Favorite Food Item
 */
exports.toggleFavoriteFood = async (req, res) => {
  try {
    const foodItemId = req.body.foodItemId || req.body.food_item_id;
    if (!foodItemId) {
      return res.status(400).json({ success: false, error: 'foodItemId is required.' });
    }
    const [existing] = await pool.query(
      'SELECT 1 FROM favorite_foods WHERE user_id = ? AND food_item_id = ?',
      [req.user.id, foodItemId]
    );
    if (existing.length > 0) {
      await pool.query(
        'DELETE FROM favorite_foods WHERE user_id = ? AND food_item_id = ?',
        [req.user.id, foodItemId]
      );
      return res.json({ success: true, isFavorite: false });
    }
    await pool.query(
      'INSERT INTO favorite_foods (user_id, food_item_id) VALUES (?, ?)',
      [req.user.id, foodItemId]
    );
    return res.json({ success: true, isFavorite: true });
  } catch (error) {
    console.error('Toggle favorite food error:', error);
    return res.status(500).json({ success: false, error: 'Failed to toggle favorite dish.' });
  }
};

/**
 * Get User's Favorite Food Items
 */
exports.getFavoriteFoods = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT fi.*, r.name as restaurant_name, r.rating as restaurant_rating,
             c.name as category_name, ff.created_at as saved_at
      FROM favorite_foods ff
      JOIN food_items fi ON ff.food_item_id = fi.id
      JOIN restaurants r ON fi.restaurant_id = r.id
      JOIN categories c ON fi.category_id = c.id
      WHERE ff.user_id = ?
      ORDER BY ff.created_at DESC
    `, [req.user.id]);

    return res.json(rows.map(item => ({
      ...item,
      customization_options: safeJsonParse(item.customization_options, [])
    })));
  } catch (error) {
    console.error('Get favorite foods error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve favorite dishes.' });
  }
};
