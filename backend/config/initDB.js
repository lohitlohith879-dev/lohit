const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');
const path = require('path');
const { getDbConfig, closePool } = require('./db');
const { migrateAdmin } = require('./migrate-admin');
const { migratePayments } = require('./migrate-payments');
const { migrateZomatoFeatures } = require('./migrate-zomato');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function initDB() {
  const dbConfig = getDbConfig();
  const DB_NAME = dbConfig.database;

  console.log(`🚀 Initializing MySQL database: ${DB_NAME} on ${dbConfig.host}:${dbConfig.port}...`);
  let connection;

  try {
    // 1. Connect directly to target database first (required on managed MySQL like Railway
    //    where the database already exists and users may lack CREATE DATABASE privileges)
    try {
      connection = await mysql.createConnection(dbConfig);
      console.log(`✅ Connected to MySQL database [${DB_NAME}].`);
    } catch (connErr) {
      if (connErr.code === 'ER_BAD_DB_ERROR' || connErr.errno === 1049) {
        const { database: _omitDb, ...serverOnlyConfig } = dbConfig;
        connection = await mysql.createConnection(serverOnlyConfig);
        await connection.query(
          `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
        );
        await connection.query(`USE \`${DB_NAME}\`;`);
        console.log(`✅ Created and selected database [${DB_NAME}].`);
      } else {
        throw connErr;
      }
    }

    // Check if an older legacy users table exists without the 'role' column
    const [userTable] = await connection.query(`
      SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users'
    `, [DB_NAME]);

    if (userTable.length > 0) {
      const [cols] = await connection.query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'
      `, [DB_NAME]);

      if (cols.length === 0) {
        if (process.env.NODE_ENV === 'production') {
          throw new Error(
            'Legacy users table without "role" column detected in production. Refusing to drop production tables automatically.'
          );
        }
        console.log('🔄 Upgrading legacy database schema to modern Snakky relational structure...');
        await connection.query('SET FOREIGN_KEY_CHECKS = 0;');
        const legacyTables = [
          'order_items', 'orders', 'cart_items', 'carts', 'payments',
          'reviews', 'favorites', 'notifications', 'food_images', 'food_items',
          'foods', 'delivery_partners', 'addresses', 'restaurants', 'categories',
          'coupons', 'settings', 'users'
        ];
        for (const t of legacyTables) {
          await connection.query(`DROP TABLE IF EXISTS \`${t}\`;`);
        }
        await connection.query('SET FOREIGN_KEY_CHECKS = 1;');
        console.log('✅ Legacy tables cleaned up.');
      }
    }

    // 3. Create Tables
    console.log('📦 Creating relational database tables...');

    // Users
    await connection.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(150) UNIQUE NOT NULL,
        phone VARCHAR(25),
        password_hash VARCHAR(255) NOT NULL,
        role ENUM('customer', 'restaurant', 'delivery', 'admin') DEFAULT 'customer',
        avatar VARCHAR(500),
        status ENUM('active', 'inactive', 'suspended') DEFAULT 'active',
        is_verified BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_user_email (email),
        INDEX idx_user_role (role)
      ) ENGINE=InnoDB;
    `);

    // Restaurants
    await connection.query(`
      CREATE TABLE IF NOT EXISTS restaurants (
        id INT AUTO_INCREMENT PRIMARY KEY,
        owner_id INT NOT NULL,
        name VARCHAR(150) NOT NULL,
        slug VARCHAR(180) UNIQUE NOT NULL,
        description TEXT,
        address VARCHAR(255) NOT NULL,
        city VARCHAR(100) DEFAULT 'Bangalore',
        latitude DECIMAL(10, 7) DEFAULT 12.9716,
        longitude DECIMAL(10, 7) DEFAULT 77.5946,
        phone VARCHAR(30),
        email VARCHAR(150),
        banner_url VARCHAR(500),
        logo_url VARCHAR(500),
        rating DECIMAL(3, 2) DEFAULT 4.50,
        total_ratings INT DEFAULT 0,
        delivery_time_min INT DEFAULT 25,
        delivery_time_max INT DEFAULT 35,
        min_order_amount DECIMAL(10, 2) DEFAULT 99.00,
        cost_for_two DECIMAL(10, 2) DEFAULT 400.00,
        cuisines JSON,
        is_pure_veg BOOLEAN DEFAULT FALSE,
        is_active BOOLEAN DEFAULT TRUE,
        is_approved BOOLEAN DEFAULT TRUE,
        opening_time VARCHAR(20) DEFAULT '09:00',
        closing_time VARCHAR(20) DEFAULT '23:00',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_rest_slug (slug),
        INDEX idx_rest_active (is_active, is_approved)
      ) ENGINE=InnoDB;
    `);

    // Categories
    await connection.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        slug VARCHAR(120) UNIQUE NOT NULL,
        image_url VARCHAR(500),
        description TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        sort_order INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_cat_slug (slug)
      ) ENGINE=InnoDB;
    `);

    // Food Items
    await connection.query(`
      CREATE TABLE IF NOT EXISTS food_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        restaurant_id INT NOT NULL,
        category_id INT NOT NULL,
        name VARCHAR(150) NOT NULL,
        description TEXT,
        price DECIMAL(10, 2) NOT NULL,
        original_price DECIMAL(10, 2),
        image_url VARCHAR(500),
        is_veg BOOLEAN DEFAULT TRUE,
        is_available BOOLEAN DEFAULT TRUE,
        is_bestseller BOOLEAN DEFAULT FALSE,
        preparation_time INT DEFAULT 15,
        calories INT DEFAULT 350,
        customization_options JSON,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
        INDEX idx_food_restaurant (restaurant_id),
        INDEX idx_food_category (category_id),
        INDEX idx_food_available (is_available)
      ) ENGINE=InnoDB;
    `);

    // Food Images
    await connection.query(`
      CREATE TABLE IF NOT EXISTS food_images (
        id INT AUTO_INCREMENT PRIMARY KEY,
        food_item_id INT NOT NULL,
        image_url VARCHAR(500) NOT NULL,
        public_id VARCHAR(120),
        is_primary BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);

    // Addresses
    await connection.query(`
      CREATE TABLE IF NOT EXISTS addresses (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        label VARCHAR(50) DEFAULT 'Home',
        address_line VARCHAR(255) NOT NULL,
        landmark VARCHAR(150),
        city VARCHAR(100) DEFAULT 'Bangalore',
        postal_code VARCHAR(20) DEFAULT '560001',
        latitude DECIMAL(10, 7) DEFAULT 12.9716,
        longitude DECIMAL(10, 7) DEFAULT 77.5946,
        is_default BOOLEAN DEFAULT FALSE,
        contact_phone VARCHAR(30),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_addr_user (user_id)
      ) ENGINE=InnoDB;
    `);

    // Carts
    await connection.query(`
      CREATE TABLE IF NOT EXISTS carts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNIQUE NOT NULL,
        restaurant_id INT,
        coupon_code VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE SET NULL
      ) ENGINE=InnoDB;
    `);

    // Cart Items
    await connection.query(`
      CREATE TABLE IF NOT EXISTS cart_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        cart_id INT NOT NULL,
        food_item_id INT NOT NULL,
        quantity INT NOT NULL DEFAULT 1,
        customizations JSON,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
        FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);

    // Delivery Partners
    await connection.query(`
      CREATE TABLE IF NOT EXISTS delivery_partners (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNIQUE NOT NULL,
        vehicle_type VARCHAR(50) DEFAULT 'Bike',
        vehicle_number VARCHAR(50),
        driving_license VARCHAR(100),
        is_online BOOLEAN DEFAULT TRUE,
        is_available BOOLEAN DEFAULT TRUE,
        current_lat DECIMAL(10, 7) DEFAULT 12.9716,
        current_lng DECIMAL(10, 7) DEFAULT 77.5946,
        rating DECIMAL(3, 2) DEFAULT 4.80,
        total_deliveries INT DEFAULT 0,
        total_earnings DECIMAL(10, 2) DEFAULT 0.00,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_dp_online (is_online, is_available)
      ) ENGINE=InnoDB;
    `);

    // Orders
    await connection.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_number VARCHAR(50) UNIQUE NOT NULL,
        user_id INT NOT NULL,
        restaurant_id INT NOT NULL,
        delivery_partner_id INT,
        address_id INT,
        delivery_address TEXT NOT NULL,
        status ENUM('placed', 'accepted', 'preparing', 'ready_for_pickup', 'delivery_partner_assigned', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled') DEFAULT 'placed',
        delivery_instructions TEXT,
        payment_method ENUM('RAZORPAY', 'UPI', 'CARD', 'NETBANKING', 'COD') DEFAULT 'UPI',
        payment_status ENUM('pending', 'paid', 'failed', 'refunded') DEFAULT 'pending',
        subtotal DECIMAL(10, 2) NOT NULL,
        delivery_fee DECIMAL(10, 2) DEFAULT 35.00,
        tax DECIMAL(10, 2) NOT NULL,
        platform_fee DECIMAL(10, 2) DEFAULT 5.00,
        discount DECIMAL(10, 2) DEFAULT 0.00,
        coupon_code VARCHAR(50),
        grand_total DECIMAL(10, 2) NOT NULL,
        cancel_reason TEXT,
        estimated_delivery_time VARCHAR(50) DEFAULT '30-40 mins',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
        FOREIGN KEY (delivery_partner_id) REFERENCES delivery_partners(id) ON DELETE SET NULL,
        FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE SET NULL,
        INDEX idx_order_user (user_id),
        INDEX idx_order_restaurant (restaurant_id),
        INDEX idx_order_status (status),
        INDEX idx_order_number (order_number)
      ) ENGINE=InnoDB;
    `);

    // Order Items
    await connection.query(`
      CREATE TABLE IF NOT EXISTS order_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        food_item_id INT,
        name VARCHAR(150) NOT NULL,
        price DECIMAL(10, 2) NOT NULL,
        quantity INT NOT NULL,
        customizations JSON,
        item_total DECIMAL(10, 2) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE SET NULL
      ) ENGINE=InnoDB;
    `);

    // Payments
    await connection.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        user_id INT NOT NULL,
        payment_method VARCHAR(50) NOT NULL,
        razorpay_order_id VARCHAR(100),
        razorpay_payment_id VARCHAR(100),
        razorpay_signature VARCHAR(255),
        amount DECIMAL(10, 2) NOT NULL,
        currency VARCHAR(10) DEFAULT 'INR',
        status ENUM('pending', 'paid', 'failed', 'refunded') DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_pay_order (order_id),
        INDEX idx_pay_status (status)
      ) ENGINE=InnoDB;
    `);

    // Coupons
    await connection.query(`
      CREATE TABLE IF NOT EXISTS coupons (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(50) UNIQUE NOT NULL,
        description TEXT,
        discount_type ENUM('PERCENTAGE', 'FLAT') DEFAULT 'PERCENTAGE',
        discount_value DECIMAL(10, 2) NOT NULL,
        min_order_value DECIMAL(10, 2) DEFAULT 199.00,
        max_discount DECIMAL(10, 2) DEFAULT 100.00,
        valid_until DATETIME,
        is_active BOOLEAN DEFAULT TRUE,
        usage_count INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_coupon_code (code)
      ) ENGINE=InnoDB;
    `);

    // Reviews
    await connection.query(`
      CREATE TABLE IF NOT EXISTS reviews (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        user_id INT NOT NULL,
        restaurant_id INT NOT NULL,
        rating INT NOT NULL,
        food_rating INT DEFAULT 5,
        delivery_rating INT DEFAULT 5,
        review_text TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);

    // Favorites
    await connection.query(`
      CREATE TABLE IF NOT EXISTS favorites (
        user_id INT NOT NULL,
        restaurant_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, restaurant_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);

    // Notifications
    await connection.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        title VARCHAR(150) NOT NULL,
        message TEXT NOT NULL,
        type ENUM('order', 'promo', 'system') DEFAULT 'order',
        is_read BOOLEAN DEFAULT FALSE,
        link VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);

    // Settings
    await connection.query(`
      CREATE TABLE IF NOT EXISTS settings (
        key_name VARCHAR(100) PRIMARY KEY,
        value VARCHAR(255) NOT NULL
      ) ENGINE=InnoDB;
    `);

    console.log('✅ All 16 database tables ready.');

    // 4. Seed Default Records Idempotently
    const [userRows] = await connection.query('SELECT COUNT(*) as count FROM users');
    if (userRows[0].count === 0) {
      console.log('🌱 Seeding initial authentic data in MySQL...');

      const passwordHash = await bcrypt.hash('password123', 10);
      const adminPasswordHash = await bcrypt.hash('admin123', 10);

      // Users
      await connection.query(`
        INSERT INTO users (id, name, email, phone, password_hash, role, avatar, is_verified) VALUES
        (1, 'SNAKKY Super Admin', 'admin@snakky.com', '+91 9876543210', ?, 'admin', 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80', TRUE),
        (2, 'Vikram Meghana', 'owner.biryani@snakky.com', '+91 9811122233', ?, 'restaurant', 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80', TRUE),
        (3, 'Marco Toscano', 'owner.pizza@snakky.com', '+91 9822233344', ?, 'restaurant', 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80', TRUE),
        (4, 'Farhan Seigneur', 'owner.burger@snakky.com', '+91 9833344455', ?, 'restaurant', 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?auto=format&fit=crop&w=300&q=80', TRUE),
        (5, 'Raghavendra Rao', 'owner.dosa@snakky.com', '+91 9844455566', ?, 'restaurant', 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=300&q=80', TRUE),
        (6, 'Chef Lin Chen', 'owner.chinese@snakky.com', '+91 9855566677', ?, 'restaurant', 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&w=300&q=80', TRUE),
        (7, 'Sofia Rossi', 'owner.dessert@snakky.com', '+91 9866677788', ?, 'restaurant', 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80', TRUE),
        (8, 'Rahul Sharma', 'rider.rahul@snakky.com', '+91 9911223344', ?, 'delivery', 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=300&q=80', TRUE),
        (9, 'Priya Nair', 'rider.priya@snakky.com', '+91 9922334455', ?, 'delivery', 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=300&q=80', TRUE),
        (10, 'Arun Kumar', 'customer.arun@snakky.com', '+91 9711223344', ?, 'customer', 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=300&q=80', TRUE),
        (11, 'Sneha Reddy', 'customer.sneha@snakky.com', '+91 9722334455', ?, 'customer', 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=300&q=80', TRUE);
      `, [adminPasswordHash, passwordHash, passwordHash, passwordHash, passwordHash, passwordHash, passwordHash, passwordHash, passwordHash, passwordHash, passwordHash]);

      // Delivery Partners
      await connection.query(`
        INSERT INTO delivery_partners (id, user_id, vehicle_type, vehicle_number, driving_license, is_online, is_available, current_lat, current_lng, rating, total_deliveries, total_earnings) VALUES
        (1, 8, 'Hero Splendor Plus', 'KA-01-EQ-4491', 'DL-KA012020003412', TRUE, TRUE, 12.9716, 77.5946, 4.90, 148, 7400.00),
        (2, 9, 'Ather 450X EV', 'KA-04-AB-1288', 'DL-KA042021008912', TRUE, TRUE, 12.9780, 77.6400, 4.85, 92, 4600.00);
      `);

      // Saved Addresses
      await connection.query(`
        INSERT INTO addresses (id, user_id, label, address_line, landmark, city, postal_code, latitude, longitude, is_default, contact_phone) VALUES
        (1, 10, 'Home', 'Flat 402, Sunshine Heights, 12th Main, HAL 2nd Stage, Indiranagar', 'Near Sony Signal', 'Bangalore', '560038', 12.9784, 77.6408, TRUE, '+91 9711223344'),
        (2, 10, 'Work', '4th Floor, Tech Innovation Park, Outer Ring Road, Bellandur', 'Opposite EcoSpace', 'Bangalore', '560103', 12.9260, 77.6762, FALSE, '+91 9711223344'),
        (3, 11, 'Home', 'Villa 18, Palm Meadows, Whitefield Main Road', 'Behind Forum Value Mall', 'Bangalore', '560066', 12.9698, 77.7499, TRUE, '+91 9722334455');
      `);

      // Categories (10 Requested)
      await connection.query(`
        INSERT INTO categories (id, name, slug, image_url, description, sort_order) VALUES
        (1, 'Biryani', 'biryani', 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=500&q=80', 'Aromatic basmati rice cooked with rich spices and tender cuts', 1),
        (2, 'Pizza', 'pizza', 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=500&q=80', 'Wood-fired crispy pizzas with fresh mozzarella & gourmet toppings', 2),
        (3, 'Burgers', 'burgers', 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=500&q=80', 'Juicy handcrafted brioche burgers with house sauces', 3),
        (4, 'South Indian', 'south-indian', 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=500&q=80', 'Crispy ghee podi dosas, fluffy idlis and steaming filter coffee', 4),
        (5, 'North Indian', 'north-indian', 'https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?auto=format&fit=crop&w=500&q=80', 'Rich butter paneer, dal makhani, and garlic butter naans', 5),
        (6, 'Chinese', 'chinese', 'https://images.unsplash.com/photo-1541696432-82c6da8ce7bf?auto=format&fit=crop&w=500&q=80', 'Wok-tossed noodles, schezwan fried rice, and steamed dim sums', 6),
        (7, 'Desserts', 'desserts', 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=500&q=80', 'Warm Belgian waffles, chocolate lava cakes and brownies', 7),
        (8, 'Ice Cream', 'ice-cream', 'https://images.unsplash.com/photo-1497034825429-c343d7c6a68f?auto=format&fit=crop&w=500&q=80', 'Artisanal Italian gelatos, sundaes and decadent scoops', 8),
        (9, 'Beverages', 'beverages', 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=500&q=80', 'Refreshing mojitos, boba shakes, artisanal coffees and fresh juices', 9),
        (10, 'Snacks', 'snacks', 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=500&q=80', 'Crispy samosas, loaded nachos, peri-peri fries & quick bites', 10);
      `);

      // Restaurants
      await connection.query(`
        INSERT INTO restaurants (id, owner_id, name, slug, description, address, city, latitude, longitude, phone, email, banner_url, logo_url, rating, total_ratings, delivery_time_min, delivery_time_max, min_order_amount, cost_for_two, cuisines, is_pure_veg, is_active, is_approved, opening_time, closing_time) VALUES
        (1, 2, 'Meghana Royal Biryani', 'meghana-royal-biryani', 'Legendary Andhra style spicy boneless chicken biryani, paneer biryani & starters.', '100 Feet Road, Near 12th Main, HAL 2nd Stage, Indiranagar', 'Bangalore', 12.9784, 77.6408, '+91 80 4115 2233', 'indiranagar@meghanabiryani.com', 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=300&q=80', 4.80, 2450, 25, 35, 149.00, 500.00, '["Biryani", "Andhra", "North Indian", "South Indian"]', FALSE, TRUE, TRUE, '11:00', '23:30'),
        (2, 3, 'Toscano Artisanal Pizza & Pasta', 'toscano-artisanal-pizza', 'Authentic sourdough Neapolitan pizzas, handmade ravioli & classic tiramisu.', 'Forum Rex Walk, Brigade Road, Ashok Nagar', 'Bangalore', 12.9734, 77.6080, '+91 80 4153 3456', 'contact@toscanopizza.com', 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1590846406792-0adc7f938f1d?auto=format&fit=crop&w=300&q=80', 4.70, 1820, 30, 45, 249.00, 800.00, '["Pizza", "Italian", "Pasta", "Desserts"]', FALSE, TRUE, TRUE, '12:00', '23:00'),
        (3, 4, 'Burger Seigneur & Grill', 'burger-seigneur-grill', 'Gourmet handcrafted burgers on buttery brioche with truffle mayo and loaded fries.', '80 Feet Road, 4th Block, Koramangala', 'Bangalore', 12.9352, 77.6245, '+91 80 4965 2888', 'hi@burgerseigneur.com', 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=300&q=80', 4.60, 1390, 20, 30, 199.00, 600.00, '["Burgers", "American", "Beverages", "Snacks"]', FALSE, TRUE, TRUE, '11:30', '01:00'),
        (4, 5, 'Rameshwaram Tiffin & Filter Coffee', 'rameshwaram-tiffin-house', 'Pure ghee roast podi dosas, crispy thatte idlis, vada & authentic decoction coffee.', '12th Main Road, 2nd Stage, Indiranagar', 'Bangalore', 12.9719, 77.6412, '+91 80 2520 1199', 'orders@rameshwaram.in', 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=300&q=80', 4.90, 5400, 15, 25, 99.00, 250.00, '["South Indian", "Beverages", "Snacks"]', TRUE, TRUE, TRUE, '06:00', '23:45'),
        (5, 6, 'Mainland Dragon & Dimsums', 'mainland-dragon-dimsums', 'Handcrafted dim sums, sizzler platters, hakka noodles and spicy kung pao bowls.', 'Phoenix Marketcity, Whitefield Main Road', 'Bangalore', 12.9961, 77.6975, '+91 80 6726 6611', 'dragon@mainland.com', 'https://images.unsplash.com/photo-1541696432-82c6da8ce7bf?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=300&q=80', 4.50, 980, 30, 40, 199.00, 700.00, '["Chinese", "Asian", "Snacks"]', FALSE, TRUE, TRUE, '12:00', '23:00'),
        (6, 7, 'Milano Gelato & Belgian Waffles', 'milano-gelato-waffles', 'Slow-churned artisan gelato, dark chocolate fondues and golden Belgian waffles.', 'Indiranagar 100 Feet Road, HAL 2nd Stage', 'Bangalore', 12.9750, 77.6420, '+91 80 4122 8844', 'gelato@milanobangalore.com', 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=300&q=80', 4.80, 3100, 15, 25, 99.00, 350.00, '["Desserts", "Ice Cream", "Beverages"]', TRUE, TRUE, TRUE, '10:00', '01:30');
      `);

      // Food Items with Customization JSON
      await connection.query(`
        INSERT INTO food_items (id, restaurant_id, category_id, name, description, price, original_price, image_url, is_veg, is_available, is_bestseller, preparation_time, calories, customization_options) VALUES
        (1, 1, 1, 'Meghana Special Boneless Chicken Biryani', 'Tender marinated boneless chicken cubes spiced with authentic fiery Guntur chillies, layered over fragrant basmati rice.', 360.00, 399.00, 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80', FALSE, TRUE, TRUE, 15, 680, '[{"name":"Portion Size","type":"single","required":true,"options":[{"label":"Regular (Serves 1-2)","price":0},{"label":"Family Jumbo Pack (Serves 3-4)","price":290}]},{"name":"Spice Level","type":"single","required":true,"options":[{"label":"Medium Spicy","price":0},{"label":"Authentic Andhra Fiery Hot","price":0}]}]'),
        (2, 1, 1, 'Paneer 65 Dum Biryani', 'Crispy fried cottage cheese cubes tossed in curry leaves and yogurt marinade, cooked with saffron basmati rice.', 310.00, 340.00, 'https://images.unsplash.com/photo-1642821373181-696a54913e9a?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 15, 590, '[{"name":"Portion Size","type":"single","required":true,"options":[{"label":"Regular","price":0},{"label":"Large","price":200}]}]'),
        (3, 1, 5, 'Andhra Chicken 555 Starter', 'Crispy shredded chicken strips sauteed with red chillies, garlic, cashews and curry leaves.', 330.00, 360.00, 'https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?auto=format&fit=crop&w=600&q=80', FALSE, TRUE, TRUE, 12, 440, '[]'),
        (4, 2, 2, 'Truffle Funghi & Mozzarella Woodfired Pizza', 'Slow-fermented artisan crust, San Marzano tomato base, wild forest mushrooms, buffalo mozzarella and white truffle oil drizzle.', 545.00, 595.00, 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 20, 780, '[{"name":"Crust Size","type":"single","required":true,"options":[{"label":"Medium 10 inch","price":0},{"label":"Large 12 inch","price":150}]},{"name":"Crust Type","type":"single","required":true,"options":[{"label":"Classic Neapolitan Thin","price":0},{"label":"Cheese Stuffed Crust","price":75}]}]'),
        (5, 2, 2, 'Spicy Pepperoni & Hot Honey Pizza', 'Imported smoked pork pepperoni, fior di latte mozzarella, hot Calabrian chili honey glaze and fresh basil.', 625.00, 695.00, 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=600&q=80', FALSE, TRUE, TRUE, 20, 890, '[]'),
        (6, 2, 7, 'Toscano Classic Espresso Tiramisu', 'Savoiardi ladyfingers soaked in dark Illy espresso, layered with whipped mascarpone cream and cocoa.', 325.00, 360.00, 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 5, 420, '[]'),
        (7, 3, 3, 'The Lucien Portobello Gourmet Burger', 'Panko crumbed Portobello mushroom patty stuffed with Monterey Jack cheese and cocktail sauce in toasted brioche.', 440.00, 490.00, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 15, 620, '[{"name":"Bun Choice","type":"single","required":true,"options":[{"label":"Glazed Brioche","price":0},{"label":"Whole Wheat","price":20}]}]'),
        (8, 3, 3, 'Firebird Nashville Crispy Chicken Burger', 'Double-breaded Nashville spicy fried chicken thigh, sweet pickles, coleslaw and ghost pepper aioli in toasted brioche.', 420.00, 460.00, 'https://images.unsplash.com/photo-1625813506062-0aeb1d7a094b?auto=format&fit=crop&w=600&q=80', FALSE, TRUE, TRUE, 15, 740, '[]'),
        (9, 3, 10, 'Truffle & Parmesan Seasoned Fries', 'Hand-cut Idaho potatoes tossed in white truffle oil, rosemary sea salt and aged Parmigiano Reggiano.', 240.00, 270.00, 'https://images.unsplash.com/photo-1576107232684-1279f3908594?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 10, 380, '[]'),
        (10, 4, 4, 'Ghee Podi Masala Dosa', 'Golden fermented crepe roasted with pure desi cow ghee, coated with gun-powder podi and spiced potato palya.', 155.00, 175.00, 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 8, 450, '[{"name":"Ghee Level","type":"single","required":true,"options":[{"label":"Standard Ghee","price":0},{"label":"Extra Desi Ghee Pour","price":25}]}]'),
        (11, 4, 4, 'Ghee Button Idli Sambar (14 pcs)', 'Mini bite-sized melt-in-mouth steamed rice cakes soaked in drumstick sambar and drizzled with hot ghee.', 130.00, 150.00, 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 6, 320, '[]'),
        (12, 4, 9, 'Authentic Filter Coffee (Brass Davara)', 'Fresh Arabica-Robusta decoction frothed with whole cow milk and unrefined sugar.', 65.00, 75.00, 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 4, 120, '[]'),
        (13, 5, 6, 'Steamed Crystal Truffle Edamame Dim Sum (6 pcs)', 'Translucent pearls stuffed with edamame beans, water chestnuts and black truffle butter.', 380.00, 420.00, 'https://images.unsplash.com/photo-1496116218417-1a781b1c416c?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 15, 290, '[]'),
        (14, 5, 6, 'Chili Garlic Hakka Noodles with Crispy Chicken', 'Wok-charred noodles tossed with shredded chicken, scallions and bird eye chilli paste.', 340.00, 380.00, 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=600&q=80', FALSE, TRUE, TRUE, 14, 580, '[]'),
        (15, 6, 8, 'Madagascar Dark Chocolate Gelato Tub (500ml)', 'Intense 72% single-origin Madagascar cocoa slow-churned without artificial colors.', 380.00, 420.00, 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 5, 340, '[]'),
        (16, 6, 7, 'Belgian Liege Waffle with Nutella & Roasted Almonds', 'Pearl sugar brioche dough waffle baked until caramelized, drizzled with warm Nutella and toasted almonds.', 260.00, 290.00, 'https://images.unsplash.com/photo-1562376552-0d160a2f238d?auto=format&fit=crop&w=600&q=80', TRUE, TRUE, TRUE, 10, 490, '[]');
      `);

      // Coupons
      await connection.query(`
        INSERT INTO coupons (id, code, description, discount_type, discount_value, min_order_value, max_discount, is_active, usage_count) VALUES
        (1, 'SNAKKY50', '50% OFF up to ₹100 on orders above ₹199', 'PERCENTAGE', 50.00, 199.00, 100.00, TRUE, 0),
        (2, 'FEAST120', 'Flat ₹120 OFF on orders above ₹499', 'FLAT', 120.00, 499.00, 120.00, TRUE, 0),
        (3, 'WELCOME', 'Flat ₹50 OFF on your first craving order', 'FLAT', 50.00, 149.00, 50.00, TRUE, 0),
        (4, 'FREEDEL', 'Free Delivery on orders above ₹249', 'FLAT', 35.00, 249.00, 35.00, TRUE, 0);
      `);

      // Settings
      await connection.query(`
        INSERT INTO settings (key_name, value) VALUES
        ('platform_fee', '5'),
        ('base_delivery_fee', '35'),
        ('gst_rate', '0.05'),
        ('commission_rate', '0.15');
      `);

      // Sample active order
      await connection.query(`
        INSERT INTO orders (id, order_number, user_id, restaurant_id, delivery_partner_id, address_id, delivery_address, status, delivery_instructions, payment_method, payment_status, subtotal, delivery_fee, tax, platform_fee, discount, coupon_code, grand_total, estimated_delivery_time) VALUES
        (1, 'SNK-202611-7891', 10, 1, 1, 1, 'Flat 402, Sunshine Heights, 12th Main, Indiranagar, Bangalore - 560038', 'out_for_delivery', 'Please ring bell and leave with security if unavailable', 'UPI', 'paid', 670.00, 35.00, 33.50, 5.00, 100.00, 'SNAKKY50', 643.50, '25 mins');
      `);

      await connection.query(`
        INSERT INTO order_items (id, order_id, food_item_id, name, price, quantity, customizations, item_total) VALUES
        (1, 1, 1, 'Meghana Special Boneless Chicken Biryani', 360.00, 1, '{"Portion Size":"Regular (Serves 1-2)"}', 360.00),
        (2, 1, 2, 'Paneer 65 Dum Biryani', 310.00, 1, '{"Portion Size":"Regular"}', 310.00);
      `);

      await connection.query(`
        INSERT INTO payments (id, order_id, user_id, payment_method, razorpay_payment_id, amount, status) VALUES
        (1, 1, 10, 'UPI', 'pay_mock_upi_9921', 643.50, 'paid');
      `);

      // Favorites
      await connection.query(`
        INSERT INTO favorites (user_id, restaurant_id) VALUES
        (10, 1),
        (10, 4),
        (11, 2);
      `);

      // Notifications
      await connection.query(`
        INSERT INTO notifications (id, user_id, title, message, type, link) VALUES
        (1, 10, 'Order Out for Delivery! 🛵', 'Rahul Sharma is on the way with your Meghana Royal Biryani feast.', 'order', '/track/SNK-202611-7891');
      `);

      console.log('✅ Initial seed data populated successfully.');
    } else {
      console.log(`ℹ️ Tables already contain data (${userRows[0].count} users). Skipping duplicate seed.`);
    }

    if (connection) {
      await connection.end();
      connection = null;
    }

    // 5. Run idempotent schema migrations (admin + payment + Zomato-level features)
    await migrateAdmin();
    await migratePayments();
    await migrateZomatoFeatures();

    console.log('🎉 Database initialization and migrations complete!');
  } catch (error) {
    console.error('❌ Error initializing database:', error);
    throw error;
  } finally {
    if (connection) await connection.end();
  }
}

if (require.main === module) {
  initDB()
    .then(async () => {
      await closePool();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error(err);
      await closePool();
      process.exit(1);
    });
}

module.exports = initDB;
