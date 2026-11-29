/**
 * Snakky Admin Audit Test — Node.js HTTP test runner
 * Uses built-in http module, no extra dependencies
 */
const http = require('http');

const BASE = 'http://localhost:5099/api';
let PASS = 0, FAIL = 0;
const results = [];

function req(method, path, body, token) {
  return new Promise((resolve) => {
    const bodyStr = body ? JSON.stringify(body) : null;
    const opts = {
      hostname: 'localhost', port: 5099,
      path: '/api' + path, method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(bodyStr ? { 'Content-Length': Buffer.byteLength(bodyStr) } : {})
      },
      timeout: 6000
    };
    const r = http.request(opts, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    r.on('timeout', () => { r.destroy(); resolve({ status: 0, body: 'TIMEOUT' }); });
    r.on('error', (e) => resolve({ status: 0, body: e.message }));
    if (bodyStr) r.write(bodyStr);
    r.end();
  });
}

async function T(label, method, path, body, token, expectStatus) {
  const r = await req(method, path, body, token);
  if (r.status === expectStatus) {
    PASS++;
    results.push(`  ✅ PASS [${r.status}] ${label}`);
  } else {
    FAIL++;
    const detail = typeof r.body === 'object' ? (r.body.error || JSON.stringify(r.body).substring(0,80)) : String(r.body).substring(0,80);
    results.push(`  ❌ FAIL [${r.status}] ${label} (expected ${expectStatus}) — ${detail}`);
  }
  return r;
}

async function main() {
  console.log('Starting Snakky Admin Audit...\n');

  // 1. Admin login
  const loginR = await req('POST', '/admin/login', { email: 'admin@snakky.com', password: 'admin123' }, null);
  const tok = loginR.body && loginR.body.token;
  if (loginR.status === 200 && tok) { PASS++; results.push(`  ✅ PASS [200] POST /admin/login => token: ${tok.substring(0,20)}...`); }
  else { FAIL++; results.push(`  ❌ FAIL [${loginR.status}] POST /admin/login => ${JSON.stringify(loginR.body).substring(0,100)}`); }

  // 2. Security tests
  await T('POST /admin/login customer rejected', 'POST', '/admin/login', { email: 'customer.arun@snakky.com', password: 'password123' }, null, 403);
  await T('GET /admin/metrics no-token = 401', 'GET', '/admin/metrics', null, null, 401);

  // 3. Protected GETs
  await T('GET /admin/metrics', 'GET', '/admin/metrics', null, tok, 200);
  await T('GET /admin/analytics', 'GET', '/admin/analytics', null, tok, 200);
  await T('GET /admin/users', 'GET', '/admin/users', null, tok, 200);
  await T('GET /admin/customers', 'GET', '/admin/customers', null, tok, 200);
  await T('GET /admin/customers/usr-cust-01', 'GET', '/admin/customers/usr-cust-01', null, tok, 200);
  await T('GET /admin/restaurants', 'GET', '/admin/restaurants', null, tok, 200);
  await T('GET /admin/delivery-partners', 'GET', '/admin/delivery-partners', null, tok, 200);
  await T('GET /admin/orders', 'GET', '/admin/orders', null, tok, 200);
  await T('GET /admin/food-items', 'GET', '/admin/food-items', null, tok, 200);
  await T('GET /admin/categories', 'GET', '/admin/categories', null, tok, 200);
  await T('GET /admin/coupons', 'GET', '/admin/coupons', null, tok, 200);
  await T('GET /admin/settings', 'GET', '/admin/settings', null, tok, 200);
  await T('GET /admin/reviews', 'GET', '/admin/reviews', null, tok, 200);
  await T('GET /admin/banners', 'GET', '/admin/banners', null, tok, 200);
  await T('GET /admin/complaints', 'GET', '/admin/complaints', null, tok, 200);
  await T('GET /admin/notifications', 'GET', '/admin/notifications', null, tok, 200);
  await T('GET /admin/activity-logs', 'GET', '/admin/activity-logs', null, tok, 200);
  await T('GET /admin/reports/orders', 'GET', '/admin/reports/orders', null, tok, 200);
  await T('GET /admin/reports/customers', 'GET', '/admin/reports/customers', null, tok, 200);
  await T('GET /admin/reports/restaurants', 'GET', '/admin/reports/restaurants', null, tok, 200);
  await T('GET /admin/payments', 'GET', '/admin/payments', null, tok, 200);
  await T('GET /admin/payments/revenue-breakdown', 'GET', '/admin/payments/revenue-breakdown', null, tok, 200);
  await T('GET /admin/payments/settings', 'GET', '/admin/payments/settings', null, tok, 200);
  await T('GET /payments/public-settings (no auth)', 'GET', '/payments/public-settings', null, null, 200);
  await T('GET /health', 'GET', '/health', null, null, 200);

  // 4. Writes
  await T('POST /admin/coupons', 'POST', '/admin/coupons', { code: 'AUDIT4', discount_type: 'PERCENTAGE', discount_value: 10 }, tok, 201);
  await T('PUT /admin/settings', 'PUT', '/admin/settings', { platform_fee: '4', delivery_fee: '30' }, tok, 200);
  await T('PUT /admin/payments/settings', 'PUT', '/admin/payments/settings', { cod_enabled: 'true' }, tok, 200);
  await T('PUT /admin/customers/usr-cust-01/status', 'PUT', '/admin/customers/usr-cust-01/status', { status: 'active' }, tok, 200);

  // 5. Dynamic order test
  const ordersR = await req('GET', '/admin/orders', null, tok);
  if (ordersR.body && Array.isArray(ordersR.body) && ordersR.body.length > 0) {
    const oid = ordersR.body[0].id;
    await T(`PUT /admin/orders/${oid}/status`, 'PUT', `/admin/orders/${oid}/status`, { status: 'preparing' }, tok, 200);
  } else {
    results.push(`  ⚪ SKIP PUT /admin/orders/:id/status (no orders or fetch failed)`);
  }

  // 6. Dynamic customer detail test
  const custsR = await req('GET', '/admin/customers', null, tok);
  if (custsR.body && Array.isArray(custsR.body) && custsR.body.length > 0) {
    const cid = custsR.body[0].id;
    await T(`GET /admin/customers/${cid} (dynamic)`, 'GET', `/admin/customers/${cid}`, null, tok, 200);
  }

  // 7. Restaurant approval
  const restsR = await req('GET', '/admin/restaurants', null, tok);
  if (restsR.body && Array.isArray(restsR.body) && restsR.body.length > 0) {
    const rid = restsR.body[0].id;
    await T(`PUT /admin/restaurants/${rid}/approve`, 'PUT', `/admin/restaurants/${rid}/approve`, { is_approved: true }, tok, 200);
  }

  // Print results
  console.log('\n=====================================');
  console.log('SNAKKY ADMIN AUDIT — FINAL RESULTS');
  console.log('=====================================');
  console.log(`PASSED: ${PASS}  FAILED: ${FAIL}  TOTAL: ${PASS + FAIL}`);
  console.log('');
  results.forEach(r => console.log(r));
  console.log('');
  if (FAIL === 0) console.log('🎉 ALL TESTS PASSED!');
  else console.log(`⚠️  ${FAIL} test(s) failed — see above for details.`);
  
  process.exit(FAIL > 0 ? 1 : 0);
}

main().catch(err => { console.error('Test runner error:', err); process.exit(1); });
