const { pool } = require('./db');

async function columnExists(connection, tableName, columnName) {
  const [rows] = await connection.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  return rows.length > 0;
}

async function indexExists(connection, tableName, indexName) {
  const [rows] = await connection.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [tableName, indexName]
  );
  return rows.length > 0;
}

async function migrateZomatoFeatures() {
  console.log('🚀 Running Snakky Zomato-Level Platform MySQL Migration...');
  const connection = await pool.getConnection();

  try {
    // 1. Extend food_items for discounts, dish rating, and popularity tracking
    const foodCols = [
      { name: 'discount_percent', sql: 'ADD COLUMN discount_percent INT DEFAULT 0 AFTER original_price' },
      { name: 'rating', sql: 'ADD COLUMN rating DECIMAL(3, 2) DEFAULT 4.50 AFTER calories' },
      { name: 'total_orders', sql: 'ADD COLUMN total_orders INT DEFAULT 0 AFTER rating' }
    ];
    for (const col of foodCols) {
      if (!(await columnExists(connection, 'food_items', col.name))) {
        await connection.query(`ALTER TABLE food_items ${col.sql}`);
        console.log(`   Added food_items.${col.name}`);
      }
    }

    // 2. Extend restaurants for offers, discounts, and curated collections
    const restCols = [
      { name: 'offer_text', sql: "ADD COLUMN offer_text VARCHAR(120) DEFAULT '50% OFF UP TO ₹100' AFTER cost_for_two" },
      { name: 'discount_percent', sql: 'ADD COLUMN discount_percent INT DEFAULT 0 AFTER offer_text' },
      { name: 'collection_tag', sql: 'ADD COLUMN collection_tag VARCHAR(80) NULL AFTER discount_percent' }
    ];
    for (const col of restCols) {
      if (!(await columnExists(connection, 'restaurants', col.name))) {
        await connection.query(`ALTER TABLE restaurants ${col.sql}`);
        console.log(`   Added restaurants.${col.name}`);
      }
    }

    // 3. Extend orders for scheduled food deliveries
    const orderCols = [
      { name: 'scheduled_for', sql: 'ADD COLUMN scheduled_for DATETIME NULL AFTER estimated_delivery_time' },
      { name: 'is_scheduled', sql: 'ADD COLUMN is_scheduled BOOLEAN DEFAULT FALSE AFTER scheduled_for' }
    ];
    for (const col of orderCols) {
      if (!(await columnExists(connection, 'orders', col.name))) {
        await connection.query(`ALTER TABLE orders ${col.sql}`);
        console.log(`   Added orders.${col.name}`);
      }
    }

    // 4. Extend reviews for photos, verified purchases, restaurant replies, and moderation
    const reviewCols = [
      { name: 'photos', sql: 'ADD COLUMN photos JSON NULL AFTER review_text' },
      { name: 'is_verified_purchase', sql: 'ADD COLUMN is_verified_purchase BOOLEAN DEFAULT TRUE AFTER photos' },
      { name: 'restaurant_reply', sql: 'ADD COLUMN restaurant_reply TEXT NULL AFTER is_verified_purchase' },
      { name: 'restaurant_replied_at', sql: 'ADD COLUMN restaurant_replied_at TIMESTAMP NULL AFTER restaurant_reply' },
      { name: 'is_approved', sql: 'ADD COLUMN is_approved BOOLEAN DEFAULT TRUE AFTER restaurant_replied_at' },
      { name: 'moderation_note', sql: 'ADD COLUMN moderation_note VARCHAR(255) NULL AFTER is_approved' }
    ];
    for (const col of reviewCols) {
      if (!(await columnExists(connection, 'reviews', col.name))) {
        await connection.query(`ALTER TABLE reviews ${col.sql}`);
        console.log(`   Added reviews.${col.name}`);
      }
    }
    if (!(await indexExists(connection, 'reviews', 'idx_rev_rest_approved'))) {
      await connection.query('ALTER TABLE reviews ADD INDEX idx_rev_rest_approved (restaurant_id, is_approved)');
    }

    // 5. Favorite Food Items table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS favorite_foods (
        user_id INT NOT NULL,
        food_item_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, food_item_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE CASCADE,
        INDEX idx_fav_food_user (user_id)
      ) ENGINE=InnoDB;
    `);

    // 6. Recently Viewed Restaurants table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS recently_viewed_restaurants (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        restaurant_id INT NOT NULL,
        viewed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_recent_user_rest (user_id, restaurant_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE,
        INDEX idx_recent_user_time (user_id, viewed_at)
      ) ENGINE=InnoDB;
    `);

    // 7. Snakky Gold Membership Plans table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS membership_plans (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(100) NOT NULL,
        description TEXT,
        price DECIMAL(10, 2) NOT NULL,
        duration_days INT NOT NULL DEFAULT 30,
        free_delivery_min_order DECIMAL(10, 2) DEFAULT 149.00,
        extra_discount_percent INT DEFAULT 10,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_plan_active (is_active)
      ) ENGINE=InnoDB;
    `);

    // 8. User Memberships table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS user_memberships (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        plan_id INT NOT NULL,
        status ENUM('pending_payment', 'active', 'expired', 'cancelled') DEFAULT 'pending_payment',
        starts_at DATETIME NULL,
        expires_at DATETIME NULL,
        razorpay_order_id VARCHAR(100) NULL,
        razorpay_payment_id VARCHAR(100) NULL,
        amount_paid DECIMAL(10, 2) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (plan_id) REFERENCES membership_plans(id) ON DELETE CASCADE,
        INDEX idx_um_user_status (user_id, status),
        INDEX idx_um_expires (expires_at)
      ) ENGINE=InnoDB;
    `);

    // 9. Seed default Snakky Gold plans idempotently
    const [planCount] = await connection.query('SELECT COUNT(*) as count FROM membership_plans');
    if (planCount[0].count === 0) {
      await connection.query(`
        INSERT INTO membership_plans (code, name, description, price, duration_days, free_delivery_min_order, extra_discount_percent, is_active) VALUES
        ('GOLD_MONTHLY', 'Snakky Gold Monthly', 'Free delivery on orders above ₹149 + 10% extra Gold savings + exclusive GOLD20 coupon access', 99.00, 30, 149.00, 10, TRUE),
        ('GOLD_QUARTERLY', 'Snakky Gold Quarterly', '3 months of unlimited free delivery above ₹99 + 12% extra Gold member discount', 249.00, 90, 99.00, 12, TRUE),
        ('GOLD_ANNUAL', 'Snakky Gold Annual VIP', '1 full year of zero delivery fee on all orders + 15% extra VIP savings & priority dispatch', 699.00, 365, 0.00, 15, TRUE)
      `);
      console.log('🌱 Seeded default Snakky Gold membership plans.');
    }

    // 10. Seed GOLD20 exclusive coupon idempotently
    await connection.query(`
      INSERT IGNORE INTO coupons (code, description, discount_type, discount_value, min_order_value, max_discount, is_active, usage_count)
      VALUES ('GOLD20', 'Snakky Gold Exclusive: 20% OFF up to ₹150 on orders above ₹199', 'PERCENTAGE', 20.00, 199.00, 150.00, TRUE, 0)
    `);

    // 11. Backfill safe restaurant offer/collection tags only where currently NULL
    const restaurantDefaults = [
      { id: 1, offer: '50% OFF UP TO ₹100', disc: 20, tag: 'Trending Now' },
      { id: 2, offer: 'FLAT ₹120 OFF ABOVE ₹499', disc: 25, tag: 'Gourmet Picks' },
      { id: 3, offer: '20% OFF ON COMBOS', disc: 20, tag: 'Late Night Cravings' },
      { id: 4, offer: 'FREE FILTER COFFEE ABOVE ₹199', disc: 15, tag: 'Pocket Friendly' },
      { id: 5, offer: '30% OFF ON DIMSUMS', disc: 30, tag: 'Asian Bowls' },
      { id: 6, offer: 'FLAT ₹50 OFF ON WAFFLES', disc: 15, tag: 'Sweet Treats' }
    ];
    for (const r of restaurantDefaults) {
      await connection.query(
        `UPDATE restaurants
         SET offer_text = COALESCE(NULLIF(offer_text, ''), ?),
             discount_percent = CASE WHEN discount_percent = 0 THEN ? ELSE discount_percent END,
             collection_tag = COALESCE(collection_tag, ?)
         WHERE id = ?`,
        [r.offer, r.disc, r.tag, r.id]
      );
    }

    // 12. Backfill food discount_percent from original_price > price where still 0
    await connection.query(`
      UPDATE food_items
      SET discount_percent = ROUND(((original_price - price) / original_price) * 100)
      WHERE original_price IS NOT NULL
        AND original_price > price
        AND (discount_percent IS NULL OR discount_percent = 0)
    `);

    console.log('✅ Zomato-level MySQL schema migrations complete!');
  } catch (err) {
    console.error('❌ Zomato migration error:', err);
    throw err;
  } finally {
    connection.release();
  }
}

if (require.main === module) {
  migrateZomatoFeatures()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { migrateZomatoFeatures };
