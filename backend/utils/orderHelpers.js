/**
 * Shared cart-to-order calculation and ACID persistence helpers.
 * Ensures server-side price authority across COD, Razorpay, and Manual UPI flows.
 */

function generateOrderNumber() {
  const dateStr = new Date().toISOString().slice(0, 7).replace('-', '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `SNK-${dateStr}-${rand}`;
}

/**
 * Compute cart totals purely from database item prices and create an internal order row.
 * Does NOT clear cart items so online payment retries preserve the cart until verified capture.
 */
async function createOrderFromCart(connection, {
  userId,
  addressId = null,
  deliveryInstructions = '',
  paymentMethod = 'COD',
  initialStatus = 'placed',
  initialPaymentStatus = 'pending'
}) {
  const [carts] = await connection.query('SELECT * FROM carts WHERE user_id = ? FOR UPDATE', [userId]);
  if (carts.length === 0 || !carts[0].restaurant_id) {
    const err = new Error('Your cart is empty.');
    err.status = 400;
    throw err;
  }

  const cart = carts[0];

  const [items] = await connection.query(`
    SELECT ci.quantity, ci.customizations,
           fi.id as food_item_id, fi.name, fi.price as basePrice
    FROM cart_items ci
    JOIN food_items fi ON ci.food_item_id = fi.id
    WHERE ci.cart_id = ?
  `, [cart.id]);

  if (items.length === 0) {
    const err = new Error('Your cart has no valid dishes.');
    err.status = 400;
    throw err;
  }

  let addressSnapshot = 'Bangalore, Karnataka';
  if (addressId) {
    const [addrs] = await connection.query('SELECT * FROM addresses WHERE id = ? AND user_id = ?', [addressId, userId]);
    if (addrs.length > 0) {
      const a = addrs[0];
      addressSnapshot = `${a.label}: ${a.address_line}, ${a.landmark ? a.landmark + ', ' : ''}${a.city} - ${a.postal_code}`;
    }
  }

  let subtotal = 0;
  const orderItemsData = items.map(it => {
    let unitPrice = parseFloat(it.basePrice);
    const cust = typeof it.customizations === 'string'
      ? JSON.parse(it.customizations || '{}')
      : (it.customizations || {});

    Object.values(cust).forEach(val => {
      if (Array.isArray(val)) {
        val.forEach(o => { if (o && o.price) unitPrice += parseFloat(o.price); });
      } else if (val && val.price) {
        unitPrice += parseFloat(val.price);
      }
    });

    const itemTotal = unitPrice * it.quantity;
    subtotal += itemTotal;

    return {
      food_item_id: it.food_item_id,
      name: it.name,
      price: parseFloat(unitPrice.toFixed(2)),
      quantity: it.quantity,
      customizations: JSON.stringify(cust),
      item_total: parseFloat(itemTotal.toFixed(2))
    };
  });

  const deliveryFee = subtotal > 499 ? 0 : 35;
  const platformFee = 5;
  const tax = parseFloat((subtotal * 0.05).toFixed(2));

  let discount = 0;
  let validCouponCode = null;
  if (cart.coupon_code) {
    const [coupons] = await connection.query('SELECT * FROM coupons WHERE code = ? AND is_active = TRUE', [cart.coupon_code]);
    if (coupons.length > 0) {
      const c = coupons[0];
      if (subtotal >= parseFloat(c.min_order_value)) {
        validCouponCode = c.code;
        if (c.discount_type === 'PERCENTAGE') {
          discount = Math.min((subtotal * parseFloat(c.discount_value)) / 100, parseFloat(c.max_discount));
        } else {
          discount = Math.min(parseFloat(c.discount_value), parseFloat(c.max_discount));
        }
      }
    }
  }

  const grandTotal = Math.max(0, parseFloat((subtotal + deliveryFee + tax + platformFee - discount).toFixed(2)));
  const orderNumber = generateOrderNumber();

  const [orderInsert] = await connection.query(`
    INSERT INTO orders (
      order_number, user_id, restaurant_id, address_id, delivery_address,
      status, delivery_instructions, payment_method, payment_status,
      subtotal, delivery_fee, tax, platform_fee, discount, coupon_code,
      grand_total, estimated_delivery_time
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '30-40 mins')
  `, [
    orderNumber,
    userId,
    cart.restaurant_id,
    addressId || null,
    addressSnapshot,
    initialStatus,
    deliveryInstructions,
    paymentMethod,
    initialPaymentStatus,
    parseFloat(subtotal.toFixed(2)),
    deliveryFee,
    tax,
    platformFee,
    parseFloat(discount.toFixed(2)),
    validCouponCode,
    grandTotal
  ]);

  const orderId = orderInsert.insertId;

  for (const item of orderItemsData) {
    await connection.query(`
      INSERT INTO order_items (order_id, food_item_id, name, price, quantity, customizations, item_total)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      orderId,
      item.food_item_id,
      item.name,
      item.price,
      item.quantity,
      item.customizations,
      item.item_total
    ]);
  }

  return {
    orderId,
    orderNumber,
    grandTotal,
    restaurantId: cart.restaurant_id,
    couponCode: validCouponCode,
    cartId: cart.id
  };
}

/**
 * Clear customer cart and increment coupon usage once an order is confirmed (COD or verified payment).
 */
async function clearUserCart(connection, userId, couponCode = null) {
  const [carts] = await connection.query('SELECT id FROM carts WHERE user_id = ?', [userId]);
  if (carts.length > 0) {
    const cartId = carts[0].id;
    await connection.query('DELETE FROM cart_items WHERE cart_id = ?', [cartId]);
    await connection.query('UPDATE carts SET restaurant_id = NULL, coupon_code = NULL WHERE id = ?', [cartId]);
  }

  if (couponCode) {
    await connection.query('UPDATE coupons SET usage_count = usage_count + 1 WHERE code = ?', [couponCode]);
  }
}

module.exports = {
  generateOrderNumber,
  createOrderFromCart,
  clearUserCart
};
