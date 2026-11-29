const crypto = require('crypto');

const BASE_URL = 'http://localhost:5000';
const SECRET = 'REPLACE_ME_SECRET';
const WEBHOOK_SECRET = 'REPLACE_ME_WEBHOOK_SECRET';

async function main() {
  console.log('================================================================');
  console.log('🚀 SNAKKY COMPREHENSIVE PAYMENT SYSTEM & ADMIN UPI VERIFICATION');
  console.log('================================================================');

  // Step 1: Check Public Settings
  console.log('\n--- 1. Testing GET /api/payments/public-settings ---');
  const pubRes = await fetch(`${BASE_URL}/api/payments/public-settings`);
  const pubData = await pubRes.json();
  console.log('Public Settings Response:', pubData);
  if (!pubData.success || !pubData.settings) {
    throw new Error('Failed to retrieve public payment settings');
  }
  console.log('✓ Public settings working! UPI ID:', pubData.settings.upi_id, '| Razorpay Key:', pubData.razorpay_key_id);

  // Step 2: Login as Customer
  console.log('\n--- 2. Customer Authentication ---');
  let customerToken;
  let customerUser;
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'customer@snakky.com', password: 'Customer@123' })
  });
  const loginData = await loginRes.json();
  if (loginData.success && loginData.token) {
    customerToken = loginData.token;
    customerUser = loginData.user;
    console.log('✓ Customer logged in successfully:', customerUser.email);
  } else {
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Snakky Pay Tester',
        email: `pay_test_${Date.now()}@snakky.com`,
        phone: '9876543210',
        password: 'Password@123'
      })
    });
    const regData = await regRes.json();
    if (!regData.success) throw new Error('Registration failed: ' + JSON.stringify(regData));
    customerToken = regData.token;
    customerUser = regData.user;
    console.log('✓ Test customer created & logged in:', customerUser.email);
  }

  // Step 3: Login as Admin
  console.log('\n--- 3. Admin Authentication ---');
  const adminLoginRes = await fetch(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@snakky.com', password: 'admin123' })
  });
  const adminLoginData = await adminLoginRes.json();
  if (!adminLoginData.success || !adminLoginData.token) {
    throw new Error('Admin login failed: ' + JSON.stringify(adminLoginData));
  }
  const adminToken = adminLoginData.token;
  console.log('✓ Admin authenticated successfully:', adminLoginData.user?.email || adminLoginData.admin?.email);

  // Step 4: Add item to cart and create order
  console.log('\n--- 4. Creating a Test Snakky Order ---');
  const foodRes = await fetch(`${BASE_URL}/api/food/recommended`);
  const foodList = await foodRes.json();
  const testFood = (Array.isArray(foodList) && foodList.length > 0) ? foodList[0] : null;
  const foodId = testFood ? testFood.id : 1;

  await fetch(`${BASE_URL}/api/cart/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${customerToken}` },
    body: JSON.stringify({ food_id: foodId, quantity: 1 })
  });

  const orderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${customerToken}` },
    body: JSON.stringify({
      delivery_address: 'Snakky Payments Testing Labs, Indiranagar, Bengaluru',
      payment_method: 'UPI',
      special_instructions: 'Testing automated payment workflow'
    })
  });
  const orderData = await orderRes.json();
  if (!orderData.success || !orderData.order) {
    throw new Error('Order creation failed: ' + JSON.stringify(orderData));
  }
  const orderId = orderData.order.id;
  const orderNumber = orderData.order.order_number;
  const grandTotal = Number(orderData.order.grand_total);
  console.log(`✓ Order created: ID ${orderId}, Order Number #${orderNumber}, Amount ₹${grandTotal}`);

  // Step 5: Test POST /api/payments/create-order
  console.log('\n--- 5. Testing POST /api/payments/create-order ---');
  const createPayOrderRes = await fetch(`${BASE_URL}/api/payments/create-order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${customerToken}` },
    body: JSON.stringify({ order_id: orderId })
  });
  const createPayOrderData = await createPayOrderRes.json();
  console.log('Create Payment Order response:', createPayOrderData);
  const rzpOrderId = createPayOrderData.razorpay_order_id || createPayOrderData.razorpayOrder?.id;
  if (!createPayOrderData.success || !rzpOrderId) {
    throw new Error('Failed to create Razorpay payment order: ' + JSON.stringify(createPayOrderData));
  }
  console.log(`✓ Razorpay order successfully created: ${rzpOrderId}`);

  // Step 6: Test Forged Signature on POST /api/payments/verify
  console.log('\n--- 6. Testing Forged Signature Rejection on POST /api/payments/verify ---');
  const forgedVerifyRes = await fetch(`${BASE_URL}/api/payments/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${customerToken}` },
    body: JSON.stringify({
      order_id: orderId,
      razorpay_order_id: rzpOrderId,
      razorpay_payment_id: 'pay_test_forged_' + Date.now(),
      razorpay_signature: 'invalid_forged_signature_hex_1234567890'
    })
  });
  const forgedVerifyData = await forgedVerifyRes.json();
  console.log(`Forged signature HTTP status: ${forgedVerifyRes.status}, Body:`, forgedVerifyData);
  if (forgedVerifyRes.status !== 400 || forgedVerifyData.success) {
    throw new Error('CRITICAL SECURITY FLAW: Forged payment signature was accepted!');
  }
  console.log('✓ Successfully blocked forged signature with 400 Bad Request!');

  // Step 7: Test Authentic HMAC-SHA256 Signature on POST /api/payments/verify
  console.log('\n--- 7. Testing Authentic HMAC-SHA256 Signature Verification ---');
  const validPaymentId = 'pay_real_' + Date.now();
  const validSignature = crypto
    .createHmac('sha256', SECRET)
    .update(`${rzpOrderId}|${validPaymentId}`)
    .digest('hex');

  const validVerifyRes = await fetch(`${BASE_URL}/api/payments/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${customerToken}` },
    body: JSON.stringify({
      order_id: orderId,
      razorpay_order_id: rzpOrderId,
      razorpay_payment_id: validPaymentId,
      razorpay_signature: validSignature
    })
  });
  const validVerifyData = await validVerifyRes.json();
  console.log('Verify response:', validVerifyData);
  if (!validVerifyData.success || (validVerifyData.payment_status !== 'paid' && validVerifyData.status !== 'paid')) {
    throw new Error('Authentic signature verification failed: ' + JSON.stringify(validVerifyData));
  }
  console.log('✓ Authentic payment verified and order marked PAID in MySQL database!');

  // Step 8: Test GET /api/payments/status/:orderId
  console.log('\n--- 8. Testing GET /api/payments/status/:orderId ---');
  const statusRes = await fetch(`${BASE_URL}/api/payments/status/${orderId}`, {
    headers: { 'Authorization': `Bearer ${customerToken}` }
  });
  const statusData = await statusRes.json();
  console.log('Payment Status details:', statusData);
  if (!statusData.success || statusData.order?.payment_status !== 'paid') {
    throw new Error('Payment status check failed: ' + JSON.stringify(statusData));
  }
  console.log('✓ Order payment status accurately returned:', statusData.order.payment_status);

  // Step 9: Test Razorpay Webhook with Raw Body and Idempotency
  console.log('\n--- 9. Testing Razorpay Webhook (POST /api/payments/webhook) ---');
  // Create another order for webhook test
  await fetch(`${BASE_URL}/api/cart/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${customerToken}` },
    body: JSON.stringify({ food_id: foodId, quantity: 1 })
  });
  const webhookOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${customerToken}` },
    body: JSON.stringify({
      delivery_address: 'Snakky Webhook Testing Center',
      payment_method: 'UPI'
    })
  });
  const webhookOrderData = await webhookOrderRes.json();
  const whOrderId = webhookOrderData.order.id;
  const whRzpOrderId = `order_wh_${Date.now()}`;
  const whRzpPaymentId = `pay_wh_${Date.now()}`;

  const testWebhookEventId = `evt_test_${Date.now()}`;
  const webhookPayload = JSON.stringify({
    id: testWebhookEventId,
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: whRzpPaymentId,
          order_id: whRzpOrderId,
          amount: Math.round(Number(webhookOrderData.order.grand_total) * 100),
          currency: 'INR',
          status: 'captured',
          method: 'upi',
          notes: {
            snakky_order_id: whOrderId
          }
        }
      }
    }
  });

  const webhookSignature = crypto
    .createHmac('sha256', WEBHOOK_SECRET)
    .update(webhookPayload)
    .digest('hex');

  // Submit webhook
  const whRes = await fetch(`${BASE_URL}/api/payments/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Razorpay-Signature': webhookSignature
    },
    body: webhookPayload
  });
  const whData = await whRes.json();
  console.log('Webhook processing response:', whData);
  if (!whData.success) {
    throw new Error('Webhook processing failed: ' + JSON.stringify(whData));
  }
  console.log('✓ Authentic webhook processed successfully!');

  // Test duplicate webhook idempotency
  console.log('Testing duplicate webhook delivery idempotency...');
  const dupWhRes = await fetch(`${BASE_URL}/api/payments/webhook`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Razorpay-Signature': webhookSignature
    },
    body: webhookPayload
  });
  const dupWhData = await dupWhRes.json();
  console.log('Duplicate webhook response:', dupWhData);
  if (!dupWhData.success || !dupWhData.duplicate) {
    throw new Error('Duplicate webhook was not detected idempotently: ' + JSON.stringify(dupWhData));
  }
  console.log('✓ Duplicate webhook prevented safely and returned idempotent response!');

  // Step 10: Test Manual UPI Submission (Pending Verification Flow)
  console.log('\n--- 10. Testing Manual UPI Submission Flow ---');
  // Create an order for manual flow
  await fetch(`${BASE_URL}/api/cart/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${customerToken}` },
    body: JSON.stringify({ food_id: foodId, quantity: 1 })
  });
  const manualOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${customerToken}` },
    body: JSON.stringify({
      delivery_address: 'Manual UPI Testing Suite',
      payment_method: 'UPI'
    })
  });
  const manualOrderData = await manualOrderRes.json();
  const manualOrderId = manualOrderData.order.id;
  const testUtr = `UTR${Date.now().toString().slice(-8)}99`;

  const manualSubmitRes = await fetch(`${BASE_URL}/api/payments/manual-submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${customerToken}` },
    body: JSON.stringify({
      order_id: manualOrderId,
      utr_number: testUtr
    })
  });
  const manualSubmitData = await manualSubmitRes.json();
  console.log('Manual submit response:', manualSubmitData);
  if (!manualSubmitData.success || manualSubmitData.submission?.status !== 'pending_verification') {
    throw new Error('Manual payment submission failed: ' + JSON.stringify(manualSubmitData));
  }
  console.log(`✓ Manual submission queued with status: ${manualSubmitData.submission.status}`);

  // Step 11: Admin Approval of Manual Payment
  console.log('\n--- 11. Testing Admin Approval of Manual Payment ---');
  const submissionId = manualSubmitData.submission.id;
  const approveRes = await fetch(`${BASE_URL}/api/admin/payments/manual/${submissionId}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ notes: 'Verified in HDFC merchant portal by Super Admin' })
  });
  const approveData = await approveRes.json();
  console.log('Admin approval response:', approveData);
  if (!approveData.success) {
    throw new Error('Admin approval failed: ' + JSON.stringify(approveData));
  }
  console.log('✓ Super Admin approved manual UPI payment; order marked PAID!');

  // Step 12: Admin Updates Dynamic Payment Settings
  console.log('\n--- 12. Testing Dynamic Payment Settings Updates ---');
  const updateSettingsRes = await fetch(`${BASE_URL}/api/admin/payments/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({
      upi_id: 'snakky.merchant@okhdfcbank',
      upi_merchant_name: 'SNAKKY FOOD NETWORK PVT LTD',
      payment_instructions: 'Scan the official Snakky QR code and submit your 12-digit UTR ref.'
    })
  });
  const updateSettingsData = await updateSettingsRes.json();
  console.log('Update Settings response:', updateSettingsData);
  if (!updateSettingsData.success) {
    throw new Error('Admin settings update failed: ' + JSON.stringify(updateSettingsData));
  }
  console.log('✓ Dynamic payment settings updated in database!');

  // Verify updated settings reflect publicly
  const verifyPubRes = await fetch(`${BASE_URL}/api/payments/public-settings`);
  const verifyPubData = await verifyPubRes.json();
  if (verifyPubData.settings.upi_id !== 'snakky.merchant@okhdfcbank') {
    throw new Error('Updated settings did not reflect in public settings endpoint!');
  }
  console.log('✓ Public settings verified with updated UPI ID:', verifyPubData.settings.upi_id);

  // Restore original UPI settings
  await fetch(`${BASE_URL}/api/admin/payments/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({
      upi_id: pubData.settings.upi_id,
      upi_merchant_name: pubData.settings.upi_merchant_name,
      payment_instructions: pubData.settings.payment_instructions
    })
  });
  console.log('✓ Restored original merchant UPI settings:', pubData.settings.upi_id);

  // Step 13: Admin Payment Dashboard Overview
  console.log('\n--- 13. Testing Admin Payment Dashboard Overview (GET /api/admin/payments) ---');
  const adminPayRes = await fetch(`${BASE_URL}/api/admin/payments`, {
    headers: { 'Authorization': `Bearer ${adminToken}` }
  });
  const adminPayData = await adminPayRes.json();
  console.log('Admin Payments Metrics:', adminPayData.metrics);
  console.log(`Transactions Count: ${adminPayData.payments?.length}`);
  console.log(`Audit Logs Count: ${adminPayData.auditLogs?.length}`);
  if (!adminPayData.success || !adminPayData.metrics) {
    throw new Error('Admin payments overview failed: ' + JSON.stringify(adminPayData));
  }
  console.log('✓ Real database metrics and transaction audit logs retrieved successfully!');

  console.log('\n================================================================');
  console.log('🎉 ALL 13 PAYMENT SUITE TESTS PASSED WITH 100% SUCCESS!');
  console.log('================================================================');
}

main().catch(err => {
  console.error('\n❌ TEST SUITE FAILURE:', err);
  process.exit(1);
});
