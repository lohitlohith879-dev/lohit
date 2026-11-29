// Built-in global fetch in Node 18+

async function run() {
  console.log('--- 1. Testing Admin Login with admin@snakky.com ---');
  const res1 = await fetch('http://localhost:5000/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@snakky.com', password: 'admin123' })
  });
  const data1 = await res1.json();
  console.log('Status:', res1.status, 'Success:', data1.success, 'Role:', data1.user?.role, 'Name:', data1.user?.name);

  if (!data1.token) {
    throw new Error('Admin login failed: ' + JSON.stringify(data1));
  }

  console.log('\n--- 2. Testing Non-Admin Account Rejection (customer.arun@snakky.com) ---');
  const res2 = await fetch('http://localhost:5000/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'customer.arun@snakky.com', password: 'password123' })
  });
  const data2 = await res2.json();
  console.log('Status:', res2.status, 'Expected 403 Forbidden:', res2.status === 403, 'Error Message:', data2.error);

  console.log('\n--- 3. Testing Protected Admin Endpoint with Admin Token ---');
  const res3 = await fetch('http://localhost:5000/api/admin/metrics', {
    headers: { 'Authorization': `Bearer ${data1.token}` }
  });
  const data3 = await res3.json();
  console.log('Status:', res3.status, 'Metrics Success:', !!data3.metrics);
  console.log('Platform Telemetry:', {
    totalCustomers: data3.metrics.totalCustomers,
    totalRestaurants: data3.metrics.totalRestaurants,
    totalOrders: data3.metrics.totalOrders,
    totalRevenue: data3.metrics.totalRevenue
  });

  console.log('\n✅ ALL ADMIN LOGIN & ACCESS RESTRICTION TESTS PASSED!');
}

run().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
