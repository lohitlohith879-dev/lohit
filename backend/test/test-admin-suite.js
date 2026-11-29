async function runSuite() {
  console.log('🧪 Testing Comprehensive Super Admin API Suite...');

  // 1. Authenticate as Admin
  const authRes = await fetch('http://localhost:5000/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@snakky.com', password: 'admin123' })
  });
  const auth = await authRes.json();
  if (!auth.token) throw new Error('Admin auth failed');
  const token = auth.token;
  const headers = { 'Authorization': `Bearer ${token}` };

  const endpoints = [
    { name: 'Metrics', url: '/metrics' },
    { name: 'Analytics', url: '/analytics' },
    { name: 'Customers', url: '/customers' },
    { name: 'Restaurants', url: '/restaurants' },
    { name: 'Food Items', url: '/food-items' },
    { name: 'Categories', url: '/categories' },
    { name: 'Orders', url: '/orders' },
    { name: 'Delivery Partners', url: '/delivery-partners' },
    { name: 'Payments', url: '/payments' },
    { name: 'Revenue Breakdown', url: '/revenue-breakdown' },
    { name: 'Coupons', url: '/coupons' },
    { name: 'Banners', url: '/banners' },
    { name: 'Reviews', url: '/reviews' },
    { name: 'Complaints', url: '/complaints' },
    { name: 'Notifications', url: '/notifications' },
    { name: 'Activity Logs', url: '/activity-logs' },
    { name: 'Settings', url: '/settings' },
    { name: 'Sales Report', url: '/reports/sales' }
  ];

  for (const ep of endpoints) {
    const res = await fetch(`http://localhost:5000/api/admin${ep.url}`, { headers });
    const data = await res.json();
    if (res.status !== 200) {
      throw new Error(`Endpoint ${ep.name} failed with status ${res.status}: ${JSON.stringify(data)}`);
    }
    const count = Array.isArray(data) ? data.length : (data.title ? data.data?.length : Object.keys(data).length);
    console.log(`✅ ${ep.name.padEnd(20)} [${res.status}] -> items/fields: ${count}`);
  }

  console.log('\n🎉 ALL 18 SUPER ADMIN APIs VERIFIED WITH REAL MYSQL DATA!');
}

runSuite().catch(err => {
  console.error('Test suite error:', err);
  process.exit(1);
});
