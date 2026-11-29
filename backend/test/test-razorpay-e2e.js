const crypto = require('crypto');

const BASE_URL = 'http://localhost:5000';
const SECRET = 'REPLACE_ME_SECRET';

async function run() {
  console.log('--- 1. Testing GET /api/platform/settings ---');
  const settingsRes = await fetch(`${BASE_URL}/api/platform/settings`);
  const settings = await settingsRes.json();
  console.log('Platform Settings Response:', JSON.stringify(settings, null, 2));

  if (!settings.success) {
    throw new Error('Failed to fetch platform settings');
  }
  console.log(`UPI Enabled: ${settings.upi_enabled}`);
  console.log(`UPI ID: ${settings.upi_id}`);
  console.log(`UPI Merchant: ${settings.upi_merchant_name}`);
  console.log(`Razorpay Key ID: ${settings.razorpay_key_id}`);

  console.log('\n--- 2. Customer Authentication ---');
  let token;
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'customer@snakky.com',
      password: 'Customer@123'
    })
  });
  const loginData = await loginRes.json();
  if (loginData.success && loginData.token) {
    token = loginData.token;
    console.log('Customer logged in successfully:', loginData.user.email);
  } else {
    // Try registering if doesn't exist
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Razorpay Test User',
        email: `test_rzp_${Date.now()}@snakky.com`,
        phone: '9876543210',
        password: 'Password@123'
      })
    });
    const regData = await regRes.json();
    if (!regData.success || !regData.token) {
      throw new Error('Failed to authenticate or register test customer: ' + JSON.stringify(regData));
    }
    token = regData.token;
    console.log('Test customer registered:', regData.user.email);
  }

  console.log('\n--- 3. Adding Item to Cart & Creating Order ---');
  // Find a valid food item
  const foodRes = await fetch(`${BASE_URL}/api/food/recommended`);
  const foodList = await foodRes.json();
  const testFood = (Array.isArray(foodList) && foodList.length > 0) ? foodList[0] : null;

  let foodId = testFood ? testFood.id : 1;
  console.log(`Using Food Item ID: ${foodId} ("${testFood ? testFood.name : 'Default'}")`);

  // First add item to cart
  const cartRes = await fetch(`${BASE_URL}/api/cart/add`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ food_id: foodId, quantity: 2 })
  });
  const cartData = await cartRes.json();
  console.log('Cart add response:', cartData.success ? 'Success' : cartData);

  const orderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      delivery_address: '123 Test Street, Bengaluru, Karnataka 560038',
      payment_method: 'UPI',
      special_instructions: 'Leave at front door'
    })
  });
  const orderData = await orderRes.json();
  console.log('Order creation result:', {
    success: orderData.success,
    orderNumber: orderData.order?.order_number,
    grandTotal: orderData.order?.grand_total,
    razorpayOrder: orderData.razorpayOrder
  });

  if (!orderData.success || !orderData.order) {
    throw new Error('Order creation failed: ' + JSON.stringify(orderData));
  }

  const orderNumber = orderData.order.order_number;
  const orderId = orderData.order.id;
  const rzpOrderId = orderData.razorpayOrder?.id || `order_sim_${Date.now()}`;
  const rzpPaymentId = `pay_sim_${Date.now()}`;

  console.log(`Created Order #${orderNumber} (ID: ${orderId}), Razorpay Order ID: ${rzpOrderId}`);

  console.log('\n--- 4. Testing Forged Razorpay Signature (Expect 400 Bad Request) ---');
  const fakeSig = 'fake_forged_signature_1234567890abcdef';
  const forgedVerifyRes = await fetch(`${BASE_URL}/api/orders/verify-payment`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      orderId: orderNumber,
      razorpay_order_id: rzpOrderId,
      razorpay_payment_id: rzpPaymentId,
      razorpay_signature: fakeSig,
      status: 'failed'
    })
  });
  const forgedResult = await forgedVerifyRes.json();
  console.log(`Forged signature verification response status: ${forgedVerifyRes.status}`);
  console.log('Forged response body:', forgedResult);

  if (forgedVerifyRes.status !== 400 || forgedResult.success) {
    throw new Error('Security flaw! Forged signature was unexpectedly accepted!');
  }
  console.log('✓ Successfully rejected forged cryptographic signature!');

  console.log('\n--- 5. Testing Authentic HMAC-SHA256 Signature Verification ---');
  // Formula: hmac_sha256(razorpay_order_id + "|" + razorpay_payment_id, secret)
  const authenticSig = crypto
    .createHmac('sha256', SECRET)
    .update(`${rzpOrderId}|${rzpPaymentId}`)
    .digest('hex');

  console.log(`Payload: ${rzpOrderId}|${rzpPaymentId}`);
  console.log(`Generated HMAC-SHA256: ${authenticSig}`);

  const authenticVerifyRes = await fetch(`${BASE_URL}/api/orders/verify-payment`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      orderId: orderNumber,
      razorpay_order_id: rzpOrderId,
      razorpay_payment_id: rzpPaymentId,
      razorpay_signature: authenticSig
    })
  });
  const authenticResult = await authenticVerifyRes.json();
  console.log(`Authentic signature verification response status: ${authenticVerifyRes.status}`);
  console.log('Authentic response body:', authenticResult);

  if (authenticVerifyRes.status !== 200 || !authenticResult.success || authenticResult.status !== 'paid') {
    throw new Error('Authentic signature verification failed: ' + JSON.stringify(authenticResult));
  }
  console.log('✓ Authentic Razorpay HMAC-SHA256 payment verified and confirmed successfully!');

  console.log('\n--- 6. Verifying Order Status in Database ---');
  const getOrderRes = await fetch(`${BASE_URL}/api/orders/${orderNumber}`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const getOrderData = await getOrderRes.json();
  const fetchedOrder = getOrderData.order || getOrderData.data;
  console.log('Order status from API:', {
    order_number: fetchedOrder?.order_number,
    payment_status: fetchedOrder?.payment_status,
    status: fetchedOrder?.status
  });

  if (fetchedOrder?.payment_status !== 'paid') {
    throw new Error(`Expected payment_status to be "paid", but got "${fetchedOrder?.payment_status}"`);
  }
  console.log('✓ Database confirmed: payment_status is "paid"!');

  console.log('\n=============================================');
  console.log('🎉 ALL RAZORPAY & UPI CONTROL VERIFICATION TESTS PASSED!');
  console.log('=============================================');
}

run().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
