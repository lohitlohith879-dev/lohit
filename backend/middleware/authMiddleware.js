const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');

const PLACEHOLDER_JWT_SECRETS = new Set([
  'your_jwt_secret_here',
  'change_this_to_a_long_random_secret_at_least_32_chars',
  'REPLACE_ME'
]);

function resolveJwtSecret() {
  const envSecret = (process.env.JWT_SECRET || '').trim();
  const isPlaceholder = !envSecret || PLACEHOLDER_JWT_SECRETS.has(envSecret);

  if (process.env.NODE_ENV === 'production') {
    if (isPlaceholder) {
      throw new Error(
        'JWT_SECRET environment variable must be set to a strong secret (min 32 chars) in production.'
      );
    }
    return envSecret;
  }

  if (isPlaceholder) {
    console.warn('⚠️  JWT_SECRET is not set; using local development-only fallback secret.');
    return crypto.createHash('sha256').update('snakky-local-development-jwt-secret').digest('hex');
  }

  return envSecret;
}

const JWT_SECRET = resolveJwtSecret();

/**
 * Verify JWT token and attach authenticated user to req.user
 */
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, error: 'Access token required. Please login.' });
    }

    const token = authHeader.split(' ')[1];
    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({ success: false, error: 'Token has expired. Please login again.' });
      }
      return res.status(401).json({ success: false, error: 'Invalid authentication token.' });
    }

    // Retrieve active user from MySQL
    const [rows] = await pool.query(
      'SELECT id, name, email, phone, role, avatar, status, is_verified FROM users WHERE id = ?',
      [decoded.id]
    );

    if (rows.length === 0) {
      return res.status(401).json({ success: false, error: 'User account no longer exists.' });
    }

    const user = rows[0];
    if (user.status !== 'active') {
      return res.status(403).json({ success: false, error: `Account is ${user.status}. Please contact support.` });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    return res.status(500).json({ success: false, error: 'Internal server authorization error.' });
  }
};

/**
 * Role-based authorization middleware
 * @param  {...string} roles Allowed roles ('customer', 'restaurant', 'delivery', 'admin')
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `Forbidden: Access requires one of [${roles.join(', ')}] permissions.`
      });
    }

    next();
  };
};

module.exports = {
  authenticate,
  authorize,
  JWT_SECRET
};
