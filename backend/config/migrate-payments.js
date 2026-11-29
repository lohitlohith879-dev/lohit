const { pool } = require('./db');

async function migratePayments() {
  console.log('🚀 Running Snakky Payment System Database Migration...');
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // 1. Alter orders.status and orders.payment_status ENUMs safely
    console.log('1. Updating orders.status and orders.payment_status ENUM...');
    await connection.query(`
      ALTER TABLE orders 
      MODIFY COLUMN status ENUM('pending_payment', 'placed', 'accepted', 'preparing', 'ready_for_pickup', 'delivery_partner_assigned', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled') DEFAULT 'placed',
      MODIFY COLUMN payment_status ENUM('pending', 'pending_verification', 'paid', 'failed', 'refunded') DEFAULT 'pending'
    `);

    // 2. Alter payments.status and add gateway/verification columns & unique constraints
    console.log('2. Updating payments table schema...');
    await connection.query(`
      ALTER TABLE payments 
      MODIFY COLUMN status ENUM('pending', 'pending_verification', 'paid', 'failed', 'refunded') DEFAULT 'pending'
    `);

    // Check if captured_at column exists
    const [capturedCol] = await connection.query(`
      SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'captured_at'
    `);
    if (capturedCol.length === 0) {
      await connection.query(`
        ALTER TABLE payments 
        ADD COLUMN captured_at TIMESTAMP NULL AFTER status,
        ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at
      `);
      console.log('   Added captured_at and updated_at to payments.');
    }

    const paymentNewCols = [
      { name: 'gateway_order_id', sql: 'ADD COLUMN gateway_order_id VARCHAR(100) NULL AFTER razorpay_order_id' },
      { name: 'gateway_payment_id', sql: 'ADD COLUMN gateway_payment_id VARCHAR(100) NULL AFTER razorpay_payment_id' },
      { name: 'verification_status', sql: "ADD COLUMN verification_status ENUM('unverified', 'pending', 'verified', 'failed', 'cod_pending') DEFAULT 'pending' AFTER status" },
      { name: 'signature_verified', sql: 'ADD COLUMN signature_verified BOOLEAN DEFAULT FALSE AFTER verification_status' }
    ];

    for (const col of paymentNewCols) {
      const [exists] = await connection.query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = ?
      `, [col.name]);
      if (exists.length === 0) {
        await connection.query(`ALTER TABLE payments ${col.sql}`);
        console.log(`   Added ${col.name} to payments.`);
      }
    }

    // Add UNIQUE indexes on payment gateway identifiers (prevents duplicate payment records)
    const uniqueIndexes = [
      { name: 'idx_unique_rzp_payment', col: 'razorpay_payment_id' },
      { name: 'idx_unique_gateway_payment', col: 'gateway_payment_id' }
    ];
    for (const idx of uniqueIndexes) {
      const [idxRows] = await connection.query(`
        SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND INDEX_NAME = ?
      `, [idx.name]);
      if (idxRows.length === 0) {
        await connection.query(`ALTER TABLE payments ADD UNIQUE INDEX ${idx.name} (${idx.col})`);
        console.log(`   Added unique index ${idx.name} on payments(${idx.col}).`);
      }
    }

    // Safe backfill for gateway IDs and verification flags on existing rows
    await connection.query(`
      UPDATE payments
      SET gateway_order_id = COALESCE(gateway_order_id, razorpay_order_id),
          gateway_payment_id = COALESCE(gateway_payment_id, razorpay_payment_id),
          verification_status = CASE
            WHEN payment_method = 'COD' AND status = 'pending' THEN 'cod_pending'
            WHEN status = 'paid' THEN 'verified'
            WHEN status = 'failed' THEN 'failed'
            ELSE 'pending'
          END,
          signature_verified = CASE
            WHEN status = 'paid' AND payment_method != 'COD' AND razorpay_signature IS NOT NULL THEN TRUE
            ELSE signature_verified
          END
    `);

    // 3. Create payment_settings table
    console.log('3. Creating payment_settings table...');
    await connection.query(`
      CREATE TABLE IF NOT EXISTS payment_settings (
        id INT AUTO_INCREMENT PRIMARY KEY,
        setting_key VARCHAR(100) UNIQUE NOT NULL,
        setting_value TEXT,
        description VARCHAR(255),
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Seed default payment_settings
    const defaultSettings = [
      { key: 'upi_id', value: '8123670980-2@ibl', desc: 'Merchant UPI ID for direct payments' },
      { key: 'upi_merchant_name', value: 'SNAKKY TECHNOLOGIES PVT LTD', desc: 'Business name shown on UPI apps' },
      { key: 'upi_qr_image', value: '/uploads/qr/snakky_upi_qr.jpg', desc: 'Custom uploaded UPI QR code image path' },
      { key: 'manual_upi_enabled', value: 'true', desc: 'Allow customers to pay via manual UPI with screenshot verification' },
      { key: 'razorpay_enabled', value: 'true', desc: 'Enable instant Razorpay Standard Checkout gateway' },
      { key: 'cod_enabled', value: 'true', desc: 'Enable Cash on Delivery' },
      { key: 'card_enabled', value: 'true', desc: 'Enable Card Payments' },
      { key: 'netbanking_enabled', value: 'true', desc: 'Enable Netbanking' },
      { key: 'payment_instructions', value: 'Scan the PhonePe QR code or pay to 8123670980-2@ibl using any UPI App (PhonePe, GPay, Paytm). After payment, enter your 12-digit UTR reference and upload the payment screenshot for verification.', desc: 'Guidance instructions displayed to customers during checkout' }
    ];

    for (const s of defaultSettings) {
      await connection.query(`
        INSERT INTO payment_settings (setting_key, setting_value, description)
        VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE description = VALUES(description)
      `, [s.key, s.value, s.desc]);
    }
    console.log('   payment_settings verified and seeded.');

    // 4. Create payment_webhook_events table
    console.log('4. Creating payment_webhook_events table...');
    await connection.query(`
      CREATE TABLE IF NOT EXISTS payment_webhook_events (
        id INT AUTO_INCREMENT PRIMARY KEY,
        event_id VARCHAR(100) UNIQUE NOT NULL,
        event_type VARCHAR(100) NOT NULL,
        payload JSON NOT NULL,
        signature VARCHAR(255),
        processed_status ENUM('processed', 'ignored', 'failed') DEFAULT 'processed',
        processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_webhook_event_id (event_id),
        INDEX idx_webhook_type (event_type)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 5. Create manual_payment_submissions table
    console.log('5. Creating manual_payment_submissions table...');
    await connection.query(`
      CREATE TABLE IF NOT EXISTS manual_payment_submissions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        user_id INT NOT NULL,
        upi_id_used VARCHAR(150),
        utr_reference VARCHAR(100) NOT NULL,
        amount DECIMAL(10, 2) NOT NULL,
        screenshot_url VARCHAR(500),
        status ENUM('pending', 'approved', 'rejected') DEFAULT 'pending',
        admin_notes TEXT,
        verified_by INT NULL,
        verified_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_manual_order (order_id),
        INDEX idx_manual_status (status),
        INDEX idx_manual_utr (utr_reference)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 6. Create payment_audit_logs table
    console.log('6. Creating payment_audit_logs table...');
    await connection.query(`
      CREATE TABLE IF NOT EXISTS payment_audit_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        payment_id INT NULL,
        order_id INT NOT NULL,
        user_id INT NULL,
        action VARCHAR(100) NOT NULL,
        performed_by VARCHAR(50) DEFAULT 'system',
        actor_id INT NULL,
        details JSON,
        ip_address VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        INDEX idx_audit_order (order_id),
        INDEX idx_audit_action (action)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.commit();
    console.log('✅ All 5 payment tables and schema modifications successfully migrated!');
  } catch (err) {
    await connection.rollback();
    console.error('❌ Migration failed:', err);
    throw err;
  } finally {
    connection.release();
  }
}

if (require.main === module) {
  migratePayments()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { migratePayments };
