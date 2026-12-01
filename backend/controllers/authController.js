const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { JWT_SECRET } = require('../middleware/authMiddleware');

// Email regex validator
const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/**
 * Register new user
 */
exports.register = async (req, res) => {
  try {
    let { name, email, phone, password, role = 'customer' } = req.body;

    if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string' || !name.trim() || !email.trim() || !password) {
      return res.status(400).json({ success: false, error: 'Name, email, and password are required.' });
    }

    email = email.trim().toLowerCase();
    if (!isValidEmail(email)) {
      return res.status(400).json({ success: false, error: 'Please provide a valid email address.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
    }

    // Security Rule: Never allow public registration to create an admin account
    if (role === 'admin') {
      return res.status(403).json({ success: false, error: 'Cannot register an administrator account directly.' });
    }

    // Validate role
    if (!['customer', 'restaurant', 'delivery'].includes(role)) {
      role = 'customer';
    }

    // Check duplicate account
    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists.' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Default avatar
    const avatar = req.body.avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}`;

    // Insert user
    const [result] = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role, avatar, status, is_verified)
       VALUES (?, ?, ?, ?, ?, ?, 'active', TRUE)`,
      [name.trim(), email, phone || null, passwordHash, role, avatar]
    );

    const userId = result.insertId;

    // If role is delivery, initialize delivery_partners record
    if (role === 'delivery') {
      await pool.query(
        `INSERT INTO delivery_partners (user_id, vehicle_type, vehicle_number)
         VALUES (?, 'Bike', 'KA-01-XX-0000')`,
        [userId]
      );
    }

    // Issue JWT
    const token = jwt.sign({ id: userId, role }, JWT_SECRET, { expiresIn: '7d' });

    return res.status(201).json({
      success: true,
      message: 'Account registered successfully.',
      token,
      user: {
        id: userId,
        name: name.trim(),
        email,
        phone: phone || null,
        role,
        avatar,
        status: 'active'
      }
    });
  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({ success: false, error: 'Server error during registration.' });
  }
};

/**
 * Customer / Partner / Admin Login
 */
exports.login = async (req, res) => {
  try {
    let { email, password } = req.body;

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ success: false, error: 'Email and password are required.' });
    }

    email = email.trim().toLowerCase();

    // Query user
    const [rows] = await pool.query(
      'SELECT id, name, email, phone, password_hash, role, avatar, status FROM users WHERE email = ?',
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    const user = rows[0];

    // Check account status
    if (user.status !== 'active') {
      return res.status(403).json({ success: false, error: `Account is ${user.status}. Please contact administrator.` });
    }

    // Compare password
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    // Issue JWT
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    delete user.password_hash;

    return res.json({
      success: true,
      message: 'Login successful.',
      token,
      user
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ success: false, error: 'Server error during login.' });
  }
};

/**
 * 1-Click Demo Login (impersonation simulator for evaluation)
 */
exports.demoLogin = async (req, res) => {
  try {
    const { role } = req.body;
    const isProduction = process.env.NODE_ENV === 'production';

    if (isProduction && process.env.ENABLE_DEMO_LOGIN !== 'true') {
      return res.status(403).json({
        success: false,
        error: 'Demo login is disabled in production. Please sign in with email and password.'
      });
    }

    if (isProduction && role === 'admin') {
      return res.status(403).json({
        success: false,
        error: 'Admin demo impersonation is disabled in production. Use administrator credentials.'
      });
    }

    if (!['customer', 'restaurant', 'delivery', 'admin'].includes(role)) {
      return res.status(400).json({ success: false, error: 'Invalid role requested.' });
    }

    let [rows] = await pool.query('SELECT id, name, email, phone, role, avatar, status FROM users WHERE role = ? AND status = "active" LIMIT 1', [role]);

    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: `No active demo user found for role: ${role}` });
    }

    const user = rows[0];
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    return res.json({
      success: true,
      message: `Switched persona to ${user.role}`,
      token,
      user
    });
  } catch (error) {
    console.error('Demo login error:', error);
    return res.status(500).json({ success: false, error: 'Demo switch failed.' });
  }
};

/**
 * Get current profile with role-specific details
 */
exports.getMe = async (req, res) => {
  try {
    let restaurant = null;
    let deliveryPartner = null;

    if (req.user.role === 'restaurant') {
      const [rests] = await pool.query('SELECT * FROM restaurants WHERE owner_id = ? LIMIT 1', [req.user.id]);
      if (rests.length > 0) restaurant = rests[0];
    } else if (req.user.role === 'delivery') {
      const [dps] = await pool.query('SELECT * FROM delivery_partners WHERE user_id = ? LIMIT 1', [req.user.id]);
      if (dps.length > 0) deliveryPartner = dps[0];
    }

    return res.json({
      success: true,
      user: req.user,
      restaurant,
      deliveryPartner
    });
  } catch (error) {
    console.error('Get profile error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve profile details.' });
  }
};

/**
 * Update Profile
 */
exports.updateProfile = async (req, res) => {
  try {
    const { name, phone, avatar } = req.body;
    await pool.query(
      `UPDATE users
       SET name = COALESCE(?, name),
           phone = COALESCE(?, phone),
           avatar = COALESCE(?, avatar)
       WHERE id = ?`,
      [name || null, phone || null, avatar || null, req.user.id]
    );

    const [updated] = await pool.query(
      'SELECT id, name, email, phone, role, avatar, status FROM users WHERE id = ?',
      [req.user.id]
    );

    return res.json({ success: true, message: 'Profile updated successfully.', user: updated[0] });
  } catch (error) {
    console.error('Update profile error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update profile.' });
  }
};

/**
 * Change Password
 */
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, error: 'Current password and new password are required.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, error: 'New password must be at least 6 characters long.' });
    }

    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const isMatch = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!isMatch) {
      return res.status(400).json({ success: false, error: 'Incorrect current password.' });
    }

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(newPassword, salt);

    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);

    return res.json({ success: true, message: 'Password updated successfully.' });
  } catch (error) {
    console.error('Change password error:', error);
    return res.status(500).json({ success: false, error: 'Failed to change password.' });
  }
};

/**
 * Forgot Password - Send verification code
 */
exports.forgotPassword = async (req, res) => {
  try {
    if (process.env.NODE_ENV === 'production') {
      return res.status(503).json({
        success: false,
        error: 'Password reset via email OTP is not configured in production. Please contact support.'
      });
    }

    const { email } = req.body;
    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ success: false, error: 'Email address is required.' });
    }

    const [rows] = await pool.query('SELECT id FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'No account registered with this email address.' });
    }

    // Return deterministic mock OTP for development and testing
    return res.json({
      success: true,
      message: 'Password reset code has been sent to your registered email.',
      mockOtp: '482910'
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(500).json({ success: false, error: 'Failed to process password reset request.' });
  }
};

/**
 * Verify OTP and reset password
 */
exports.verifyOtp = async (req, res) => {
  try {
    if (process.env.NODE_ENV === 'production') {
      return res.status(503).json({
        success: false,
        error: 'Password reset via email OTP is not configured in production. Please contact support.'
      });
    }

    const { email, otp, newPassword } = req.body;
    if (!otp || otp !== '482910') {
      return res.status(400).json({ success: false, error: 'Invalid or expired OTP code.' });
    }

    if (newPassword && typeof newPassword === 'string' && newPassword.length < 6) {
      return res.status(400).json({ success: false, error: 'New password must be at least 6 characters long.' });
    }

    if (newPassword && typeof email === 'string' && email.trim()) {
      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash(newPassword, salt);
      await pool.query('UPDATE users SET password_hash = ? WHERE email = ?', [hash, email.trim().toLowerCase()]);
    }

    return res.json({ success: true, message: 'OTP verified. Password has been successfully updated.' });
  } catch (error) {
    console.error('Verify OTP error:', error);
    return res.status(500).json({ success: false, error: 'Failed to verify OTP.' });
  }
};

/**
 * Customer Saved Addresses
 */
exports.getAddresses = async (req, res) => {
  try {
    const [addresses] = await pool.query(
      'SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC',
      [req.user.id]
    );
    return res.json(addresses);
  } catch (error) {
    console.error('Get addresses error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve addresses.' });
  }
};

exports.addAddress = async (req, res) => {
  try {
    const { label = 'Home', address_line, landmark, city = 'Bangalore', postal_code = '560001', latitude = 12.9716, longitude = 77.5946, is_default = false, contact_phone } = req.body;
    if (!address_line) {
      return res.status(400).json({ success: false, error: 'Address line is required.' });
    }

    if (is_default) {
      await pool.query('UPDATE addresses SET is_default = FALSE WHERE user_id = ?', [req.user.id]);
    }

    const [result] = await pool.query(
      `INSERT INTO addresses (user_id, label, address_line, landmark, city, postal_code, latitude, longitude, is_default, contact_phone)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, label, address_line, landmark || '', city, postal_code, latitude, longitude, is_default ? 1 : 0, contact_phone || req.user.phone || '']
    );

    const [newAddr] = await pool.query('SELECT * FROM addresses WHERE id = ?', [result.insertId]);
    return res.status(201).json(newAddr[0]);
  } catch (error) {
    console.error('Add address error:', error);
    return res.status(500).json({ success: false, error: 'Failed to add address.' });
  }
};

exports.deleteAddress = async (req, res) => {
  try {
    await pool.query('DELETE FROM addresses WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    return res.json({ success: true, message: 'Address removed successfully.' });
  } catch (error) {
    console.error('Delete address error:', error);
    return res.status(500).json({ success: false, error: 'Failed to delete address.' });
  }
};

/**
 * Notifications
 */
exports.getNotifications = async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 25',
      [req.user.id]
    );
    return res.json(rows);
  } catch (error) {
    console.error('Get notifications error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve notifications.' });
  }
};

exports.markNotificationRead = async (req, res) => {
  try {
    await pool.query('UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    return res.json({ success: true, message: 'Notification marked as read.' });
  } catch (error) {
    console.error('Mark notification read error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update notification.' });
  }
};
