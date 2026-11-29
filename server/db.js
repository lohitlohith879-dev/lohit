const { Pool } = require('pg');
const dotenv = require('dotenv');

dotenv.config();

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('⚠️  DATABASE_URL is not set. Set it in server/.env (Neon PostgreSQL connection string).');
}

const isLocalhost = connectionString && (
  connectionString.includes('localhost') ||
  connectionString.includes('127.0.0.1')
);

const pool = new Pool({
  connectionString: connectionString || undefined,
  ssl: isLocalhost ? false : { rejectUnauthorized: false },
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on('error', (err) => {
  console.error('❌ Unexpected PostgreSQL pool error:', err);
});

async function query(text, params = []) {
  return pool.query(text, params);
}

async function getOne(text, params = []) {
  const res = await pool.query(text, params);
  return res.rows[0] || null;
}

async function getAll(text, params = []) {
  const res = await pool.query(text, params);
  return res.rows;
}

async function run(text, params = []) {
  return pool.query(text, params);
}

async function transaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const tx = {
      query: (text, params = []) => client.query(text, params),
      getOne: async (text, params = []) => (await client.query(text, params)).rows[0] || null,
      getAll: async (text, params = []) => (await client.query(text, params)).rows,
      run: (text, params = []) => client.query(text, params)
    };
    const result = await callback(tx);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function verifyConnection() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL environment variable is required for Neon PostgreSQL.');
  }
  const res = await pool.query('SELECT NOW() AS now, current_database() AS db');
  console.log(`🐘 Connected to Neon PostgreSQL (${res.rows[0].db}) at ${res.rows[0].now}`);
  return res.rows[0];
}

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT CHECK(role IN ('customer', 'restaurant', 'delivery', 'admin')) NOT NULL DEFAULT 'customer',
      avatar TEXT,
      is_verified INTEGER DEFAULT 1,
      status TEXT DEFAULT 'active',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      address TEXT NOT NULL,
      city TEXT NOT NULL DEFAULT 'Bangalore',
      latitude DOUBLE PRECISION DEFAULT 12.9716,
      longitude DOUBLE PRECISION DEFAULT 77.5946,
      phone TEXT,
      email TEXT,
      banner_url TEXT,
      logo_url TEXT,
      rating DOUBLE PRECISION DEFAULT 4.5,
      total_ratings INTEGER DEFAULT 120,
      delivery_time_min INTEGER DEFAULT 25,
      delivery_time_max INTEGER DEFAULT 35,
      min_order_amount DOUBLE PRECISION DEFAULT 99,
      cost_for_two DOUBLE PRECISION DEFAULT 400,
      cuisines TEXT,
      is_pure_veg INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      is_approved INTEGER DEFAULT 1,
      opening_time TEXT DEFAULT '09:00',
      closing_time TEXT DEFAULT '23:00',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      image_url TEXT,
      description TEXT,
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS food_items (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT,
      price DOUBLE PRECISION NOT NULL,
      original_price DOUBLE PRECISION,
      image_url TEXT,
      is_veg INTEGER DEFAULT 1,
      is_available INTEGER DEFAULT 1,
      is_bestseller INTEGER DEFAULT 0,
      preparation_time INTEGER DEFAULT 15,
      calories INTEGER DEFAULT 350,
      customization_options TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT DEFAULT 'Home',
      address_line TEXT NOT NULL,
      landmark TEXT,
      city TEXT DEFAULT 'Bangalore',
      postal_code TEXT DEFAULT '560001',
      latitude DOUBLE PRECISION DEFAULT 12.9716,
      longitude DOUBLE PRECISION DEFAULT 77.5946,
      is_default INTEGER DEFAULT 0,
      contact_phone TEXT
    );

    CREATE TABLE IF NOT EXISTS carts (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT REFERENCES restaurants(id) ON DELETE SET NULL,
      items TEXT DEFAULT '[]',
      subtotal DOUBLE PRECISION DEFAULT 0,
      delivery_fee DOUBLE PRECISION DEFAULT 35,
      tax DOUBLE PRECISION DEFAULT 0,
      platform_fee DOUBLE PRECISION DEFAULT 5,
      discount DOUBLE PRECISION DEFAULT 0,
      coupon_code TEXT,
      grand_total DOUBLE PRECISION DEFAULT 0,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      description TEXT,
      discount_type TEXT CHECK(discount_type IN ('PERCENTAGE', 'FLAT')) DEFAULT 'PERCENTAGE',
      discount_value DOUBLE PRECISION NOT NULL,
      min_order_value DOUBLE PRECISION DEFAULT 199,
      max_discount DOUBLE PRECISION DEFAULT 100,
      valid_until TIMESTAMPTZ,
      is_active INTEGER DEFAULT 1,
      usage_count INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS delivery_partners (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vehicle_type TEXT DEFAULT 'Bike',
      vehicle_number TEXT,
      driving_license TEXT,
      is_online INTEGER DEFAULT 1,
      is_available INTEGER DEFAULT 1,
      current_lat DOUBLE PRECISION DEFAULT 12.9716,
      current_lng DOUBLE PRECISION DEFAULT 77.5946,
      rating DOUBLE PRECISION DEFAULT 4.8,
      total_deliveries INTEGER DEFAULT 0,
      total_earnings DOUBLE PRECISION DEFAULT 0,
      active_order_id TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      delivery_partner_id TEXT REFERENCES delivery_partners(id) ON DELETE SET NULL,
      address_id TEXT,
      delivery_address TEXT,
      status TEXT CHECK(status IN ('placed', 'accepted', 'preparing', 'ready_for_pickup', 'delivery_partner_assigned', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled')) DEFAULT 'placed',
      delivery_instructions TEXT,
      payment_method TEXT CHECK(payment_method IN ('RAZORPAY', 'UPI', 'CARD', 'NETBANKING', 'COD')) DEFAULT 'UPI',
      payment_status TEXT CHECK(payment_status IN ('pending', 'paid', 'failed', 'refunded')) DEFAULT 'pending',
      subtotal DOUBLE PRECISION NOT NULL,
      delivery_fee DOUBLE PRECISION DEFAULT 35,
      tax DOUBLE PRECISION NOT NULL,
      platform_fee DOUBLE PRECISION DEFAULT 5,
      discount DOUBLE PRECISION DEFAULT 0,
      coupon_code TEXT,
      grand_total DOUBLE PRECISION NOT NULL,
      cancel_reason TEXT,
      estimated_delivery_time TEXT,
      razorpay_order_id TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      food_item_id TEXT NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      price DOUBLE PRECISION NOT NULL,
      quantity INTEGER NOT NULL,
      customizations TEXT,
      item_total DOUBLE PRECISION NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      payment_method TEXT NOT NULL,
      razorpay_order_id TEXT,
      razorpay_payment_id TEXT,
      razorpay_signature TEXT,
      gateway_payment_id TEXT,
      manual_utr TEXT,
      screenshot_url TEXT,
      amount DOUBLE PRECISION NOT NULL,
      currency TEXT DEFAULT 'INR',
      status TEXT DEFAULT 'pending',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      food_rating INTEGER CHECK(food_rating >= 1 AND food_rating <= 5),
      delivery_rating INTEGER CHECK(delivery_rating >= 1 AND delivery_rating <= 5),
      review_text TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (user_id, restaurant_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'order',
      is_read INTEGER DEFAULT 0,
      link TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS banners (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT,
      image_url TEXT NOT NULL,
      link_url TEXT,
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS manual_payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      utr_reference TEXT NOT NULL,
      upi_id TEXT,
      screenshot_url TEXT,
      amount DOUBLE PRECISION NOT NULL,
      status TEXT CHECK(status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
      admin_note TEXT,
      reviewed_by TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      reviewed_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      order_id TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT CHECK(status IN ('open', 'in_progress', 'resolved', 'closed')) DEFAULT 'open',
      admin_response TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // Safe migrations for pre-existing tables
  await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT`);
  await pool.query(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway_payment_id TEXT`);
  await pool.query(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS manual_utr TEXT`);
  await pool.query(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS screenshot_url TEXT`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active'`);
}

module.exports = {
  pool,
  query,
  getOne,
  getAll,
  run,
  transaction,
  verifyConnection,
  initDB
};
