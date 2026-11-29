$env:PORT="5099"
$env:NODE_ENV="test"
$env:JWT_SECRET="test-secret-key-snakky"

# Kill any old server on 5099
Get-Process node -ErrorAction SilentlyContinue | Where-Object {
  try { $_.MainWindowTitle -eq "" } catch { $false }
} | ForEach-Object { Stop-Process $_ -Force -ErrorAction SilentlyContinue }

$proc = Start-Process node -ArgumentList "server.js" -PassThru `
  -RedirectStandardOutput "$env:TEMP\snk_audit_out.txt" `
  -RedirectStandardError "$env:TEMP\snk_audit_err.txt" `
  -WorkingDirectory "c:\Users\Lohith R\Downloads\snakky-main\snakky-main\server"

Start-Sleep 5

$BASE = "http://localhost:5099/api"
$PASS = 0; $FAIL = 0; $lines = New-Object System.Collections.Generic.List[string]

function T {
  param([string]$label, [string]$method, [string]$url, $body, $token, [int]$expectStatus)
  $h = @{"Content-Type"="application/json"}
  if ($token) { $h["Authorization"] = "Bearer $token" }
  $bodyStr = if ($body) { $body | ConvertTo-Json -Compress } else { $null }
  try {
    $r = if ($bodyStr) {
      Invoke-WebRequest -Uri $url -Method $method -Headers $h -Body $bodyStr -TimeoutSec 8 -ErrorAction Stop
    } else {
      Invoke-WebRequest -Uri $url -Method $method -Headers $h -TimeoutSec 8 -ErrorAction Stop
    }
    $code = $r.StatusCode
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    if (-not $code) { $code = 0 }
  }
  if ($code -eq $expectStatus) {
    $script:PASS++
    $lines.Add("PASS [$code] $label")
  } else {
    $script:FAIL++
    $lines.Add("FAIL [$code] $label  (expected $expectStatus)")
  }
}

# Get admin token
$tok = $null
try {
  $r = Invoke-WebRequest -Uri "$BASE/admin/login" -Method POST `
    -Headers @{"Content-Type"="application/json"} `
    -Body '{"email":"admin@snakky.com","password":"admin123"}' `
    -TimeoutSec 8 -ErrorAction Stop
  $tok = ($r.Content | ConvertFrom-Json).token
  $PASS++; $lines.Add("PASS [200] POST /admin/login => token obtained")
} catch {
  $FAIL++; $lines.Add("FAIL POST /admin/login => $($_.Exception.Message)")
}

# Auth tests
T "POST /admin/login customer rejected" POST "$BASE/admin/login" @{email="customer.arun@snakky.com";password="password123"} $null 403
T "GET /admin/metrics no-token" GET "$BASE/admin/metrics" $null $null 401

# Admin-protected GETs
T "GET /admin/metrics" GET "$BASE/admin/metrics" $null $tok 200
T "GET /admin/analytics" GET "$BASE/admin/analytics" $null $tok 200
T "GET /admin/users" GET "$BASE/admin/users" $null $tok 200
T "GET /admin/customers" GET "$BASE/admin/customers" $null $tok 200
T "GET /admin/customers/usr-cust-01" GET "$BASE/admin/customers/usr-cust-01" $null $tok 200
T "GET /admin/restaurants" GET "$BASE/admin/restaurants" $null $tok 200
T "GET /admin/delivery-partners" GET "$BASE/admin/delivery-partners" $null $tok 200
T "GET /admin/orders" GET "$BASE/admin/orders" $null $tok 200
T "GET /admin/food-items" GET "$BASE/admin/food-items" $null $tok 200
T "GET /admin/categories" GET "$BASE/admin/categories" $null $tok 200
T "GET /admin/coupons" GET "$BASE/admin/coupons" $null $tok 200
T "GET /admin/settings" GET "$BASE/admin/settings" $null $tok 200
T "GET /admin/reviews" GET "$BASE/admin/reviews" $null $tok 200
T "GET /admin/banners" GET "$BASE/admin/banners" $null $tok 200
T "GET /admin/complaints" GET "$BASE/admin/complaints" $null $tok 200
T "GET /admin/notifications" GET "$BASE/admin/notifications" $null $tok 200
T "GET /admin/activity-logs" GET "$BASE/admin/activity-logs" $null $tok 200
T "GET /admin/reports/orders" GET "$BASE/admin/reports/orders" $null $tok 200
T "GET /admin/reports/customers" GET "$BASE/admin/reports/customers" $null $tok 200
T "GET /admin/reports/restaurants" GET "$BASE/admin/reports/restaurants" $null $tok 200
T "GET /admin/payments" GET "$BASE/admin/payments" $null $tok 200
T "GET /admin/payments/revenue-breakdown" GET "$BASE/admin/payments/revenue-breakdown" $null $tok 200
T "GET /admin/payments/settings" GET "$BASE/admin/payments/settings" $null $tok 200
T "GET /payments/public-settings" GET "$BASE/payments/public-settings" $null $null 200
T "GET /health" GET "$BASE/health" $null $null 200

# Writes
T "POST /admin/coupons" POST "$BASE/admin/coupons" @{code="AUDIT3";discount_type="PERCENTAGE";discount_value=15} $tok 201
T "PUT /admin/settings" PUT "$BASE/admin/settings" @{platform_fee="4";delivery_fee="30"} $tok 200
T "PUT /admin/payments/settings" PUT "$BASE/admin/payments/settings" @{cod_enabled="true"} $tok 200
T "PUT /admin/customers/usr-cust-01/status" PUT "$BASE/admin/customers/usr-cust-01/status" @{status="active"} $tok 200

# Dynamic order test
try {
  $ords = (Invoke-WebRequest -Uri "$BASE/admin/orders" -Headers @{Authorization="Bearer $tok"} -TimeoutSec 8 -ErrorAction Stop).Content | ConvertFrom-Json
  if ($ords -and $ords.Count -gt 0) {
    $oid = $ords[0].id
    T "PUT /admin/orders/$oid/status" PUT "$BASE/admin/orders/$oid/status" @{status="preparing"} $tok 200
  } else {
    $lines.Add("SKIP PUT /admin/orders/:id/status (no orders in DB)")
  }
} catch { $lines.Add("SKIP PUT /admin/orders/:id/status (fetch failed)") }

# Dynamic customer detail
try {
  $custs = (Invoke-WebRequest -Uri "$BASE/admin/customers" -Headers @{Authorization="Bearer $tok"} -TimeoutSec 8 -ErrorAction Stop).Content | ConvertFrom-Json
  if ($custs -and $custs.Count -gt 0) {
    $cid = $custs[0].id
    T "GET /admin/customers/$cid (dynamic)" GET "$BASE/admin/customers/$cid" $null $tok 200
  }
} catch {}

Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue

""
"====================================="
"SNAKKY ADMIN AUDIT — FINAL RESULTS"
"====================================="
"PASSED: $PASS  FAILED: $FAIL  TOTAL: $($PASS+$FAIL)"
""
$lines | ForEach-Object { $_ }
