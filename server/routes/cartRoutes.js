const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

async function calculateCartTotals(items, couponCode) {
  let subtotal = 0;
  items.forEach(it => {
    subtotal += (it.price * it.quantity);
  });

  const deliveryFee = subtotal > 0 ? (subtotal > 499 ? 0 : 35) : 0;
  const platformFee = subtotal > 0 ? 5 : 0;
  const tax = Number((subtotal * 0.05).toFixed(2)); // 5% GST

  let discount = 0;
  if (couponCode && subtotal > 0) {
    const coupon = await db.getOne(
      'SELECT * FROM coupons WHERE code = $1 AND is_active = 1',
      [couponCode]
    );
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
router.get('/', authenticateToken, async (req, res) => {
  try {
    let cart = await db.getOne('SELECT * FROM carts WHERE user_id = $1', [req.user.id]);
    if (!cart) {
      const cartId = 'cart-' + uuidv4().substring(0, 8);
      await db.run(
        `INSERT INTO carts (id, user_id, items, subtotal, grand_total)
         VALUES ($1, $2, '[]', 0, 0)`,
        [cartId, req.user.id]
      );
      cart = await db.getOne('SELECT * FROM carts WHERE id = $1', [cartId]);
    }

    const items = JSON.parse(cart.items || '[]');
    let restaurant = null;
    if (cart.restaurant_id) {
      restaurant = await db.getOne(
        'SELECT id, name, slug, logo_url, banner_url, address, delivery_time_min, delivery_time_max FROM restaurants WHERE id = $1',
        [cart.restaurant_id]
      );
    }

    res.json({
      ...cart,
      items,
      restaurant
    });
  } catch (err) {
    console.error('Get cart error:', err);
    res.status(500).json({ error: 'Failed to load cart' });
  }
});

// Add item to cart
router.post('/add', authenticateToken, async (req, res) => {
  try {
    const { foodItemId, quantity = 1, customizations = {} } = req.body;
    const foodItem = await db.getOne('SELECT * FROM food_items WHERE id = $1', [foodItemId]);
    if (!foodItem) {
      return res.status(404).json({ error: 'Food item not found' });
    }

    let cart = await db.getOne('SELECT * FROM carts WHERE user_id = $1', [req.user.id]);
    if (!cart) {
      const cartId = 'cart-' + uuidv4().substring(0, 8);
      await db.run(
        `INSERT INTO carts (id, user_id, items, subtotal, grand_total)
         VALUES ($1, $2, '[]', 0, 0)`,
        [cartId, req.user.id]
      );
      cart = await db.getOne('SELECT * FROM carts WHERE id = $1', [cartId]);
    }

    let items = JSON.parse(cart.items || '[]');

    if (cart.restaurant_id && cart.restaurant_id !== foodItem.restaurant_id && items.length > 0) {
      items = [];
    }

    let unitPrice = foodItem.price;
    if (customizations && typeof customizations === 'object') {
      Object.values(customizations).forEach(val => {
        if (typeof val === 'object' && val.price) {
          unitPrice += Number(val.price);
        }
      });
    }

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

    const totals = await calculateCartTotals(items, cart.coupon_code);

    await db.run(
      `UPDATE carts
       SET restaurant_id = $1,
           items = $2,
           subtotal = $3,
           delivery_fee = $4,
           tax = $5,
           platform_fee = $6,
           discount = $7,
           grand_total = $8,
           updated_at = NOW()
       WHERE id = $9`,
      [
        foodItem.restaurant_id,
        JSON.stringify(items),
        totals.subtotal,
        totals.deliveryFee,
        totals.tax,
        totals.platformFee,
        totals.discount,
        totals.grandTotal,
        cart.id
      ]
    );

    const updated = await db.getOne('SELECT * FROM carts WHERE id = $1', [cart.id]);
    const restaurant = await db.getOne(
      'SELECT id, name, slug, logo_url, banner_url, address, delivery_time_min, delivery_time_max FROM restaurants WHERE id = $1',
      [foodItem.restaurant_id]
    );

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
router.post('/update-item', authenticateToken, async (req, res) => {
  try {
    const { cartItemId, quantity } = req.body;
    const cart = await db.getOne('SELECT * FROM carts WHERE user_id = $1', [req.user.id]);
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
    const totals = await calculateCartTotals(items, cart.coupon_code);

    await db.run(
      `UPDATE carts
       SET restaurant_id = $1,
           items = $2,
           subtotal = $3,
           delivery_fee = $4,
           tax = $5,
           platform_fee = $6,
           discount = $7,
           grand_total = $8,
           updated_at = NOW()
       WHERE id = $9`,
      [
        restaurantId,
        JSON.stringify(items),
        totals.subtotal,
        totals.deliveryFee,
        totals.tax,
        totals.platformFee,
        totals.discount,
        totals.grandTotal,
        cart.id
      ]
    );

    const updated = await db.getOne('SELECT * FROM carts WHERE id = $1', [cart.id]);
    let restaurant = null;
    if (restaurantId) {
      restaurant = await db.getOne(
        'SELECT id, name, slug, logo_url, banner_url, address, delivery_time_min, delivery_time_max FROM restaurants WHERE id = $1',
        [restaurantId]
      );
    }

    res.json({ ...updated, items, restaurant });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update cart item' });
  }
});

// Clear cart
router.post('/clear', authenticateToken, async (req, res) => {
  try {
    await db.run(
      `UPDATE carts
       SET items = '[]',
           restaurant_id = NULL,
           subtotal = 0,
           delivery_fee = 0,
           tax = 0,
           discount = 0,
           coupon_code = NULL,
           grand_total = 0
       WHERE user_id = $1`,
      [req.user.id]
    );

    res.json({ message: 'Cart cleared' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to clear cart' });
  }
});

// Apply coupon
router.post('/apply-coupon', authenticateToken, async (req, res) => {
  try {
    const { code } = req.body;
    const coupon = await db.getOne(
      'SELECT * FROM coupons WHERE UPPER(code) = UPPER($1) AND is_active = 1',
      [code]
    );
    if (!coupon) {
      return res.status(400).json({ error: 'Invalid coupon code' });
    }

    const cart = await db.getOne('SELECT * FROM carts WHERE user_id = $1', [req.user.id]);
    if (!cart) return res.status(404).json({ error: 'Cart not found' });

    const items = JSON.parse(cart.items || '[]');
    const totals = await calculateCartTotals(items, coupon.code);

    if (totals.subtotal < coupon.min_order_value) {
      return res.status(400).json({ error: `Coupon requires minimum order value of ₹${coupon.min_order_value}` });
    }

    await db.run(
      `UPDATE carts
       SET coupon_code = $1,
           discount = $2,
           grand_total = $3,
           updated_at = NOW()
       WHERE id = $4`,
      [coupon.code, totals.discount, totals.grandTotal, cart.id]
    );

    res.json({ message: `Coupon ${coupon.code} applied! Saved ₹${totals.discount}`, totals });
  } catch (err) {
    res.status(500).json({ error: 'Failed to apply coupon' });
  }
});

// Remove coupon
router.post('/remove-coupon', authenticateToken, async (req, res) => {
  try {
    const cart = await db.getOne('SELECT * FROM carts WHERE user_id = $1', [req.user.id]);
    if (!cart) return res.status(404).json({ error: 'Cart not found' });

    const items = JSON.parse(cart.items || '[]');
    const totals = await calculateCartTotals(items, null);

    await db.run(
      `UPDATE carts
       SET coupon_code = NULL,
           discount = 0,
           grand_total = $1,
           updated_at = NOW()
       WHERE id = $2`,
      [totals.grandTotal, cart.id]
    );

    res.json({ message: 'Coupon removed', totals });
  } catch (err) {
    res.status(500).json({ error: 'Failed to remove coupon' });
  }
});

// Available coupons list
router.get('/coupons/list', async (req, res) => {
  try {
    const coupons = await db.getAll('SELECT * FROM coupons WHERE is_active = 1');
    res.json(coupons);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch coupons' });
  }
});

module.exports = router;
