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

    const existing = await db.getOne('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
    if (existing) {
      return res.status(400).json({ error: 'Email is already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = 'usr-' + uuidv4().substring(0, 8);

    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO users (id, name, email, phone, password_hash, role)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [userId, name, email.toLowerCase(), phone || '', passwordHash, role]
      );

      if (role === 'delivery') {
        await tx.run(
          `INSERT INTO delivery_partners (id, user_id, vehicle_type, vehicle_number)
           VALUES ($1, $2, 'Bike', 'KA-01-XX-0000')`,
          ['dp-' + uuidv4().substring(0, 8), userId]
        );
      }
    });

    const user = await db.getOne(
      'SELECT id, name, email, phone, role, avatar FROM users WHERE id = $1',
      [userId]
    );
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

    const userRecord = await db.getOne('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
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
router.post('/demo-login', async (req, res) => {
  try {
    const { role } = req.body; // 'customer', 'restaurant', 'delivery', 'admin'
    const allowedRoles = ['admin', 'restaurant', 'delivery', 'customer'];
    const targetRole = allowedRoles.includes(role) ? role : 'customer';

    const userRecord = await db.getOne(
      'SELECT * FROM users WHERE role = $1 LIMIT 1',
      [targetRole]
    );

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
    console.error('Demo login error:', err);
    res.status(500).json({ error: 'Demo login failed' });
  }
});

// Forgot Password / OTP simulation
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    const user = await db.getOne('SELECT id FROM users WHERE email = $1', [email]);
    if (!user) {
      return res.status(404).json({ error: 'No account found with this email' });
    }
    res.json({
      message: 'Password reset code has been sent to your email / phone',
      mockOtp: '482910'
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to process forgot password' });
  }
});

// Verify OTP
router.post('/verify-otp', async (req, res) => {
  try {
    const { otp, newPassword, email } = req.body;
    if (!otp || otp !== '482910') {
      return res.status(400).json({ error: 'Invalid or expired OTP' });
    }
    if (newPassword && email) {
      const hash = await bcrypt.hash(newPassword, 10);
      await db.run('UPDATE users SET password_hash = $1 WHERE email = $2', [hash, email]);
    }
    res.json({ message: 'OTP verified successfully. Password updated.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to verify OTP' });
  }
});

// Current User Details
router.get('/me', authenticateToken, async (req, res) => {
  try {
    let restaurant = null;
    if (req.user.role === 'restaurant') {
      restaurant = await db.getOne(
        'SELECT id, name, is_active FROM restaurants WHERE owner_id = $1',
        [req.user.id]
      );
    }
    let deliveryPartner = null;
    if (req.user.role === 'delivery') {
      deliveryPartner = await db.getOne(
        'SELECT * FROM delivery_partners WHERE user_id = $1',
        [req.user.id]
      );
    }

    res.json({
      user: req.user,
      restaurant,
      deliveryPartner
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch current user details' });
  }
});

// Update Profile
router.put('/profile', authenticateToken, async (req, res) => {
  try {
    const { name, phone, avatar } = req.body;
    await db.run(
      `UPDATE users
       SET name = COALESCE($1::text, name),
           phone = COALESCE($2::text, phone),
           avatar = COALESCE($3::text, avatar),
           updated_at = NOW()
       WHERE id = $4`,
      [name ?? null, phone ?? null, avatar ?? null, req.user.id]
    );

    const updated = await db.getOne(
      'SELECT id, name, email, phone, role, avatar FROM users WHERE id = $1',
      [req.user.id]
    );
    res.json({ message: 'Profile updated', user: updated });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Saved Addresses
router.get('/addresses', authenticateToken, async (req, res) => {
  try {
    const addresses = await db.getAll(
      'SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC',
      [req.user.id]
    );
    res.json(addresses);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch addresses' });
  }
});

router.post('/addresses', authenticateToken, async (req, res) => {
  try {
    const {
      label = 'Home',
      address_line,
      landmark,
      city = 'Bangalore',
      postal_code = '560001',
      latitude = 12.9716,
      longitude = 77.5946,
      is_default = 0,
      contact_phone
    } = req.body;
    if (!address_line) {
      return res.status(400).json({ error: 'Address line is required' });
    }
    const id = 'addr-' + uuidv4().substring(0, 8);
    if (is_default) {
      await db.run('UPDATE addresses SET is_default = 0 WHERE user_id = $1', [req.user.id]);
    }
    await db.run(
      `INSERT INTO addresses (id, user_id, label, address_line, landmark, city, postal_code, latitude, longitude, is_default, contact_phone)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [id, req.user.id, label, address_line, landmark || '', city, postal_code, latitude, longitude, is_default ? 1 : 0, contact_phone || req.user.phone || '']
    );

    const created = await db.getOne('SELECT * FROM addresses WHERE id = $1', [id]);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: 'Failed to save address' });
  }
});

router.delete('/addresses/:id', authenticateToken, async (req, res) => {
  try {
    await db.run('DELETE FROM addresses WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    res.json({ message: 'Address deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete address' });
  }
});

// Notifications
router.get('/notifications', authenticateToken, async (req, res) => {
  try {
    const notifs = await db.getAll(
      'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20',
      [req.user.id]
    );
    res.json(notifs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

router.put('/notifications/:id/read', authenticateToken, async (req, res) => {
  try {
    await db.run('UPDATE notifications SET is_read = 1 WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    res.json({ message: 'Marked as read' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark notification as read' });
  }
});

module.exports = router;
