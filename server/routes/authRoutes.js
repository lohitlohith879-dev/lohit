const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const { JWT_SECRET, authenticateToken } = require('../middleware/auth');

// Register
router.post('/register', async (req, res) => {
  try {
    const { name, email, phone, password, role = 'customer' } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
    if (existing) {
      return res.status(400).json({ error: 'Email is already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = 'usr-' + uuidv4().substring(0, 8);

    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, role)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, name, email.toLowerCase(), phone || '', passwordHash, role);

    // If registered as delivery partner, insert profile
    if (role === 'delivery') {
      db.prepare(`
        INSERT INTO delivery_partners (id, user_id, vehicle_type, vehicle_number)
        VALUES (?, ?, 'Bike', 'KA-01-XX-0000')
      `).run('dp-' + uuidv4().substring(0, 8), userId);
    }

    const user = db.prepare('SELECT id, name, email, phone, role, avatar FROM users WHERE id = ?').get(userId);
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    res.status(201).json({ message: 'Registration successful', user, token });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const userRecord = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
    if (!userRecord) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const match = await bcrypt.compare(password, userRecord.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      phone: userRecord.phone,
      role: userRecord.role,
      avatar: userRecord.avatar
    };

    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    res.json({ message: 'Login successful', user, token });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Demo Quick Sign-in / Impersonation (for testing convenience)
router.post('/demo-login', (req, res) => {
  try {
    const { role } = req.body; // 'customer', 'restaurant', 'delivery', 'admin'
    let userRecord;
    if (role === 'admin') {
      userRecord = db.prepare("SELECT * FROM users WHERE role = 'admin' LIMIT 1").get();
    } else if (role === 'restaurant') {
      userRecord = db.prepare("SELECT * FROM users WHERE role = 'restaurant' LIMIT 1").get();
    } else if (role === 'delivery') {
      userRecord = db.prepare("SELECT * FROM users WHERE role = 'delivery' LIMIT 1").get();
    } else {
      userRecord = db.prepare("SELECT * FROM users WHERE role = 'customer' LIMIT 1").get();
    }

    if (!userRecord) {
      return res.status(404).json({ error: `No demo user found for role ${role}` });
    }

    const user = {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      phone: userRecord.phone,
      role: userRecord.role,
      avatar: userRecord.avatar
    };

    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ message: 'Demo login successful', user, token });
  } catch (err) {
    res.status(500).json({ error: 'Demo login failed' });
  }
});

// Forgot Password / OTP simulation
router.post('/forgot-password', (req, res) => {
  const { email } = req.body;
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (!user) {
    return res.status(404).json({ error: 'No account found with this email' });
  }
  // Simulated OTP 6-digit code
  res.json({
    message: 'Password reset code has been sent to your email / phone',
    mockOtp: '482910'
  });
});

// Verify OTP
router.post('/verify-otp', (req, res) => {
  const { otp, newPassword, email } = req.body;
  if (!otp || otp !== '482910') {
    return res.status(400).json({ error: 'Invalid or expired OTP' });
  }
  if (newPassword && email) {
    const hash = bcrypt.hashSync(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(hash, email);
  }
  res.json({ message: 'OTP verified successfully. Password updated.' });
});

// Current User Details
router.get('/me', authenticateToken, (req, res) => {
  // If restaurant owner, get restaurant id
  let restaurant = null;
  if (req.user.role === 'restaurant') {
    restaurant = db.prepare('SELECT id, name, is_active FROM restaurants WHERE owner_id = ?').get(req.user.id);
  }
  // If delivery partner, get delivery partner record
  let deliveryPartner = null;
  if (req.user.role === 'delivery') {
    deliveryPartner = db.prepare('SELECT * FROM delivery_partners WHERE user_id = ?').get(req.user.id);
  }

  res.json({
    user: req.user,
    restaurant,
    deliveryPartner
  });
});

// Update Profile
router.put('/profile', authenticateToken, (req, res) => {
  const { name, phone, avatar } = req.body;
  db.prepare(`
    UPDATE users
    SET name = COALESCE(?, name),
        phone = COALESCE(?, phone),
        avatar = COALESCE(?, avatar),
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(name, phone, avatar, req.user.id);

  const updated = db.prepare('SELECT id, name, email, phone, role, avatar FROM users WHERE id = ?').get(req.user.id);
  res.json({ message: 'Profile updated', user: updated });
});

// Saved Addresses
router.get('/addresses', authenticateToken, (req, res) => {
  const addresses = db.prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC').all(req.user.id);
  res.json(addresses);
});

router.post('/addresses', authenticateToken, (req, res) => {
  const { label = 'Home', address_line, landmark, city = 'Bangalore', postal_code = '560001', latitude = 12.9716, longitude = 77.5946, is_default = 0, contact_phone } = req.body;
  if (!address_line) {
    return res.status(400).json({ error: 'Address line is required' });
  }
  const id = 'addr-' + uuidv4().substring(0, 8);
  if (is_default) {
    db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(req.user.id);
  }
  db.prepare(`
    INSERT INTO addresses (id, user_id, label, address_line, landmark, city, postal_code, latitude, longitude, is_default, contact_phone)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, label, address_line, landmark || '', city, postal_code, latitude, longitude, is_default ? 1 : 0, contact_phone || req.user.phone || '');

  const created = db.prepare('SELECT * FROM addresses WHERE id = ?').get(id);
  res.status(201).json(created);
});

router.delete('/addresses/:id', authenticateToken, (req, res) => {
  db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ message: 'Address deleted' });
});

// Notifications
router.get('/notifications', authenticateToken, (req, res) => {
  const notifs = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').all(req.user.id);
  res.json(notifs);
});

router.put('/notifications/:id/read', authenticateToken, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ message: 'Marked as read' });
});

module.exports = router;
