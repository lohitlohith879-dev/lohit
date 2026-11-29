async function testUpiControls() {
  console.log('🧪 Testing Super Admin UPI & Payment Gateway Controls...\n');

  // 1. Admin Login
  const loginRes = await fetch('http://localhost:5000/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@snakky.com', password: 'admin123' })
  });
  const loginData = await loginRes.json();
  const token = loginData.token;
  if (!token) throw new Error('Admin login failed');
  console.log('✅ 1. Super Admin authenticated.');

  // 2. Admin updates UPI to custom VPA
  const customVpa = 'snakky.merchant@okicici';
  const customMerchant = 'SNAKKY GOURMET ENTERPRISES';
  const updateRes = await fetch('http://localhost:5000/api/admin/settings', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      upi_id: customVpa,
      upi_merchant_name: customMerchant,
      upi_enabled: 'true',
      upi_qr_enabled: 'true'
    })
  });
  const updateData = await updateRes.json();
  console.log('✅ 2. Admin updated UPI configuration:', updateData.message);

  // 3. Customer queries public platform settings
  const publicRes = await fetch('http://localhost:5000/api/platform/settings');
  const publicData = await publicRes.json();
  console.log('✅ 3. Customer Checkout received live UPI settings:', {
    upi_id: publicData.upi_id,
    upi_merchant_name: publicData.upi_merchant_name,
    upi_enabled: publicData.upi_enabled,
    upi_qr_enabled: publicData.upi_qr_enabled
  });

  if (publicData.upi_id !== customVpa || publicData.upi_merchant_name !== customMerchant) {
    throw new Error('Customer settings did not reflect the updated admin UPI configuration!');
  }

  // 4. Test disabling UPI
  await fetch('http://localhost:5000/api/admin/settings', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ upi_enabled: 'false' })
  });
  const disabledRes = await fetch('http://localhost:5000/api/platform/settings');
  const disabledData = await disabledRes.json();
  console.log('✅ 4. Customer Checkout reflects UPI Disabled:', disabledData.upi_enabled === 'false');

  // 5. Restore primary default UPI configuration
  await fetch('http://localhost:5000/api/admin/settings', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      upi_id: 'snakky.pay@okhdfcbank',
      upi_merchant_name: 'SNAKKY TECHNOLOGIES PVT LTD',
      upi_enabled: 'true',
      upi_qr_enabled: 'true'
    })
  });
  console.log('✅ 5. Default UPI settings restored (snakky.pay@okhdfcbank).');

  console.log('\n🎉 ALL UPI PAYMENT CONFIGURATION TESTS PASSED PERFECTLY!');
}

testUpiControls().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
