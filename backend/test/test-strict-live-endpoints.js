/**
 * Live HTTP verification against running Express + MySQL backend (http://localhost:5000).
 * Validates real COD workflow, strict rejection of fake online bypasses,
 * placeholder credential rejection, Manual PhonePe QR queue, and Customer/Admin endpoints.
 */
const assert = require('assert');

const BASE_URL = 'http://localhost:5000';

async function run() {
  console.log('====================================================================');
  console.log('🔒 SNAKKY LIVE SERVER STRICT SECURITY & COD SEPARATION TEST SUITE');
  console.log('====================================================================');

  // 1. Auth Customer & Admin
  const custEmail = `live_test_${Date.now()}@snakky.com`;
  const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Live Tester', email: custEmail, phone: '9876500111', password: 'Password@123' })
  });
  const regData = await regRes.json();
  assert(regData.success && regData.token, 'Customer register failed');
  const custToken = regData.token;

  const adminRes = await fetch(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@snakky.com', password: 'admin123' })
  });
  const adminData = await adminRes.json();
  assert(adminData.success && adminData.token, 'Admin login failed');
  const adminToken = adminData.token;
  console.log('✓ 1. Authenticated Customer & Super Admin');

  // 2. Fetch food item & add to cart
  const foodRes = await fetch(`${BASE_URL}/api/food/recommended`);
  const foods = await foodRes.json();
  const foodId = foods[0].id;

  await fetch(`${BASE_URL}/api/cart/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${custToken}` },
    body: JSON.stringify({ food_id: foodId, quantity: 1 })
  });
  console.log('✓ 2. Added dish to cart');

  // 3. Ensure POST /api/orders/create REJECTS online payment methods (UPI/CARD/RAZORPAY)
  for (const onlineMethod of ['UPI', 'CARD', 'RAZORPAY']) {
    const bypassRes = await fetch(`${BASE_URL}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${custToken}` },
      body: JSON.stringify({ paymentMethod: onlineMethod })
    });
    assert.strictEqual(bypassRes.status, 400, `Expected 400 when bypassing with ${onlineMethod}`);
  }
  console.log('✓ 3. Blocked /api/orders/create from creating COD-style orders for UPI/CARD/RAZORPAY');

  // 4. Verify POST /api/payments/create-order rejects placeholder .env keys with 503 (never mocks success)
  const createPayRes = await fetch(`${BASE_URL}/api/payments/create-order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${custToken}` },
    body: JSON.stringify({ paymentMethod: 'CARD' })
  });
  const createPayData = await createPayRes.json();
  assert.strictEqual(createPayRes.status, 503, 'Expected 503 for placeholder Razorpay keys');
  assert.strictEqual(createPayData.code, 'RAZORPAY_NOT_CONFIGURED');
  console.log('✓ 4. Verified placeholder Razorpay credentials are NOT treated as valid (503 RAZORPAY_NOT_CONFIGURED)');

  // 5. Verify Cart is STILL preserved after rejected online payment attempt
  const cartCheckRes = await fetch(`${BASE_URL}/api/cart`, {
    headers: { 'Authorization': `Bearer ${custToken}` }
  });
  const cartCheck = await cartCheckRes.json();
  assert(cartCheck.items.length === 1, 'Expected cart to remain preserved after failed/unconfigured online init');
  console.log('✓ 5. Verified customer cart preserved after blocked/failed payment init');

  // 6. Test independent COD workflow
  const codRes = await fetch(`${BASE_URL}/api/orders/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${custToken}` },
    body: JSON.stringify({ paymentMethod: 'COD', deliveryInstructions: 'Ring bell twice' })
  });
  const codData = await codRes.json();
  assert.strictEqual(codRes.status, 201);
  assert.strictEqual(codData.order.payment_method, 'COD');
  assert.strictEqual(codData.order.payment_status, 'pending');
  assert.strictEqual(codData.order.status, 'placed');
  console.log('✓ 6. Verified Cash on Delivery works independently:', codData.order.order_number);

  // 7. Verify Admin & Customer dashboards reflect COD – PAYMENT PENDING & verification_status
  const custOrdersRes = await fetch(`${BASE_URL}/api/orders`, {
    headers: { 'Authorization': `Bearer ${custToken}` }
  });
  const custOrders = await custOrdersRes.json();
  assert.strictEqual(custOrders[0].verification_status, 'cod_pending');

  const adminPayRes = await fetch(`${BASE_URL}/api/admin/payments`, {
    headers: { 'Authorization': `Bearer ${adminToken}` }
  });
  const adminPayData = await adminPayRes.json();
  assert(typeof adminPayData.metrics.cod_count === 'number' && adminPayData.metrics.cod_count >= 1);
  console.log('✓ 7. Verified Customer Dashboard & Admin Payments reflect real database COD telemetry');

  // 8. Verify Direct PhonePe QR Manual UPI submission flow still works & stays pending_verification
  await fetch(`${BASE_URL}/api/cart/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${custToken}` },
    body: JSON.stringify({ food_id: foodId, quantity: 1 })
  });
  const qrRes = await fetch(`${BASE_URL}/api/payments/manual-submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${custToken}` },
    body: JSON.stringify({ utrReference: '412345678901' })
  });
  const qrData = await qrRes.json();
  assert.strictEqual(qrRes.status, 201);
  assert.strictEqual(qrData.status, 'pending_verification');
  console.log('✓ 8. Verified Direct PhonePe QR (8123670980-2@ibl) submission stays pending_verification');

  // 9. Verify delivery confirmation marks COD order as paid cleanly
  const delivRes = await fetch(`${BASE_URL}/api/admin/orders/${codData.order.id}/status`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ status: 'delivered' })
  });
  assert.strictEqual(delivRes.status, 200);
  const statusCheckRes = await fetch(`${BASE_URL}/api/payments/status/${codData.order.id}`, {
    headers: { 'Authorization': `Bearer ${custToken}` }
  });
  const statusCheck = await statusCheckRes.json();
  assert.strictEqual(statusCheck.order.payment_status, 'paid');
  console.log('✓ 9. Verified COD delivery marks payment_status = paid safely');

  console.log('\n🎉 ALL LIVE SERVER SECURITY & COD SEPARATION CHECKS PASSED!');
}

run().catch(err => {
  console.error('❌ LIVE TEST FAILED:', err);
  process.exit(1);
});
