const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// RENDER_DISK_PATH env var points to Render persistent disk mount (e.g. /var/data).
// Falls back to local ./data directory for development.
const dbDir = process.env.RENDER_DISK_PATH
  ? path.resolve(process.env.RENDER_DISK_PATH)
  : path.join(__dirname, 'data');

if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const dbPath = path.join(dbDir, 'snakky.db');
console.log(`📂 SQLite database path: ${dbPath}`);
const db = new Database(dbPath);

// Enable WAL mode and foreign keys
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Initialize database schema
function initDB() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT CHECK(role IN ('customer', 'restaurant', 'delivery', 'admin')) NOT NULL DEFAULT 'customer',
      avatar TEXT,
      is_verified INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      address TEXT NOT NULL,
      city TEXT NOT NULL DEFAULT 'Bangalore',
      latitude REAL DEFAULT 12.9716,
      longitude REAL DEFAULT 77.5946,
      phone TEXT,
      email TEXT,
      banner_url TEXT,
      logo_url TEXT,
      rating REAL DEFAULT 4.5,
      total_ratings INTEGER DEFAULT 120,
      delivery_time_min INTEGER DEFAULT 25,
      delivery_time_max INTEGER DEFAULT 35,
      min_order_amount REAL DEFAULT 99,
      cost_for_two REAL DEFAULT 400,
      cuisines TEXT, -- JSON array
      is_pure_veg INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      is_approved INTEGER DEFAULT 1,
      opening_time TEXT DEFAULT '09:00',
      closing_time TEXT DEFAULT '23:00',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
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
      restaurant_id TEXT NOT NULL,
      category_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      price REAL NOT NULL,
      original_price REAL,
      image_url TEXT,
      is_veg INTEGER DEFAULT 1,
      is_available INTEGER DEFAULT 1,
      is_bestseller INTEGER DEFAULT 0,
      preparation_time INTEGER DEFAULT 15,
      calories INTEGER DEFAULT 350,
      customization_options TEXT, -- JSON structure of options/addons
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT DEFAULT 'Home',
      address_line TEXT NOT NULL,
      landmark TEXT,
      city TEXT DEFAULT 'Bangalore',
      postal_code TEXT DEFAULT '560001',
      latitude REAL DEFAULT 12.9716,
      longitude REAL DEFAULT 77.5946,
      is_default INTEGER DEFAULT 0,
      contact_phone TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS carts (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      restaurant_id TEXT,
      items TEXT DEFAULT '[]', -- JSON array of cart items
      subtotal REAL DEFAULT 0,
      delivery_fee REAL DEFAULT 35,
      tax REAL DEFAULT 0,
      platform_fee REAL DEFAULT 5,
      discount REAL DEFAULT 0,
      coupon_code TEXT,
      grand_total REAL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      description TEXT,
      discount_type TEXT CHECK(discount_type IN ('PERCENTAGE', 'FLAT')) DEFAULT 'PERCENTAGE',
      discount_value REAL NOT NULL,
      min_order_value REAL DEFAULT 199,
      max_discount REAL DEFAULT 100,
      valid_until DATETIME,
      is_active INTEGER DEFAULT 1,
      usage_count INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS delivery_partners (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      vehicle_type TEXT DEFAULT 'Bike',
      vehicle_number TEXT,
      driving_license TEXT,
      is_online INTEGER DEFAULT 1,
      is_available INTEGER DEFAULT 1,
      current_lat REAL DEFAULT 12.9716,
      current_lng REAL DEFAULT 77.5946,
      rating REAL DEFAULT 4.8,
      total_deliveries INTEGER DEFAULT 0,
      total_earnings REAL DEFAULT 0,
      active_order_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      delivery_partner_id TEXT,
      address_id TEXT,
      delivery_address TEXT, -- Snapshot of address
      status TEXT CHECK(status IN ('placed', 'accepted', 'preparing', 'ready_for_pickup', 'delivery_partner_assigned', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled')) DEFAULT 'placed',
      delivery_instructions TEXT,
      payment_method TEXT CHECK(payment_method IN ('RAZORPAY', 'UPI', 'CARD', 'NETBANKING', 'COD')) DEFAULT 'UPI',
      payment_status TEXT CHECK(payment_status IN ('pending', 'paid', 'failed', 'refunded')) DEFAULT 'pending',
      subtotal REAL NOT NULL,
      delivery_fee REAL DEFAULT 35,
      tax REAL NOT NULL,
      platform_fee REAL DEFAULT 5,
      discount REAL DEFAULT 0,
      coupon_code TEXT,
      grand_total REAL NOT NULL,
      cancel_reason TEXT,
      estimated_delivery_time TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
      FOREIGN KEY (delivery_partner_id) REFERENCES delivery_partners(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      food_item_id TEXT NOT NULL,
      name TEXT NOT NULL,
      price REAL NOT NULL,
      quantity INTEGER NOT NULL,
      customizations TEXT, -- JSON
      item_total REAL NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      razorpay_order_id TEXT,
      razorpay_payment_id TEXT,
      razorpay_signature TEXT,
      amount REAL NOT NULL,
      currency TEXT DEFAULT 'INR',
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      food_rating INTEGER CHECK(food_rating >= 1 AND food_rating <= 5),
      delivery_rating INTEGER CHECK(delivery_rating >= 1 AND delivery_rating <= 5),
      review_text TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, restaurant_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'order',
      is_read INTEGER DEFAULT 0,
      link TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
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
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS manual_payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      utr_reference TEXT NOT NULL,
      upi_id TEXT,
      screenshot_url TEXT,
      amount REAL NOT NULL,
      status TEXT CHECK(status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
      admin_note TEXT,
      reviewed_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      reviewed_at DATETIME,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      order_id TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT CHECK(status IN ('open', 'in_progress', 'resolved', 'closed')) DEFAULT 'open',
      admin_response TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Safe migrations: add columns that may not exist in older DBs
  const safeAddColumn = (table, column, definition) => {
    try {
      db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
    } catch (_) { /* Column already exists */ }
  };

  safeAddColumn('orders', 'razorpay_order_id', 'TEXT');
  safeAddColumn('payments', 'gateway_payment_id', 'TEXT');
  safeAddColumn('payments', 'manual_utr', 'TEXT');
  safeAddColumn('payments', 'screenshot_url', 'TEXT');
  safeAddColumn('users', 'status', "TEXT DEFAULT 'active'");
}

initDB();

module.exports = db;
