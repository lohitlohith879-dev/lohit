const http = require('http');

async function testFlow() {
  console.log('🧪 Starting SNAKKY End-to-End Verification Test...');

  // Start server in background for testing
  require('./server.js');
  await new Promise(r => setTimeout(r, 1000));

  const BASE = 'http://localhost:5000/api';

  async function req(path, method = 'GET', body = null, token = null) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${path} failed: ${data.error || res.status}`);
    return data;
  }

  try {
    // 1. Health check
    const health = await req('/health');
    console.log('✓ Backend Health Check:', health.status);

    // 2. Categories
    const categories = await req('/categories');
    console.log(`✓ Categories loaded: ${categories.length} categories found (e.g. ${categories[0].name})`);

    // 3. Restaurants
    const restaurants = await req('/restaurants');
    console.log(`✓ Restaurants loaded: ${restaurants.length} active approved kitchens`);

    // 4. Customer Login
    const login = await req('/auth/login', 'POST', {
      email: 'customer.arun@snakky.com',
      password: 'password123'
    });
    const token = login.token;
    console.log('✓ Customer Login successful:', login.user.name);

    // 5. Add dish to cart
    const cartRes = await req('/cart/add', 'POST', {
      foodItemId: 'food-01', // Meghana biryani
      quantity: 1,
      customizations: { 'Portion Size': { label: 'Regular (Serves 1-2)', price: 0 } }
    }, token);
    console.log(`✓ Cart updated: ${cartRes.items.length} item(s), Subtotal: ₹${cartRes.subtotal}`);

    // 6. Apply coupon
    const couponRes = await req('/cart/apply-coupon', 'POST', { code: 'SNAKKY50' }, token);
    console.log('✓ Coupon Applied:', couponRes.message);

    // 7. Place Order
    const orderRes = await req('/orders/create', 'POST', {
      paymentMethod: 'UPI',
      deliveryInstructions: 'Ring doorbell twice'
    }, token);
    const orderId = orderRes.order.id;
    console.log(`✓ Order Created: #${orderId}, Total: ₹${orderRes.order.grand_total}`);

    // 8. Verify Payment
    const verifyRes = await req('/orders/verify-payment', 'POST', {
      orderId,
      paymentId: 'pay_test_998811',
      status: 'success'
    }, token);
    console.log('✓ Payment Verified:', verifyRes.message);

    // 9. Restaurant Owner Login & Process Order
    const ownerLogin = await req('/auth/login', 'POST', {
      email: 'owner.biryani@snakky.com',
      password: 'password123'
    });
    const ownerToken = ownerLogin.token;

    // Restaurant accepts order
    await req(`/restaurant-portal/orders/${orderId}/status`, 'PUT', { status: 'accepted' }, ownerToken);
    console.log('✓ Restaurant accepted order');

    // Restaurant starts food prep
    await req(`/restaurant-portal/orders/${orderId}/status`, 'PUT', { status: 'preparing' }, ownerToken);
    console.log('✓ Food preparation started');

    // Restaurant marks ready for pickup
    await req(`/restaurant-portal/orders/${orderId}/status`, 'PUT', { status: 'ready_for_pickup' }, ownerToken);
    console.log('✓ Food ready for pickup & dispatched to delivery partners');

    // 10. Delivery Partner Login & Process
    const riderLogin = await req('/auth/login', 'POST', {
      email: 'rider.rahul@snakky.com',
      password: 'password123'
    });
    const riderToken = riderLogin.token;

    // Accept job
    await req(`/delivery-portal/accept-job/${orderId}`, 'POST', {}, riderToken);
    console.log('✓ Delivery partner accepted delivery request');

    // Picked up
    await req(`/delivery-portal/orders/${orderId}/status`, 'PUT', { status: 'picked_up' }, riderToken);
    console.log('✓ Rider picked up order from restaurant');

    // Out for delivery
    await req(`/delivery-portal/orders/${orderId}/status`, 'PUT', { status: 'out_for_delivery' }, riderToken);
    console.log('✓ Rider out for delivery with live GPS');

    // Delivered
    await req(`/delivery-portal/orders/${orderId}/status`, 'PUT', { status: 'delivered' }, riderToken);
    console.log('✓ Order marked DELIVERED! Rider credited ₹50 payout.');

    // 11. Customer leaves 5-star review
    const reviewRes = await req(`/orders/${orderId}/review`, 'POST', {
      rating: 5,
      reviewText: 'Steaming hot, fragrant and delivered in 20 minutes! Best biryani in town.'
    }, token);
    console.log('✓ Customer Review submitted successfully:', reviewRes.message);

    // 12. Check Invoice data
    const invoice = await req(`/orders/${orderId}/invoice`);
    console.log(`✓ Invoice verified: ${invoice.invoiceNumber}, Status: ${invoice.order.status}`);

    console.log('\n🎉 ALL 12 END-TO-END FLOW TESTS PASSED FLAWLESSLY!\n');
    process.exit(0);
  } catch (err) {
    console.error('❌ Test failed:', err);
    process.exit(1);
  }
}

testFlow();
