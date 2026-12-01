/**
 * Shared cart-to-order calculation and ACID persistence helpers.
 * Ensures server-side price authority across COD, Razorpay, Manual UPI, and Snakky Gold flows.
 */
const { getActiveMembership } = require('../controllers/membershipController');

function generateOrderNumber() {
  const dateStr = new Date().toISOString().slice(0, 7).replace('-', '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `SNK-${dateStr}-${rand}`;
}

function parseAndValidateScheduledFor(scheduledFor) {
  if (!scheduledFor) return null;
  const parsed = new Date(scheduledFor);
  if (Number.isNaN(parsed.getTime())) {
    const err = new Error('Invalid scheduled delivery date/time.');
    err.status = 400;
    throw err;
  }
  const now = Date.now();
  const minTime = now + 20 * 60 * 1000; // at least 20 mins ahead
  const maxTime = now + 7 * 24 * 60 * 60 * 1000; // within 7 days
  if (parsed.getTime() < minTime) {
    const err = new Error('Scheduled delivery time must be at least 20 minutes from now.');
    err.status = 400;
    throw err;
  }
  if (parsed.getTime() > maxTime) {
    const err = new Error('Scheduled delivery cannot be more than 7 days in advance.');
    err.status = 400;
    throw err;
  }
  return parsed.toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * Shared backend pricing authority: computes delivery fee, GST, platform fee,
 * Snakky Gold membership benefits, coupon discounts, and grand total purely from DB.
 */
async function computeTotalsFromDb(connectionOrPool, { userId, subtotal, couponCode = null }) {
  const cleanSubtotal = parseFloat(Number(subtotal || 0).toFixed(2));
  const activeMembership = userId ? await getActiveMembership(connectionOrPool, userId) : null;
  const isGoldMember = Boolean(activeMembership);

  const standardDeliveryFee = cleanSubtotal > 0 ? (cleanSubtotal > 499 ? 0 : 35) : 0;
  let deliveryFee = standardDeliveryFee;
  let deliverySaved = 0;

  if (cleanSubtotal > 0 && activeMembership) {
    const minFreeOrder = Number(activeMembership.freeDeliveryMinOrder || 0);
    if (cleanSubtotal >= minFreeOrder) {
      deliverySaved = standardDeliveryFee;
      deliveryFee = 0;
    }
  }

  const platformFee = cleanSubtotal > 0 ? 5 : 0;
  const tax = cleanSubtotal > 0 ? parseFloat((cleanSubtotal * 0.05).toFixed(2)) : 0;

  // Automatic Gold member discount
  let goldDiscount = 0;
  if (cleanSubtotal > 0 && activeMembership && activeMembership.extraDiscountPercent > 0) {
    goldDiscount = Math.min(
      parseFloat(((cleanSubtotal * activeMembership.extraDiscountPercent) / 100).toFixed(2)),
      150
    );
  }

  let couponDiscount = 0;
  let validCouponCode = null;

  if (couponCode && cleanSubtotal > 0) {
    const [coupons] = await connectionOrPool.query(
      'SELECT * FROM coupons WHERE UPPER(code) = UPPER(?) AND is_active = TRUE',
      [String(couponCode).trim()]
    );
    if (coupons.length > 0) {
      const c = coupons[0];
      const isGoldOnlyCoupon = String(c.code).toUpperCase().startsWith('GOLD');
      const eligibleForCoupon = !isGoldOnlyCoupon || isGoldMember;
      if (eligibleForCoupon && cleanSubtotal >= parseFloat(c.min_order_value)) {
        validCouponCode = c.code;
        if (c.discount_type === 'PERCENTAGE') {
          couponDiscount = Math.min(
            (cleanSubtotal * parseFloat(c.discount_value)) / 100,
            parseFloat(c.max_discount)
          );
        } else {
          couponDiscount = Math.min(
            parseFloat(c.discount_value),
            parseFloat(c.max_discount)
          );
        }
      }
    }
  }

  const totalDiscount = parseFloat((couponDiscount + goldDiscount).toFixed(2));
  const grandTotal = Math.max(
    0,
    parseFloat((cleanSubtotal + deliveryFee + tax + platformFee - totalDiscount).toFixed(2))
  );

  return {
    subtotal: cleanSubtotal,
    delivery_fee: deliveryFee,
    tax,
    platform_fee: platformFee,
    coupon_discount: parseFloat(couponDiscount.toFixed(2)),
    gold_discount: goldDiscount,
    delivery_saved: deliverySaved,
    gold_savings: parseFloat((goldDiscount + deliverySaved).toFixed(2)),
    discount: totalDiscount,
    coupon_code: validCouponCode,
    is_gold_member: isGoldMember,
    active_membership: activeMembership,
    grand_total: grandTotal
  };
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
  initialPaymentStatus = 'pending',
  scheduledFor = null
}) {
  const scheduledMysqlDatetime = parseAndValidateScheduledFor(scheduledFor);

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

  const totals = await computeTotalsFromDb(connection, {
    userId,
    subtotal,
    couponCode: cart.coupon_code
  });

  const orderNumber = generateOrderNumber();
  const etaLabel = scheduledMysqlDatetime
    ? `Scheduled: ${new Date(scheduledFor).toLocaleString()}`
    : '30-40 mins';

  const [orderInsert] = await connection.query(`
    INSERT INTO orders (
      order_number, user_id, restaurant_id, address_id, delivery_address,
      status, delivery_instructions, payment_method, payment_status,
      subtotal, delivery_fee, tax, platform_fee, discount, coupon_code,
      grand_total, estimated_delivery_time, scheduled_for, is_scheduled
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    totals.subtotal,
    totals.delivery_fee,
    totals.tax,
    totals.platform_fee,
    totals.discount,
    totals.coupon_code,
    totals.grand_total,
    etaLabel,
    scheduledMysqlDatetime,
    scheduledMysqlDatetime ? 1 : 0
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

    await connection.query(
      'UPDATE food_items SET total_orders = COALESCE(total_orders, 0) + ? WHERE id = ?',
      [item.quantity, item.food_item_id]
    );
  }

  return {
    orderId,
    orderNumber,
    grandTotal: totals.grand_total,
    restaurantId: cart.restaurant_id,
    couponCode: totals.coupon_code,
    cartId: cart.id,
    isScheduled: Boolean(scheduledMysqlDatetime),
    scheduledFor: scheduledMysqlDatetime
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
  computeTotalsFromDb,
  createOrderFromCart,
  clearUserCart
};
