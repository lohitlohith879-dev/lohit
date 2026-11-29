const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

function calculateCartTotals(items, couponCode) {
  let subtotal = 0;
  items.forEach(it => {
    subtotal += (it.price * it.quantity);
  });

  const deliveryFee = subtotal > 0 ? (subtotal > 499 ? 0 : 35) : 0;
  const platformFee = subtotal > 0 ? 5 : 0;
  const tax = Number((subtotal * 0.05).toFixed(2)); // 5% GST

  let discount = 0;
  if (couponCode && subtotal > 0) {
    const coupon = db.prepare('SELECT * FROM coupons WHERE code = ? AND is_active = 1').get(couponCode);
    if (coupon && subtotal >= coupon.min_order_value) {
      if (coupon.discount_type === 'PERCENTAGE') {
        discount = Math.min((subtotal * coupon.discount_value) / 100, coupon.max_discount);
      } else {
        discount = Math.min(coupon.discount_value, coupon.max_discount);
      }
    }
  }

  const grandTotal = Math.max(0, Number((subtotal + deliveryFee + tax + platformFee - discount).toFixed(2)));

  return {
    subtotal: Number(subtotal.toFixed(2)),
    deliveryFee,
    platformFee,
    tax,
    discount: Number(discount.toFixed(2)),
    grandTotal
  };
}

// Get user cart
router.get('/', authenticateToken, (req, res) => {
  let cart = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(req.user.id);
  if (!cart) {
    const cartId = 'cart-' + uuidv4().substring(0, 8);
    db.prepare(`
      INSERT INTO carts (id, user_id, items, subtotal, grand_total)
      VALUES (?, ?, '[]', 0, 0)
    `).run(cartId, req.user.id);
    cart = db.prepare('SELECT * FROM carts WHERE id = ?').get(cartId);
  }

  const items = JSON.parse(cart.items || '[]');
  let restaurant = null;
  if (cart.restaurant_id) {
    restaurant = db.prepare('SELECT id, name, slug, logo_url, banner_url, address, delivery_time_min, delivery_time_max FROM restaurants WHERE id = ?').get(cart.restaurant_id);
  }

  res.json({
    ...cart,
    items,
    restaurant
  });
});

// Add item to cart
router.post('/add', authenticateToken, (req, res) => {
  try {
    const { foodItemId, quantity = 1, customizations = {} } = req.body;
    const foodItem = db.prepare('SELECT * FROM food_items WHERE id = ?').get(foodItemId);
    if (!foodItem) {
      return res.status(404).json({ error: 'Food item not found' });
    }

    let cart = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(req.user.id);
    if (!cart) {
      const cartId = 'cart-' + uuidv4().substring(0, 8);
      db.prepare(`
        INSERT INTO carts (id, user_id, items, subtotal, grand_total)
        VALUES (?, ?, '[]', 0, 0)
      `).run(cartId, req.user.id);
      cart = db.prepare('SELECT * FROM carts WHERE id = ?').get(cartId);
    }

    let items = JSON.parse(cart.items || '[]');

    // If cart belongs to a different restaurant, clear it or prompt
    if (cart.restaurant_id && cart.restaurant_id !== foodItem.restaurant_id && items.length > 0) {
      // Clear old restaurant's items to start fresh
      items = [];
    }

    // Calculate item unit price with customizations
    let unitPrice = foodItem.price;
    // Add customization price deltas if any
    if (customizations && typeof customizations === 'object') {
      Object.values(customizations).forEach(val => {
        if (typeof val === 'object' && val.price) {
          unitPrice += Number(val.price);
        }
      });
    }

    // Check if duplicate item with same customizations exists
    const custKey = JSON.stringify(customizations);
    const existingIndex = items.findIndex(it => it.foodItemId === foodItemId && JSON.stringify(it.customizations) === custKey);

    if (existingIndex > -1) {
      items[existingIndex].quantity += quantity;
      items[existingIndex].itemTotal = items[existingIndex].quantity * items[existingIndex].price;
    } else {
      items.push({
        cartItemId: 'ci-' + uuidv4().substring(0, 8),
        foodItemId: foodItem.id,
        name: foodItem.name,
        price: unitPrice,
        originalPrice: foodItem.original_price,
        image_url: foodItem.image_url,
        is_veg: foodItem.is_veg,
        quantity,
        customizations,
        itemTotal: unitPrice * quantity
      });
    }

    const totals = calculateCartTotals(items, cart.coupon_code);

    db.prepare(`
      UPDATE carts
      SET restaurant_id = ?,
          items = ?,
          subtotal = ?,
          delivery_fee = ?,
          tax = ?,
          platform_fee = ?,
          discount = ?,
          grand_total = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      foodItem.restaurant_id,
      JSON.stringify(items),
      totals.subtotal,
      totals.deliveryFee,
      totals.tax,
      totals.platformFee,
      totals.discount,
      totals.grandTotal,
      cart.id
    );

    const updated = db.prepare('SELECT * FROM carts WHERE id = ?').get(cart.id);
    const restaurant = db.prepare('SELECT id, name, slug, logo_url, banner_url, address, delivery_time_min, delivery_time_max FROM restaurants WHERE id = ?').get(foodItem.restaurant_id);

    res.json({
      ...updated,
      items,
      restaurant
    });
  } catch (err) {
    console.error('Add to cart error:', err);
    res.status(500).json({ error: 'Failed to add item to cart' });
  }
});

// Update item quantity
router.post('/update-item', authenticateToken, (req, res) => {
  const { cartItemId, quantity } = req.body;
  const cart = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(req.user.id);
  if (!cart) return res.status(404).json({ error: 'Cart not found' });

  let items = JSON.parse(cart.items || '[]');
  if (quantity <= 0) {
    items = items.filter(it => it.cartItemId !== cartItemId);
  } else {
    items = items.map(it => {
      if (it.cartItemId === cartItemId) {
        return {
          ...it,
          quantity,
          itemTotal: it.price * quantity
        };
      }
      return it;
    });
  }

  const restaurantId = items.length === 0 ? null : cart.restaurant_id;
  const totals = calculateCartTotals(items, cart.coupon_code);

  db.prepare(`
    UPDATE carts
    SET restaurant_id = ?,
        items = ?,
        subtotal = ?,
        delivery_fee = ?,
        tax = ?,
        platform_fee = ?,
        discount = ?,
        grand_total = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    restaurantId,
    JSON.stringify(items),
    totals.subtotal,
    totals.deliveryFee,
    totals.tax,
    totals.platformFee,
    totals.discount,
    totals.grandTotal,
    cart.id
  );

  const updated = db.prepare('SELECT * FROM carts WHERE id = ?').get(cart.id);
  let restaurant = null;
  if (restaurantId) {
    restaurant = db.prepare('SELECT id, name, slug, logo_url, banner_url, address, delivery_time_min, delivery_time_max FROM restaurants WHERE id = ?').get(restaurantId);
  }

  res.json({ ...updated, items, restaurant });
});

// Clear cart
router.post('/clear', authenticateToken, (req, res) => {
  db.prepare(`
    UPDATE carts
    SET items = '[]',
        restaurant_id = NULL,
        subtotal = 0,
        delivery_fee = 0,
        tax = 0,
        discount = 0,
        coupon_code = NULL,
        grand_total = 0
    WHERE user_id = ?
  `).run(req.user.id);

  res.json({ message: 'Cart cleared' });
});

// Apply coupon
router.post('/apply-coupon', authenticateToken, (req, res) => {
  const { code } = req.body;
  const coupon = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = UPPER(?) AND is_active = 1').get(code);
  if (!coupon) {
    return res.status(400).json({ error: 'Invalid coupon code' });
  }

  const cart = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(req.user.id);
  if (!cart) return res.status(404).json({ error: 'Cart not found' });

  const items = JSON.parse(cart.items || '[]');
  const totals = calculateCartTotals(items, coupon.code);

  if (totals.subtotal < coupon.min_order_value) {
    return res.status(400).json({ error: `Coupon requires minimum order value of ₹${coupon.min_order_value}` });
  }

  db.prepare(`
    UPDATE carts
    SET coupon_code = ?,
        discount = ?,
        grand_total = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(coupon.code, totals.discount, totals.grandTotal, cart.id);

  res.json({ message: `Coupon ${coupon.code} applied! Saved ₹${totals.discount}`, totals });
});

// Remove coupon
router.post('/remove-coupon', authenticateToken, (req, res) => {
  const cart = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(req.user.id);
  if (!cart) return res.status(404).json({ error: 'Cart not found' });

  const items = JSON.parse(cart.items || '[]');
  const totals = calculateCartTotals(items, null);

  db.prepare(`
    UPDATE carts
    SET coupon_code = NULL,
        discount = 0,
        grand_total = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(totals.grandTotal, cart.id);

  res.json({ message: 'Coupon removed', totals });
});

// Available coupons list
router.get('/coupons/list', (req, res) => {
  const coupons = db.prepare('SELECT * FROM coupons WHERE is_active = 1').all();
  res.json(coupons);
});

module.exports = router;
