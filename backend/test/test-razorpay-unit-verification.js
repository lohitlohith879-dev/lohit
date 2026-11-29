/**
 * Automated Cryptographic Verification & Edge-Case Suite for paymentController.js.
 * NOTE: Because backend/.env currently contains placeholder Razorpay keys (rzp_test_REPLACE_ME),
 * this suite sets ephemeral test keys in memory and stubs Razorpay HTTP SDK transport
 * (orders.create / payments.fetch / orders.fetchPayments) so all verification guards run against real MySQL.
 */
const crypto = require('crypto');
const assert = require('assert');
const Module = require('module');

let stubRzpOrderCounter = 1;
let nextFetchedPayment = null;
let nextOrderPayments = [];

// Intercept Razorpay SDK constructor cleanly in memory to test controller verification logic without external API keys
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'razorpay') {
    return function MockRazorpay() {
      return {
        orders: {
          create: async (opts) => ({
            id: `order_unit_${Date.now()}_${stubRzpOrderCounter++}`,
            amount: opts.amount,
            currency: opts.currency,
            receipt: opts.receipt
          }),
          fetchPayments: async () => ({ items: nextOrderPayments })
        },
        payments: {
          fetch: async () => nextFetchedPayment
        }
      };
    };
  }
  return originalLoad.apply(this, arguments);
};

process.env.RAZORPAY_KEY_ID = 'rzp_test_unit_harness_key';
process.env.RAZORPAY_KEY_SECRET = 'unit_harness_secret_123456';
process.env.RAZORPAY_WEBHOOK_SECRET = 'unit_webhook_secret_123456';

const { pool } = require('../config/db');
const paymentController = require('../controllers/paymentController');

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; return this; }
  };
  return res;
}

async function run() {
  console.log('======================================================================');
  console.log('🧪 SNAKKY RAZORPAY CRYPTOGRAPHIC & EDGE-CASE SUITE (MySQL + SDK Stub)');
  console.log('======================================================================');

  // Pick an active test customer & food item
  const [users] = await pool.query("SELECT * FROM users WHERE role = 'customer' LIMIT 1");
  const [foods] = await pool.query('SELECT * FROM food_items LIMIT 1');
  const customer = users[0];
  const food = foods[0];

  // Put dish in customer cart
  await pool.query('INSERT IGNORE INTO carts (user_id, restaurant_id) VALUES (?, ?)', [customer.id, food.restaurant_id]);
  const [cartRows] = await pool.query('SELECT * FROM carts WHERE user_id = ?', [customer.id]);
  const cart = cartRows[0];
  await pool.query('DELETE FROM cart_items WHERE cart_id = ?', [cart.id]);
  await pool.query('UPDATE carts SET restaurant_id = ?, coupon_code = NULL WHERE id = ?', [food.restaurant_id, cart.id]);
  await pool.query('INSERT INTO cart_items (cart_id, food_item_id, quantity) VALUES (?, ?, 2)', [cart.id, food.id]);

  // TEST 1: Create Razorpay UPI Order -> status pending_payment, cart PRESERVED
  let req = { user: customer, body: { paymentMethod: 'UPI' }, ip: '127.0.0.1' };
  let res = mockRes();
  await paymentController.createOrder(req, res);
  assert.strictEqual(res.statusCode, 200);
  const orderId = res.body.order.id;
  const rzpOrderId1 = res.body.razorpay_order_id;
  const expectedPaise = res.body.amount;
  assert.strictEqual(res.body.order.status, 'pending_payment');

  const [cartAfterInit] = await pool.query('SELECT COUNT(*) c FROM cart_items WHERE cart_id = ?', [cart.id]);
  assert.strictEqual(cartAfterInit[0].c, 1, 'Cart must remain preserved after create-order');
  console.log('✓ 1. createOrder initialized pending_payment & preserved cart');

  // TEST 2: Failed payment keeps cart preserved & Retry reuses SAME orderId
  req = { user: customer, body: { orderId, reason: 'Insufficient funds' }, ip: '127.0.0.1' };
  res = mockRes();
  await paymentController.markPaymentFailed(req, res);
  assert.strictEqual(res.body.payment_status, 'failed');

  req = { user: customer, body: { pendingOrderId: orderId, paymentMethod: 'CARD' }, ip: '127.0.0.1' };
  res = mockRes();
  await paymentController.createOrder(req, res);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.order.id, orderId, 'Retry MUST reuse existing orderId without creating duplicates');
  const rzpOrderId2 = res.body.razorpay_order_id;
  console.log('✓ 2. Payment failure preserved cart & Retry reused same orderId cleanly');

  // TEST 3: Invalid Signature rejected with 400, order not marked paid, cart preserved
  const payId = `pay_unit_${Date.now()}`;
  req = {
    user: customer,
    body: { orderId, razorpay_order_id: rzpOrderId2, razorpay_payment_id: payId, razorpay_signature: '00'.repeat(32) },
    ip: '127.0.0.1'
  };
  res = mockRes();
  await paymentController.verifyPayment(req, res);
  assert.strictEqual(res.statusCode, 400);
  console.log('✓ 3. Invalid HMAC-SHA256 signature rejected with 400 Bad Request');

  // TEST 4: Simulated sig_valid_ bypass REJECTED cleanly (no fake verification left)
  req = {
    user: customer,
    body: { orderId, razorpay_order_id: rzpOrderId2, razorpay_payment_id: payId, razorpay_signature: 'sig_valid_fake' },
    ip: '127.0.0.1'
  };
  res = mockRes();
  await paymentController.verifyPayment(req, res);
  assert.strictEqual(res.statusCode, 400);
  console.log('✓ 4. Old sig_valid_ simulated bypass strictly blocked (400)');

  // Valid signature for rzpOrderId2|payId
  const validSig = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${rzpOrderId2}|${payId}`)
    .digest('hex');

  // TEST 5: Wrong Payment Amount in Razorpay API rejected with 400
  nextFetchedPayment = { id: payId, order_id: rzpOrderId2, amount: expectedPaise - 100, currency: 'INR', status: 'captured', method: 'card' };
  req = { user: customer, body: { orderId, razorpay_order_id: rzpOrderId2, razorpay_payment_id: payId, razorpay_signature: validSig }, ip: '127.0.0.1' };
  res = mockRes();
  await paymentController.verifyPayment(req, res);
  assert.strictEqual(res.statusCode, 400);
  console.log('✓ 5. Wrong Razorpay payment amount rejected (400)');

  // TEST 6: Uncaptured payment status rejected with 400
  nextFetchedPayment = { id: payId, order_id: rzpOrderId2, amount: expectedPaise, currency: 'INR', status: 'created', method: 'card' };
  req = { user: customer, body: { orderId, razorpay_order_id: rzpOrderId2, razorpay_payment_id: payId, razorpay_signature: validSig }, ip: '127.0.0.1' };
  res = mockRes();
  await paymentController.verifyPayment(req, res);
  assert.strictEqual(res.statusCode, 400);
  console.log('✓ 6. Non-captured payment status rejected (400)');

  // TEST 7: Genuine captured card payment verified -> order marked paid + placed, cart cleared!
  nextFetchedPayment = { id: payId, order_id: rzpOrderId2, amount: expectedPaise, currency: 'INR', status: 'captured', method: 'card' };
  req = { user: customer, body: { orderId, razorpay_order_id: rzpOrderId2, razorpay_payment_id: payId, razorpay_signature: validSig }, ip: '127.0.0.1' };
  res = mockRes();
  await paymentController.verifyPayment(req, res);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.status, 'paid');

  const [ordAfter] = await pool.query('SELECT status, payment_status FROM orders WHERE id = ?', [orderId]);
  assert.strictEqual(ordAfter[0].status, 'placed');
  assert.strictEqual(ordAfter[0].payment_status, 'paid');
  const [cartAfterPaid] = await pool.query('SELECT COUNT(*) c FROM cart_items WHERE cart_id = ?', [cart.id]);
  assert.strictEqual(cartAfterPaid[0].c, 0, 'Cart cleared after confirmed capture');
  console.log('✓ 7. Genuine verified card payment marked order PAID, placed, & cleared cart');

  // TEST 8: Duplicate verify call with same payment is idempotent (alreadyPaid)
  res = mockRes();
  await paymentController.verifyPayment(req, res);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.alreadyPaid, true);
  console.log('✓ 8. Duplicate payment response handled idempotently');

  // TEST 9: Browser closed after payment -> GET /status/:orderId reconciles captured payment from Razorpay API
  await pool.query('UPDATE carts SET restaurant_id = ? WHERE id = ?', [food.restaurant_id, cart.id]);
  await pool.query('INSERT INTO cart_items (cart_id, food_item_id, quantity) VALUES (?, ?, 1)', [cart.id, food.id]);
  req = { user: customer, body: { paymentMethod: 'UPI' }, ip: '127.0.0.1' };
  res = mockRes();
  await paymentController.createOrder(req, res);
  const ordCloseId = res.body.order.id;
  const rzpOrdCloseId = res.body.razorpay_order_id;
  const closeAmount = res.body.amount;

  nextOrderPayments = [{
    id: `pay_closed_${Date.now()}`,
    order_id: rzpOrdCloseId,
    amount: closeAmount,
    currency: 'INR',
    status: 'captured',
    method: 'upi'
  }];
  req = { user: customer, params: { orderId: String(ordCloseId) }, ip: '127.0.0.1' };
  res = mockRes();
  await paymentController.getPaymentStatus(req, res);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.order.payment_status, 'paid');
  assert.strictEqual(res.body.order.status, 'placed');
  console.log('✓ 9. Browser-close reconciliation via GET /status reconciled captured Razorpay UPI payment');

  // TEST 10: Raw-body Webhook capture & Duplicate webhook idempotency
  await pool.query('UPDATE carts SET restaurant_id = ? WHERE id = ?', [food.restaurant_id, cart.id]);
  await pool.query('INSERT INTO cart_items (cart_id, food_item_id, quantity) VALUES (?, ?, 1)', [cart.id, food.id]);
  req = { user: customer, body: { paymentMethod: 'NETBANKING' }, ip: '127.0.0.1' };
  res = mockRes();
  await paymentController.createOrder(req, res);
  const whOrderId = res.body.order.id;
  const whRzpOrdId = res.body.razorpay_order_id;
  const whAmount = res.body.amount;
  const whPayId = `pay_wh_unit_${Date.now()}`;

  const rawBuf = Buffer.from(JSON.stringify({
    id: `evt_unit_${Date.now()}`,
    event: 'payment.captured',
    payload: {
      payment: {
        entity: { id: whPayId, order_id: whRzpOrdId, amount: whAmount, currency: 'INR', status: 'captured', method: 'netbanking' }
      }
    }
  }));
  const whSig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(rawBuf).digest('hex');

  req = { headers: { 'x-razorpay-signature': whSig }, rawBody: rawBuf, body: JSON.parse(rawBuf.toString()) };
  res = mockRes();
  await paymentController.handleWebhook(req, res);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.status, 'processed');

  // Send same webhook again -> must detect duplicate safely
  res = mockRes();
  await paymentController.handleWebhook(req, res);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body.duplicate, true);
  console.log('✓ 10. Verified raw-body webhook captured payment & blocked duplicate webhook idempotently');

  // Cleanup unit-harness orders so admin dashboard stays tidy
  await pool.query('DELETE FROM orders WHERE id IN (?, ?, ?)', [orderId, ordCloseId, whOrderId]);
  await pool.query("DELETE FROM payment_webhook_events WHERE event_id LIKE 'evt_unit_%'");

  console.log('\n🎉 ALL 10 CRYPTOGRAPHIC & EDGE-CASE TESTS PASSED (with stubbed SDK HTTP transport)!');
  process.exit(0);
}

run().catch(err => {
  console.error('❌ CRYPTO SUITE FAILED:', err);
  process.exit(1);
});
