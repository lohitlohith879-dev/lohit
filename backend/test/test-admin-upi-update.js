const BASE_URL = 'http://localhost:5000';

async function testAdminUpiUpdate() {
  console.log('--- 1. Admin Login ---');
  const loginRes = await fetch(`${BASE_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@snakky.com',
      password: 'admin123'
    })
  });
  const loginData = await loginRes.json();
  if (!loginData.success || !loginData.token) {
    throw new Error('Admin login failed: ' + JSON.stringify(loginData));
  }
  const token = loginData.token;
  console.log('Admin logged in successfully');

  console.log('\n--- 2. Updating UPI & Razorpay Settings via Admin API ---');
  const newUpiId = 'snakky.business@okhdfcbank';
  const newMerchantName = 'SNAKKY FOODS PRIVATE LIMITED';
  const updateRes = await fetch(`${BASE_URL}/api/admin/settings`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      upi_id: newUpiId,
      upi_merchant_name: newMerchantName,
      upi_enabled: 'true',
      upi_qr_enabled: 'true',
      razorpay_key_id: 'rzp_test_REPLACE_ME',
      razorpay_key_secret: 'REPLACE_ME_SECRET'
    })
  });
  const updateData = await updateRes.json();
  console.log('Admin update response:', updateData);

  console.log('\n--- 3. Verifying Public Settings Endpoint reflects Admin Changes ---');
  const publicRes = await fetch(`${BASE_URL}/api/platform/settings`);
  const publicSettings = await publicRes.json();
  console.log('Public Settings after update:', {
    upi_id: publicSettings.upi_id,
    upi_merchant_name: publicSettings.upi_merchant_name,
    upi_enabled: publicSettings.upi_enabled,
    upi_qr_enabled: publicSettings.upi_qr_enabled,
    razorpay_key_id: publicSettings.razorpay_key_id
  });

  if (publicSettings.upi_id !== newUpiId || publicSettings.upi_merchant_name !== newMerchantName) {
    throw new Error('Settings update was not reflected in public API!');
  }
  console.log('✓ Admin UPI & Gateway control verified live in real-time without server restart!');
}

testAdminUpiUpdate().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
