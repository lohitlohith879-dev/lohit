const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

const authRoutes = require('./routes/authRoutes');
const restaurantRoutes = require('./routes/restaurantRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const restaurantPortalRoutes = require('./routes/restaurantPortalRoutes');
const deliveryPortalRoutes = require('./routes/deliveryPortalRoutes');
const adminRoutes = require('./routes/adminRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const db = require('./db');

const app = express();
const server = http.createServer(app);

// ─── CORS ─────────────────────────────────────────────────────────────────────
// FRONTEND_URL env var should be set to the Vercel deployment URL in production.
// Multiple origins are supported (comma-separated).
const rawOrigins = process.env.FRONTEND_URL || 'http://localhost:5173';
const allowedOrigins = rawOrigins.split(',').map(o => o.trim()).filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, Postman)
    if (!origin) return callback(null, true);
    if (
      allowedOrigins.includes('*') ||
      allowedOrigins.includes(origin) ||
      process.env.NODE_ENV !== 'production'
    ) {
      return callback(null, true);
    }
    return callback(new Error(`CORS: origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-razorpay-signature']
};

app.use(cors(corsOptions));
// Handle pre-flight requests for all routes
app.options('/{*path}', cors(corsOptions));

// ─── Socket.IO (production: allow same origins as CORS) ───────────────────────
const io = new Server(server, {
  cors: {
    origin: allowedOrigins.includes('*') ? '*' : allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true
  },
  transports: ['websocket', 'polling'],
  pingTimeout: 60000,
  pingInterval: 25000
});

// ─── Security middlewares ──────────────────────────────────────────────────────
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

// ─── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json({
  limit: '10mb',
  verify: (req, res, buf) => { req.rawBody = buf; } // needed for webhook HMAC
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── Rate limiting ────────────────────────────────────────────────────────────
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later.' }
});
app.use('/api', limiter);

// ─── Static uploads (local fallback) ──────────────────────────────────────────
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ─── Attach Socket.IO to req ──────────────────────────────────────────────────
app.use((req, res, next) => {
  req.io = io;
  next();
});

// ─── API Routes ───────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api', restaurantRoutes);         // /api/restaurants, /api/categories, /api/food, /api/favorites
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/restaurant-portal', restaurantPortalRoutes);
app.use('/api/delivery-portal', deliveryPortalRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/payments', paymentRoutes);

// ─── Public platform settings (used by frontend checkout) ─────────────────────
app.get('/api/platform/settings', async (req, res) => {
  try {
    const rows = await db.getAll('SELECT key, value FROM settings');
    const map = {};
    rows.forEach(r => { map[r.key] = r.value; });

    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    const isConfigured = keyId.startsWith('rzp_') &&
      !['REPLACE_ME', 'YOUR_KEY'].some(m => keyId.includes(m) || keySecret.includes(m));

    return res.json({
      success: true,
      upi_enabled: map.upi_enabled || 'true',
      manual_upi_enabled: map.manual_upi_enabled || 'true',
      razorpay_enabled: map.razorpay_enabled || 'true',
      upi_id: map.upi_id || '',
      upi_merchant_name: map.upi_merchant_name || 'SNAKKY',
      upi_qr_image: map.upi_qr_image || '',
      upi_qr_enabled: map.upi_qr_enabled || 'true',
      cod_enabled: map.cod_enabled || 'true',
      card_enabled: map.card_enabled || 'true',
      netbanking_enabled: map.netbanking_enabled || 'true',
      delivery_fee: map.delivery_fee || '35',
      platform_fee: map.platform_fee || '5',
      gst_rate: map.gst_rate || '5',
      payment_instructions: map.payment_instructions || 'Pay via UPI and enter your UTR reference number.',
      razorpay_key_id: isConfigured ? keyId : ''
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  try {
    await db.getOne('SELECT 1 AS ok');
    res.json({
      status: 'online',
      platform: 'SNAKKY',
      database: 'PostgreSQL (Neon)',
      version: '2.0.0',
      timestamp: new Date().toISOString(),
      env: process.env.NODE_ENV || 'development'
    });
  } catch (err) {
    res.status(503).json({
      status: 'degraded',
      platform: 'SNAKKY',
      database: 'PostgreSQL (Neon) — disconnected',
      error: err.message,
      timestamp: new Date().toISOString()
    });
  }
});

// ─── 404 handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, error: `Endpoint ${req.method} ${req.url} not found.` });
});

// ─── Global error handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(err.status || 500).json({ success: false, error: err.message || 'Internal server error.' });
});

// ─── Socket.IO handlers ───────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`⚡ Socket connected: ${socket.id}`);

  socket.on('join:order', (orderId) => {
    socket.join(`order_${orderId}`);
    console.log(`Socket ${socket.id} → order_${orderId}`);
  });

  socket.on('join:restaurant', (restaurantId) => {
    socket.join(`restaurant_${restaurantId}`);
  });

  socket.on('join:delivery', (partnerId) => {
    socket.join(`delivery_${partnerId}`);
  });

  socket.on('join:admin', () => {
    socket.join('admin_room');
  });

  socket.on('delivery:send_location', (data) => {
    const { orderId, latitude, longitude, heading } = data;
    if (orderId) {
      io.to(`order_${orderId}`).emit('delivery:location_update', {
        latitude, longitude, heading: heading || 0, timestamp: Date.now()
      });
    }
  });

  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${socket.id}`);
  });
});

// ─── Start server after verifying Neon PostgreSQL & initializing schema ─────
const PORT = process.env.PORT || 5099;

async function startServer() {
  try {
    await db.verifyConnection();
    await db.initDB();
    server.listen(PORT, () => {
      console.log(`🍕 SNAKKY Backend (Neon PostgreSQL) running on port ${PORT}`);
      console.log(`   NODE_ENV: ${process.env.NODE_ENV || 'development'}`);
      console.log(`   CORS origins: ${allowedOrigins.join(', ')}`);
    });
  } catch (err) {
    console.error('❌ Failed to start SNAKKY backend:', err.message);
    process.exit(1);
  }
}

startServer();
