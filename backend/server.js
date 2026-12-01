const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '.env') });

const { pool, testConnection, closePool } = require('./config/db');
const initDB = require('./config/initDB');

// Route Handlers
const authRoutes = require('./routes/authRoutes');
const foodRoutes = require('./routes/foodRoutes');
const restaurantRoutes = require('./routes/restaurantRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const deliveryRoutes = require('./routes/deliveryRoutes');
const adminRoutes = require('./routes/adminRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const membershipRoutes = require('./routes/membershipRoutes');
const foodController = require('./controllers/foodController');
const restaurantController = require('./controllers/restaurantController');
const deliveryController = require('./controllers/deliveryController');
const { authenticate, authorize } = require('./middleware/authMiddleware');
const { upload } = require('./middleware/uploadMiddleware');

const app = express();
const server = http.createServer(app);

// Required behind Render / Railway / Vercel reverse proxies for rate-limit & client IP
app.set('trust proxy', 1);

// ==========================================
// CORS & SOCKET.IO CONFIGURATION
// ==========================================
const isProduction = process.env.NODE_ENV === 'production';
const PRODUCTION_VERCEL_ORIGIN = 'https://snakky12.vercel.app';
const rawOrigins = (process.env.FRONTEND_URL || process.env.CORS_ORIGIN || '').trim();
const parsedOrigins = rawOrigins
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter((o) => o && o !== '*');

const allowedOrigins = Array.from(new Set([
  ...parsedOrigins,
  ...(isProduction ? [PRODUCTION_VERCEL_ORIGIN] : [])
]));

if (isProduction && parsedOrigins.length === 0) {
  console.warn(`⚠️  FRONTEND_URL is not set in production. Allowing default production frontend origin: ${PRODUCTION_VERCEL_ORIGIN}`);
}

function matchesAllowedOrigin(normalizedOrigin, allowedEntry) {
  if (normalizedOrigin === allowedEntry) return true;

  // Support explicit wildcard patterns like https://*.vercel.app or https://snakky-*.vercel.app
  if (allowedEntry.includes('*')) {
    const escaped = allowedEntry
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '[^.]+');
    return new RegExp(`^${escaped}$`, 'i').test(normalizedOrigin);
  }

  // If a Vercel production domain (e.g. https://snakky12.vercel.app) is configured,
  // also permit that same project's Vercel preview deployments (https://snakky12-*.vercel.app).
  const vercelMatch = allowedEntry.match(/^https:\/\/([a-z0-9-]+)\.vercel\.app$/i);
  if (vercelMatch) {
    const project = vercelMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`^https://${project}-[a-z0-9-]+\\.vercel\\.app$`, 'i').test(normalizedOrigin)) {
      return true;
    }
  }

  return false;
}

function isOriginAllowed(origin) {
  if (!origin) return true; // Mobile apps, curl, Postman, Render healthchecks
  const normalized = origin.trim().replace(/\/+$/, '');
  if (!isProduction) return true;
  if (allowedOrigins.length === 0) return false;
  return allowedOrigins.some((entry) => matchesAllowedOrigin(normalized, entry));
}

const corsOptions = {
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    const corsErr = new Error(`CORS policy blocked origin: ${origin}`);
    corsErr.status = 403;
    return callback(corsErr);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-razorpay-signature']
};

const socketCorsOptions = {
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    console.warn(`⚠️  Socket.IO CORS blocked origin: ${origin}`);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
};

const io = new Server(server, {
  path: '/socket.io/',
  cors: socketCorsOptions,
  allowRequest: (req, callback) => {
    const origin = req.headers.origin;
    if (!isOriginAllowed(origin)) {
      console.warn(`⚠️  Socket.IO handshake rejected for origin: ${origin} (${req.method} ${req.url})`);
      return callback('Origin not allowed by CORS policy', false);
    }
    return callback(null, true);
  },
  transports: ['polling', 'websocket'],
  allowUpgrades: true,
  pingTimeout: 60000,
  pingInterval: 25000,
  perMessageDeflate: false
});
io.engine.on('connection_error', (err) => {
  console.warn('⚠️  Socket.IO connection error:', {
    code: err.code,
    message: err.message,
    origin: err.req?.headers?.origin || 'none',
    method: err.req?.method,
    url: err.req?.url,
    transport: err.req?._query?.transport || 'unknown',
    upgrade: err.req?.headers?.upgrade || 'none',
    context: err.context
  });
});
app.set('io', io);

// Security & Parsing Middlewares
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

app.use(cors(corsOptions));
app.options('/{*path}', cors(corsOptions));

app.use(express.json({
  limit: '10mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Express rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // Limit each IP to 500 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests from this IP, please try again later.' }
});
app.use('/api', limiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProduction ? 30 : 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many authentication attempts. Please try again later.' }
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);
app.use('/api/auth/verify-otp', authLimiter);
app.use('/api/admin/login', authLimiter);

// Serve local uploads statically
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Attach Socket.IO to req
app.use((req, res, next) => {
  req.io = io;
  next();
});

// ==========================================
// API ROUTES
// ==========================================
app.use('/api/auth', authRoutes);
app.use('/api/food', foodRoutes);
app.use('/api/restaurants', restaurantRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/membership', membershipRoutes);
app.get('/api/discovery', restaurantController.getDiscovery);

const INVALID_RZP_MARKERS = ['REPLACE_ME', 'YOUR_KEY', 'YOUR_SECRET', 'undefined', 'null'];

function getPublicRazorpayKey() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return '';
  if (INVALID_RZP_MARKERS.some((m) => keyId.includes(m) || keySecret.includes(m))) {
    return '';
  }
  return keyId.startsWith('rzp_') ? keyId : '';
}

// Public platform settings (UPI configuration, payment channels, delivery fees, public gateway keys)
app.get('/api/platform/settings', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM settings');
    let payRows = [];
    try {
      const [pr] = await pool.query('SELECT setting_key, setting_value FROM payment_settings');
      payRows = pr;
    } catch (_) {
      // payment_settings table optional fallback
    }

    const settings = {
      upi_enabled: 'true',
      manual_upi_enabled: 'true',
      razorpay_enabled: 'true',
      upi_id: '8123670980-2@ibl',
      upi_merchant_name: 'SNAKKY TECHNOLOGIES PVT LTD',
      upi_qr_image: '/uploads/qr/snakky_upi_qr.jpg',
      upi_qr_enabled: 'true',
      cod_enabled: 'true',
      card_enabled: 'true',
      netbanking_enabled: 'true',
      delivery_fee: '35',
      platform_fee: '5',
      gst_rate: '5',
      payment_instructions: 'Scan the PhonePe / UPI QR code or pay directly to 8123670980-2@ibl using any UPI app. Enter your 12-digit UTR reference after paying.',
      razorpay_key_id: getPublicRazorpayKey()
    };
    const secretKeys = new Set(['razorpay_key_secret', 'razorpay_webhook_secret']);
    rows.forEach((r) => {
      if (!secretKeys.has(r.key_name)) {
        settings[r.key_name] = r.value;
      }
    });
    payRows.forEach((r) => {
      if (!secretKeys.has(r.setting_key)) {
        settings[r.setting_key] = r.setting_value;
      }
    });
    return res.json({ success: true, ...settings });
  } catch (err) {
    console.error('Platform settings error:', err);
    return res.status(500).json({
      success: false,
      error: isProduction ? 'Failed to load platform settings.' : err.message
    });
  }
});

// Category endpoints
app.get('/api/categories', foodController.getCategories);

// Favorite Food Items endpoints
app.post('/api/favorites/foods/toggle', authenticate, foodController.toggleFavoriteFood);
app.get('/api/favorites/foods', authenticate, foodController.getFavoriteFoods);

// Favorites endpoints (mapped for customer convenience)
app.post('/api/favorites/toggle', authenticate, async (req, res) => {
  try {
    const { restaurantId } = req.body;
    const [existing] = await pool.query(
      'SELECT * FROM favorites WHERE user_id = ? AND restaurant_id = ?',
      [req.user.id, restaurantId]
    );
    if (existing.length > 0) {
      await pool.query(
        'DELETE FROM favorites WHERE user_id = ? AND restaurant_id = ?',
        [req.user.id, restaurantId]
      );
      return res.json({ success: true, isFavorite: false });
    } else {
      await pool.query(
        'INSERT INTO favorites (user_id, restaurant_id) VALUES (?, ?)',
        [req.user.id, restaurantId]
      );
      return res.json({ success: true, isFavorite: true });
    }
  } catch (err) {
    console.error('Favorite toggle error:', err);
    return res.status(500).json({
      success: false,
      error: isProduction ? 'Failed to update favorites.' : err.message
    });
  }
});

app.get('/api/favorites', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.* FROM restaurants r
      JOIN favorites f ON r.id = f.restaurant_id
      WHERE f.user_id = ?
    `, [req.user.id]);
    return res.json(rows.map((r) => ({
      ...r,
      cuisines: typeof r.cuisines === 'string' ? JSON.parse(r.cuisines || '[]') : (r.cuisines || [])
    })));
  } catch (err) {
    console.error('Get favorites error:', err);
    return res.status(500).json({
      success: false,
      error: isProduction ? 'Failed to load favorites.' : err.message
    });
  }
});

// Portal Aliases for Seamless Frontend Compatibility
app.get('/api/restaurant-portal/my-restaurant', authenticate, authorize('restaurant', 'admin'), restaurantController.getMyRestaurant);
app.put('/api/restaurant-portal/status', authenticate, authorize('restaurant', 'admin'), restaurantController.updateStatus);
app.get('/api/restaurant-portal/orders', authenticate, authorize('restaurant', 'admin'), restaurantController.getRestaurantOrders);
app.put('/api/restaurant-portal/orders/:id/status', authenticate, authorize('restaurant', 'admin'), restaurantController.updateOrderStatus);
app.get('/api/restaurant-portal/menu', authenticate, authorize('restaurant', 'admin'), restaurantController.getRestaurantMenu);
app.post('/api/restaurant-portal/menu/item', authenticate, authorize('restaurant', 'admin'), upload.single('image'), foodController.addFood);
app.put('/api/restaurant-portal/menu/item/:id', authenticate, authorize('restaurant', 'admin'), upload.single('image'), foodController.updateFood);
app.delete('/api/restaurant-portal/menu/item/:id', authenticate, authorize('restaurant', 'admin'), foodController.deleteFood);
app.get('/api/restaurant-portal/analytics', authenticate, authorize('restaurant', 'admin'), restaurantController.getAnalytics);
app.get('/api/restaurant-portal/reviews', authenticate, authorize('restaurant', 'admin'), restaurantController.getRestaurantReviews);
app.put('/api/restaurant-portal/reviews/:id/reply', authenticate, authorize('restaurant', 'admin'), restaurantController.replyToReview);

app.get('/api/delivery-portal/profile', authenticate, authorize('delivery', 'admin'), deliveryController.getProfile);
app.put('/api/delivery-portal/status', authenticate, authorize('delivery', 'admin'), deliveryController.updateStatus);
app.get('/api/delivery-portal/available-jobs', authenticate, authorize('delivery', 'admin'), deliveryController.getAvailableJobs);
app.post('/api/delivery-portal/accept-job/:orderId', authenticate, authorize('delivery', 'admin'), deliveryController.acceptJob);
app.put('/api/delivery-portal/orders/:id/status', authenticate, authorize('delivery', 'admin'), deliveryController.updateDeliveryStatus);
app.put('/api/delivery-portal/location', authenticate, authorize('delivery', 'admin'), deliveryController.updateLocation);
app.get('/api/delivery-portal/history', authenticate, authorize('delivery', 'admin'), deliveryController.getHistory);

// Health check endpoints (Render / Railway / Load balancer compatible)
async function healthHandler(req, res) {
  try {
    await pool.query('SELECT 1 AS ok');
    return res.json({
      status: 'online',
      platform: 'SNAKKY',
      database: 'MySQL',
      dbStatus: 'connected',
      environment: process.env.NODE_ENV || 'development',
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error('Health check DB failure:', err.message);
    return res.status(503).json({
      status: 'degraded',
      platform: 'SNAKKY',
      database: 'MySQL',
      dbStatus: 'disconnected',
      ...(isProduction ? {} : { error: err.message }),
      timestamp: new Date().toISOString()
    });
  }
}

app.get('/api/health', healthHandler);
app.get('/health', healthHandler);

// 404 Route Handler
app.use((req, res) => {
  res.status(404).json({ success: false, error: `Endpoint ${req.method} ${req.url} not found.` });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err);
  if (err.name === 'MulterError') {
    return res.status(400).json({
      success: false,
      error: err.code === 'LIMIT_FILE_SIZE' ? 'Uploaded file exceeds the maximum allowed size.' : err.message
    });
  }
  const status = err.status || 500;
  const message = status >= 500 && isProduction
    ? 'Internal server error.'
    : (err.message || 'Internal server error.');
  res.status(status).json({
    success: false,
    error: message
  });
});

// Socket.IO event handling
io.on('connection', (socket) => {
  const origin = socket.handshake.headers.origin || 'none';
  const transport = socket.conn?.transport?.name || 'unknown';
  console.log(`⚡ Socket client connected: ${socket.id} [transport=${transport}, origin=${origin}]`);

  socket.conn?.on('upgrade', (upgradedTransport) => {
    console.log(`🔄 Socket ${socket.id} upgraded transport to ${upgradedTransport.name}`);
  });

  socket.on('error', (err) => {
    console.warn(`Socket error (${socket.id}):`, err?.message || err);
  });

  socket.on('join:order', (orderId) => {
    socket.join(`order_${orderId}`);
    console.log(`Socket ${socket.id} joined order_${orderId}`);
  });

  socket.on('join:restaurant', (restaurantId) => {
    socket.join(`restaurant_${restaurantId}`);
    console.log(`Socket ${socket.id} joined restaurant_${restaurantId}`);
  });

  socket.on('join:delivery', (partnerId) => {
    socket.join(`delivery_${partnerId}`);
    console.log(`Socket ${socket.id} joined delivery_${partnerId}`);
  });

  socket.on('join:admin', () => {
    socket.join('admin_room');
    console.log(`Socket ${socket.id} joined admin_room`);
  });

  socket.on('join:user', (userId) => {
    if (userId) {
      socket.join(`user_${userId}`);
    }
  });

  socket.on('delivery:send_location', (data) => {
    const { orderId, latitude, longitude } = data || {};
    if (orderId) {
      io.to(`order_${orderId}`).emit('delivery:location_update', {
        latitude,
        longitude,
        timestamp: Date.now()
      });
    }
  });

  socket.on('disconnect', () => {
    console.log(`Socket client disconnected: ${socket.id}`);
  });
});

// ==========================================
// SERVER STARTUP & GRACEFUL SHUTDOWN
// ==========================================
const PORT = parseInt(process.env.PORT, 10) || 5000;
let isShuttingDown = false;

async function startServer() {
  if (process.env.AUTO_INIT_DB !== 'false') {
    try {
      await initDB();
    } catch (err) {
      console.error('⚠️  Database initialization failed on startup:', err.message);
      console.error('   Verify DB_HOST / MYSQLHOST and MySQL service availability.');
    }
  }

  server.listen(PORT, '0.0.0.0', async () => {
    await testConnection();
    const envLabel = process.env.NODE_ENV || 'development';
    console.log(`🍕 SNAKKY Backend & Socket.IO server running on port ${PORT} [${envLabel}]`);
  });
}

async function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\n🛑 Received ${signal}. Shutting down SNAKKY server gracefully...`);

  const forceTimer = setTimeout(() => {
    console.error('⏰ Graceful shutdown timed out after 10s, forcing exit.');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    io.close();
  } catch (_) {}

  server.close(async () => {
    await closePool();
    clearTimeout(forceTimer);
    console.log('👋 SNAKKY server exited cleanly.');
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  console.error('❌ Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('❌ Uncaught Exception:', err);
  gracefulShutdown('uncaughtException');
});

// Render reverse-proxy keep-alive timeouts (prevents intermittent 502s)
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

startServer();
