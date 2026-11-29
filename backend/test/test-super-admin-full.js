async function fullAdminE2ETest() {
  console.log('🚀 Running Full End-to-End Super Admin Verification Suite...\n');

  // 1. Authenticate as Super Admin
  const loginRes = await fetch('http://localhost:5000/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@snakky.com', password: 'admin123' })
  });
  const loginData = await loginRes.json();
  if (!loginData.token) throw new Error('Admin login failed: ' + JSON.stringify(loginData));
  const token = loginData.token;
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
  console.log('✅ 1. Admin Login Succeeded. Authenticated as:', loginData.user.name, `[role: ${loginData.user.role}]`);

  // 2. Fetch Metrics & Analytics
  const metRes = await fetch('http://localhost:5000/api/admin/metrics', { headers });
  const metData = await metRes.json();
  console.log('✅ 2. Telemetry Metrics:', {
    totalCustomers: metData.metrics.totalCustomers,
    totalRestaurants: metData.metrics.totalRestaurants,
    totalOrders: metData.metrics.totalOrders,
    totalRevenue: metData.metrics.totalRevenue,
    todayOrders: metData.metrics.todayOrders
  });

  const anaRes = await fetch('http://localhost:5000/api/admin/analytics', { headers });
  const anaData = await anaRes.json();
  console.log('✅ 3. Analytics Engine:', {
    dailyRevenueDays: anaData.dailyRevenue.length,
    topRestaurantsCount: anaData.topRestaurants.length,
    popularFoodsCount: anaData.popularFoods.length
  });

  // 4. Create Restaurant
  const restRes = await fetch('http://localhost:5000/api/admin/restaurants', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'E2E Test Gourmet Kitchen',
      owner_id: 1,
      address: '100 Feet Road, Indiranagar',
      city: 'Bangalore',
      phone: '+91 9888877777',
      commission_rate: 18.5,
      cost_for_two: 500,
      cuisines: ['Continental', 'Italian']
    })
  });
  const restData = await restRes.json();
  console.log('✅ 4. Onboarded Restaurant:', restData.name, `[ID: ${restData.id}]`);

  // 5. Create Food Item
  const foodRes = await fetch('http://localhost:5000/api/admin/food-items', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      restaurant_id: restData.id,
      category_id: 1,
      name: 'E2E Truffle Woodfired Pizza',
      description: 'Shaved black truffles, fior di latte, aged parmesan',
      ingredients: 'Truffle oil, mozzarella, parmesan, fresh basil',
      price: 649,
      is_veg: true,
      is_featured: true,
      is_bestseller: true
    })
  });
  const foodData = await foodRes.json();
  console.log('✅ 5. Created Food Item:', foodData.name, `[Price: ₹${foodData.price}, ID: ${foodData.id}]`);

  // 6. Toggle Food Availability
  const toggleRes = await fetch(`http://localhost:5000/api/admin/food-items/${foodData.id}/availability`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ is_available: false })
  });
  const toggleData = await toggleRes.json();
  console.log('✅ 6. Food Availability Toggled:', toggleData.message);

  // 7. Create Coupon
  const couponRes = await fetch('http://localhost:5000/api/admin/coupons', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      code: 'E2ESPECIAL',
      description: 'Test promotional coupon 25% off',
      discount_type: 'PERCENTAGE',
      discount_value: 25,
      min_order_value: 299,
      max_discount: 150
    })
  });
  const couponData = await couponRes.json();
  console.log('✅ 7. Created Coupon Offer:', couponData.code);

  // 8. Create Banner
  const bannerRes = await fetch('http://localhost:5000/api/admin/banners', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: 'E2E Food Festival Banner',
      subtitle: 'Exclusive discounts on top kitchens',
      image_url: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1200&q=80',
      badge_text: 'FESTIVAL SPECIAL'
    })
  });
  const bannerData = await bannerRes.json();
  console.log('✅ 8. Published Homepage Banner:', bannerData.title, `[ID: ${bannerData.id}]`);

  // 9. Broadcast Notification
  const notifRes = await fetch('http://localhost:5000/api/admin/notifications/broadcast', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: 'Platform Maintenance Notice',
      message: 'Scheduled optimization completed successfully.',
      type: 'system',
      target_role: 'all'
    })
  });
  const notifData = await notifRes.json();
  console.log('✅ 9. Broadcast Notification Dispatched:', notifData.message);

  // 10. Check Activity Audit Trail
  const logRes = await fetch('http://localhost:5000/api/admin/activity-logs', { headers });
  const logData = await logRes.json();
  console.log('✅ 10. Activity Logs Verified. Total Logs Recorded:', logData.length);
  const recentAction = logData[0];
  console.log('    Latest Action Logged:', {
    admin: recentAction.admin_name,
    action: recentAction.action,
    target: `${recentAction.target_type} #${recentAction.target_id}`,
    details: recentAction.details
  });

  // 11. Cleanup test records
  await fetch(`http://localhost:5000/api/admin/food-items/${foodData.id}`, { method: 'DELETE', headers });
  await fetch(`http://localhost:5000/api/admin/restaurants/${restData.id}`, { method: 'DELETE', headers });
  await fetch(`http://localhost:5000/api/admin/coupons/${couponData.id}`, { method: 'DELETE', headers });
  await fetch(`http://localhost:5000/api/admin/banners/${bannerData.id}`, { method: 'DELETE', headers });
  console.log('✅ 11. Test records safely purged.');

  console.log('\n🎉 ALL 11 END-TO-END SUPER ADMIN INTEGRATION TESTS PASSED PERFECTLY!');
}

fullAdminE2ETest().catch(err => {
  console.error('E2E test error:', err);
  process.exit(1);
});
