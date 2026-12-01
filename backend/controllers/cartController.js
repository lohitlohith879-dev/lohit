const { pool } = require('../config/db');
const { computeTotalsFromDb } = require('../utils/orderHelpers');
const { getActiveMembership } = require('./membershipController');

/**
 * Helper to recalculate cart totals using database prices + Snakky Gold benefits
 */
async function calculateCartSummary(userId) {
  // Get cart
  const [cartRows] = await pool.query('SELECT * FROM carts WHERE user_id = ?', [userId]);
  if (cartRows.length === 0) {
    const activeMembership = await getActiveMembership(pool, userId);
    return {
      items: [],
      restaurant: null,
      subtotal: 0,
      delivery_fee: 0,
      tax: 0,
      platform_fee: 0,
      discount: 0,
      coupon_discount: 0,
      gold_discount: 0,
      delivery_saved: 0,
      gold_savings: 0,
      is_gold_member: Boolean(activeMembership),
      active_membership: activeMembership,
      coupon_code: null,
      grand_total: 0
    };
  }

  const cart = cartRows[0];

  // Fetch cart items joined with food_items to guarantee authentic database prices
  const [items] = await pool.query(`
    SELECT ci.id as cartItemId, ci.quantity, ci.customizations,
           fi.id as foodItemId, fi.name, fi.price as basePrice, fi.original_price,
           fi.image_url, fi.is_veg, fi.restaurant_id
    FROM cart_items ci
    JOIN food_items fi ON ci.food_item_id = fi.id
    WHERE ci.cart_id = ?
  `, [cart.id]);

  let subtotal = 0;
  const processedItems = items.map(it => {
    let unitPrice = parseFloat(it.basePrice);
    const customizations = typeof it.customizations === 'string'
      ? JSON.parse(it.customizations || '{}')
      : (it.customizations || {});

    // Compute extra prices from customizations
    Object.values(customizations).forEach(val => {
      if (Array.isArray(val)) {
        val.forEach(o => { if (o && o.price) unitPrice += parseFloat(o.price); });
      } else if (val && val.price) {
        unitPrice += parseFloat(val.price);
      }
    });

    const itemTotal = unitPrice * it.quantity;
    subtotal += itemTotal;

    return {
      cartItemId: it.cartItemId,
      foodItemId: it.foodItemId,
      name: it.name,
      price: unitPrice,
      originalPrice: it.original_price,
      image_url: it.image_url,
      is_veg: it.is_veg,
      quantity: it.quantity,
      customizations,
      itemTotal: parseFloat(itemTotal.toFixed(2))
    };
  });

  const totals = await computeTotalsFromDb(pool, {
    userId,
    subtotal,
    couponCode: cart.coupon_code
  });

  // Restaurant details
  let restaurant = null;
  if (cart.restaurant_id) {
    const [r] = await pool.query(
      'SELECT id, name, slug, logo_url, banner_url, address, delivery_time_min, delivery_time_max FROM restaurants WHERE id = ?',
      [cart.restaurant_id]
    );
    if (r.length > 0) restaurant = r[0];
  }

  return {
    id: cart.id,
    restaurant_id: cart.restaurant_id,
    restaurant,
    items: processedItems,
    ...totals
  };
}

/**
 * Get User Cart
 */
exports.getCart = async (req, res) => {
  try {
    const summary = await calculateCartSummary(req.user.id);
    return res.json(summary);
  } catch (error) {
    console.error('Get cart error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve cart.' });
  }
};

/**
 * Add Item to Cart
 */
exports.addToCart = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const foodItemId = req.body.foodItemId || req.body.food_id || req.body.foodId;
    const rawQty = req.body.quantity !== undefined ? parseInt(req.body.quantity, 10) : 1;
    const customizations = req.body.customizations || {};

    if (!foodItemId || Number.isNaN(rawQty) || rawQty < 1 || rawQty > 99) {
      connection.release();
      return res.status(400).json({ success: false, error: 'Valid food item ID and quantity (1-99) are required.' });
    }
    const quantity = rawQty;

    const [foods] = await connection.query('SELECT * FROM food_items WHERE id = ?', [foodItemId]);
    if (foods.length === 0) {
      connection.release();
      return res.status(404).json({ success: false, error: 'Food item not found.' });
    }

    const food = foods[0];

    await connection.beginTransaction();

    // Find or create user cart
    let [carts] = await connection.query('SELECT * FROM carts WHERE user_id = ? FOR UPDATE', [req.user.id]);
    let cartId;

    if (carts.length === 0) {
      const [insert] = await connection.query(
        'INSERT INTO carts (user_id, restaurant_id) VALUES (?, ?)',
        [req.user.id, food.restaurant_id]
      );
      cartId = insert.insertId;
    } else {
      cartId = carts[0].id;
      // If adding food from another restaurant, clear old items to enforce single-restaurant orders
      if (carts[0].restaurant_id && carts[0].restaurant_id !== food.restaurant_id) {
        await connection.query('DELETE FROM cart_items WHERE cart_id = ?', [cartId]);
        await connection.query('UPDATE carts SET restaurant_id = ? WHERE id = ?', [food.restaurant_id, cartId]);
      } else if (!carts[0].restaurant_id) {
        await connection.query('UPDATE carts SET restaurant_id = ? WHERE id = ?', [food.restaurant_id, cartId]);
      }
    }

    const custJson = JSON.stringify(customizations || {});

    // Check if duplicate item with exact same customizations exists
    const [existing] = await connection.query(
      'SELECT id, quantity FROM cart_items WHERE cart_id = ? AND food_item_id = ? AND JSON_CONTAINS(customizations, ?) AND JSON_CONTAINS(?, customizations)',
      [cartId, food.id, custJson, custJson]
    );

    if (existing.length > 0) {
      await connection.query(
        'UPDATE cart_items SET quantity = quantity + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [quantity, existing[0].id]
      );
    } else {
      await connection.query(
        'INSERT INTO cart_items (cart_id, food_item_id, quantity, customizations) VALUES (?, ?, ?, ?)',
        [cartId, food.id, quantity, custJson]
      );
    }

    await connection.commit();
    connection.release();

    const summary = await calculateCartSummary(req.user.id);
    return res.json(summary);
  } catch (error) {
    await connection.rollback();
    connection.release();
    console.error('Add to cart error:', error);
    return res.status(500).json({ success: false, error: 'Failed to add item to cart.' });
  }
};

/**
 * Update Cart Item Quantity
 */
exports.updateItem = async (req, res) => {
  try {
    const { cartItemId } = req.body;
    const quantity = parseInt(req.body.quantity, 10);
    if (!cartItemId || Number.isNaN(quantity) || quantity > 99) {
      return res.status(400).json({ success: false, error: 'Valid cartItemId and quantity are required.' });
    }

    const [carts] = await pool.query('SELECT id FROM carts WHERE user_id = ?', [req.user.id]);
    if (carts.length === 0) return res.status(404).json({ success: false, error: 'Cart not found.' });

    const cartId = carts[0].id;

    if (quantity <= 0) {
      await pool.query('DELETE FROM cart_items WHERE id = ? AND cart_id = ?', [cartItemId, cartId]);
    } else {
      await pool.query('UPDATE cart_items SET quantity = ? WHERE id = ? AND cart_id = ?', [quantity, cartItemId, cartId]);
    }

    // If cart is now empty, reset restaurant_id and coupon
    const [count] = await pool.query('SELECT COUNT(*) as count FROM cart_items WHERE cart_id = ?', [cartId]);
    if (count[0].count === 0) {
      await pool.query('UPDATE carts SET restaurant_id = NULL, coupon_code = NULL WHERE id = ?', [cartId]);
    }

    const summary = await calculateCartSummary(req.user.id);
    return res.json(summary);
  } catch (error) {
    console.error('Update cart item error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update item.' });
  }
};

/**
 * Clear Cart
 */
exports.clearCart = async (req, res) => {
  try {
    const [carts] = await pool.query('SELECT id FROM carts WHERE user_id = ?', [req.user.id]);
    if (carts.length > 0) {
      await pool.query('DELETE FROM cart_items WHERE cart_id = ?', [carts[0].id]);
      await pool.query('UPDATE carts SET restaurant_id = NULL, coupon_code = NULL WHERE id = ?', [carts[0].id]);
    }
    return res.json({ success: true, message: 'Cart cleared successfully.' });
  } catch (error) {
    console.error('Clear cart error:', error);
    return res.status(500).json({ success: false, error: 'Failed to clear cart.' });
  }
};

/**
 * Apply Coupon
 */
exports.applyCoupon = async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ success: false, error: 'Coupon code is required.' });

    const [coupons] = await pool.query(
      'SELECT * FROM coupons WHERE UPPER(code) = UPPER(?) AND is_active = TRUE',
      [code.trim()]
    );

    if (coupons.length === 0) {
      return res.status(400).json({ success: false, error: 'Invalid or expired coupon code.' });
    }

    const coupon = coupons[0];
    if (String(coupon.code).toUpperCase().startsWith('GOLD')) {
      const activeGold = await getActiveMembership(pool, req.user.id);
      if (!activeGold) {
        return res.status(403).json({
          success: false,
          error: `Coupon ${coupon.code} is exclusive to Snakky Gold members.`
        });
      }
    }

    const summary = await calculateCartSummary(req.user.id);

    if (summary.subtotal < parseFloat(coupon.min_order_value)) {
      return res.status(400).json({
        success: false,
        error: `Coupon requires minimum craving order of ₹${coupon.min_order_value}.`
      });
    }

    await pool.query('UPDATE carts SET coupon_code = ? WHERE user_id = ?', [coupon.code, req.user.id]);

    const updatedSummary = await calculateCartSummary(req.user.id);
    return res.json({
      success: true,
      message: `Coupon ${coupon.code} applied! Saved ₹${updatedSummary.discount}.`,
      totals: updatedSummary
    });
  } catch (error) {
    console.error('Apply coupon error:', error);
    return res.status(500).json({ success: false, error: 'Failed to apply coupon.' });
  }
};

/**
 * Remove Coupon
 */
exports.removeCoupon = async (req, res) => {
  try {
    await pool.query('UPDATE carts SET coupon_code = NULL WHERE user_id = ?', [req.user.id]);
    const summary = await calculateCartSummary(req.user.id);
    return res.json({ success: true, message: 'Coupon removed.', totals: summary });
  } catch (error) {
    console.error('Remove coupon error:', error);
    return res.status(500).json({ success: false, error: 'Failed to remove coupon.' });
  }
};

/**
 * Get Available Coupons
 */
exports.getCoupons = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM coupons WHERE is_active = TRUE ORDER BY min_order_value ASC');
    return res.json(rows);
  } catch (error) {
    console.error('Get coupons error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve coupons.' });
  }
};
