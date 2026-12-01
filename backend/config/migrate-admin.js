const { pool } = require('./db');

async function migrateAdmin() {
  console.log('🔄 Running Super Admin schema migrations...');

  try {
    // 1. Modify users.status enum to include 'blocked'
    await pool.query(`
      ALTER TABLE users 
      MODIFY COLUMN status ENUM('active', 'inactive', 'suspended', 'blocked') DEFAULT 'active'
    `);
    console.log('✅ users.status enum updated.');

    // 2. Add commission_rate to restaurants if not exists
    const [restCols] = await pool.query(`
      SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'restaurants' AND COLUMN_NAME = 'commission_rate'
    `);
    if (restCols.length === 0) {
      await pool.query('ALTER TABLE restaurants ADD COLUMN commission_rate DECIMAL(5,2) DEFAULT 15.00 AFTER cost_for_two');
      console.log('✅ Added commission_rate to restaurants.');
    }

    // 3. Add ingredients, is_featured, is_recommended to food_items if not exists
    const [foodCols] = await pool.query(`
      SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'food_items' AND COLUMN_NAME IN ('ingredients', 'is_featured', 'is_recommended')
    `);
    const existingFoodCols = foodCols.map(c => c.COLUMN_NAME);
    if (!existingFoodCols.includes('ingredients')) {
      await pool.query('ALTER TABLE food_items ADD COLUMN ingredients TEXT AFTER description');
      console.log('✅ Added ingredients to food_items.');
    }
    if (!existingFoodCols.includes('is_featured')) {
      await pool.query('ALTER TABLE food_items ADD COLUMN is_featured BOOLEAN DEFAULT FALSE AFTER is_bestseller');
      console.log('✅ Added is_featured to food_items.');
    }
    if (!existingFoodCols.includes('is_recommended')) {
      await pool.query('ALTER TABLE food_items ADD COLUMN is_recommended BOOLEAN DEFAULT FALSE AFTER is_featured');
      console.log('✅ Added is_recommended to food_items.');
    }

    // 4. Add refund fields to payments
    const [payCols] = await pool.query(`
      SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME IN ('refund_amount', 'refund_reason', 'refund_status')
    `);
    const existingPayCols = payCols.map(c => c.COLUMN_NAME);
    if (!existingPayCols.includes('refund_amount')) {
      await pool.query('ALTER TABLE payments ADD COLUMN refund_amount DECIMAL(10,2) DEFAULT 0.00 AFTER amount');
      console.log('✅ Added refund_amount to payments.');
    }
    if (!existingPayCols.includes('refund_reason')) {
      await pool.query('ALTER TABLE payments ADD COLUMN refund_reason TEXT AFTER refund_amount');
      console.log('✅ Added refund_reason to payments.');
    }
    if (!existingPayCols.includes('refund_status')) {
      await pool.query("ALTER TABLE payments ADD COLUMN refund_status ENUM('none', 'requested', 'processed', 'failed') DEFAULT 'none' AFTER refund_reason");
      console.log('✅ Added refund_status to payments.');
    }

    // 5. Admin Activity Logs Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS admin_activity_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        admin_id INT NOT NULL,
        admin_name VARCHAR(100) DEFAULT 'SNAKKY Super Admin',
        action VARCHAR(100) NOT NULL,
        target_type VARCHAR(50),
        target_id VARCHAR(100),
        details TEXT,
        ip_address VARCHAR(50) DEFAULT '127.0.0.1',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_log_admin (admin_id),
        INDEX idx_log_action (action),
        INDEX idx_log_created (created_at)
      ) ENGINE=InnoDB;
    `);
    console.log('✅ admin_activity_logs table ready.');

    // 6. Customer Complaints & Disputes Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS complaints (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        order_id INT,
        restaurant_id INT,
        subject VARCHAR(200) NOT NULL,
        message TEXT NOT NULL,
        status ENUM('open', 'investigating', 'resolved', 'dismissed') DEFAULT 'open',
        priority ENUM('low', 'medium', 'high', 'urgent') DEFAULT 'medium',
        admin_response TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE SET NULL,
        INDEX idx_comp_status (status),
        INDEX idx_comp_user (user_id)
      ) ENGINE=InnoDB;
    `);
    console.log('✅ complaints table ready.');

    // 7. Banners & Homepage Management Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS banners (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(150) NOT NULL,
        subtitle VARCHAR(255),
        image_url VARCHAR(500) NOT NULL,
        link_url VARCHAR(255) DEFAULT '/home',
        badge_text VARCHAR(50) DEFAULT 'SPECIAL DEAL',
        sort_order INT DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB;
    `);
    console.log('✅ banners table ready.');

    // 8. Seed Initial Complaints if empty (using actual existing rows to satisfy foreign keys)
    const [compCount] = await pool.query('SELECT COUNT(*) as count FROM complaints');
    if (compCount[0].count === 0) {
      const [custRows] = await pool.query("SELECT id FROM users WHERE role = 'customer' ORDER BY id ASC LIMIT 2");
      const [ordRows] = await pool.query('SELECT id FROM orders ORDER BY id ASC LIMIT 1');
      const [restRows] = await pool.query('SELECT id FROM restaurants ORDER BY id ASC LIMIT 2');

      if (custRows.length > 0) {
        const cust1 = custRows[0].id;
        const cust2 = custRows[1]?.id || cust1;
        const ord1 = ordRows[0]?.id || null;
        const rest1 = restRows[0]?.id || null;
        const rest2 = restRows[1]?.id || rest1;

        await pool.query(`
          INSERT INTO complaints (user_id, order_id, restaurant_id, subject, message, status, priority, admin_response)
          VALUES
          (?, ?, ?, 'Delivery delayed by 15 mins', 'The delivery partner arrived 15 minutes past the estimated arrival time due to traffic.', 'resolved', 'medium', 'Platform credit coupon ₹50 issued to customer account.'),
          (?, NULL, ?, 'Packaging seal was loose', 'The pizza box steam vents caused moisture on top lid.', 'open', 'low', NULL)
        `, [cust1, ord1, rest1, cust2, rest2]);
        console.log('🌱 Seeded initial customer complaints.');
      }
    }

    // 9. Seed Initial Banners if empty
    const [bannerCount] = await pool.query('SELECT COUNT(*) as count FROM banners');
    if (bannerCount[0].count === 0) {
      await pool.query(`
        INSERT INTO banners (title, subtitle, image_url, badge_text, sort_order, is_active)
        VALUES
        ('Cravings Delivered in 30 Mins', 'Explore top gourmet biryanis, artisanal pizzas and authentic South Indian delicacies.', 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=80', 'FLAT 50% OFF', 1, TRUE),
        ('Weekend Biryani & Kebab Fest', 'Get up to ₹150 off with code SNAKKY150 on top rated cloud kitchens.', 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=1200&q=80', 'WEEKEND SPECIAL', 2, TRUE),
        ('Artisanal Sourdough Pizzas', 'Handcrafted Neapolitan style wood-fired pizzas delivered piping hot.', 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1200&q=80', 'CHEF PICK', 3, TRUE)
      `);
      console.log('🌱 Seeded initial homepage banners.');
    }

    // 10. Seed Initial Activity Logs if empty
    const [logCount] = await pool.query('SELECT COUNT(*) as count FROM admin_activity_logs');
    if (logCount[0].count === 0) {
      await pool.query(`
        INSERT INTO admin_activity_logs (admin_id, admin_name, action, target_type, target_id, details)
        VALUES
        (1, 'SNAKKY Super Admin', 'SYSTEM_INITIALIZATION', 'platform', 'snakky_db', 'Platform initialized with MySQL relational core, 6 seeded restaurants, 2 orders and delivery fleet.'),
        (1, 'SNAKKY Super Admin', 'COMMISSION_CONFIG', 'settings', 'global_commission', 'Set global platform default restaurant commission to 15%.'),
        (1, 'SNAKKY Super Admin', 'BANNER_PUBLISHED', 'banner', '1', 'Published weekend festival homepage carousel banner.')
      `);
      console.log('🌱 Seeded initial admin activity logs.');
    }

    console.log('🎉 Super Admin migrations completed successfully!');
  } catch (error) {
    console.error('Migration error:', error);
    throw error;
  }
}

if (require.main === module) {
  migrateAdmin().then(() => process.exit(0)).catch(() => process.exit(1));
}

module.exports = { migrateAdmin };
