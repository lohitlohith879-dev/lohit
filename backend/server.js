const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '.env') });

const { testConnection } = require('./config/db');

// Route Handlers
const authRoutes = require('./routes/authRoutes');
const foodRoutes = require('./routes/foodRoutes');
const restaurantRoutes = require('./routes/restaurantRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const deliveryRoutes = require('./routes/deliveryRoutes');
const adminRoutes = require('./routes/adminRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const foodController = require('./controllers/foodController');
const restaurantController = require('./controllers/restaurantController');
const deliveryController = require('./controllers/deliveryController');
const { authenticate, authorize } = require('./middleware/authMiddleware');
const { pool } = require('./config/db');

const app = express();
const server = http.createServer(app);

// Socket.IO configuration
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  }
});
app.set('io', io);

// Security & Parsing Middlewares
app.use(helmet({
  crossOriginResourcePolicy: false // Allow cross-origin images for frontend preview
}));

app.use(cors({
  origin: '*',
  credentials: true
}));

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
      razorpay_key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_REPLACE_ME'
    };
    const secretKeys = new Set(['razorpay_key_secret', 'razorpay_webhook_secret']);
    rows.forEach(r => {
      if (!secretKeys.has(r.key_name)) {
        settings[r.key_name] = r.value;
      }
    });
    payRows.forEach(r => {
      if (!secretKeys.has(r.setting_key)) {
        settings[r.setting_key] = r.setting_value;
      }
    });
    return res.json({ success: true, ...settings });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Category endpoints
app.get('/api/categories', foodController.getCategories);

// Favorites endpoints (mapped for customer convenience)
app.post('/api/favorites/toggle', authenticate, async (req, res) => {
  try {
    const { restaurantId } = req.body;
    const [existing] = await pool.query('SELECT * FROM favorites WHERE user_id = ? AND restaurant_id = ?', [req.user.id, restaurantId]);
    if (existing.length > 0) {
      await pool.query('DELETE FROM favorites WHERE user_id = ? AND restaurant_id = ?', [req.user.id, restaurantId]);
      return res.json({ success: true, isFavorite: false });
    } else {
      await pool.query('INSERT INTO favorites (user_id, restaurant_id) VALUES (?, ?)', [req.user.id, restaurantId]);
      return res.json({ success: true, isFavorite: true });
    }
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/favorites', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.* FROM restaurants r
      JOIN favorites f ON r.id = f.restaurant_id
      WHERE f.user_id = ?
    `, [req.user.id]);
    return res.json(rows.map(r => ({
      ...r,
      cuisines: typeof r.cuisines === 'string' ? JSON.parse(r.cuisines || '[]') : (r.cuisines || [])
    })));
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Portal Aliases for Seamless Frontend Compatibility
app.get('/api/restaurant-portal/my-restaurant', authenticate, authorize('restaurant', 'admin'), restaurantController.getMyRestaurant);
app.put('/api/restaurant-portal/status', authenticate, authorize('restaurant', 'admin'), restaurantController.updateStatus);
app.get('/api/restaurant-portal/orders', authenticate, authorize('restaurant', 'admin'), restaurantController.getRestaurantOrders);
app.put('/api/restaurant-portal/orders/:id/status', authenticate, authorize('restaurant', 'admin'), restaurantController.updateOrderStatus);
app.get('/api/restaurant-portal/menu', authenticate, authorize('restaurant', 'admin'), restaurantController.getRestaurantMenu);
app.post('/api/restaurant-portal/menu/item', authenticate, authorize('restaurant', 'admin'), foodController.addFood);
app.put('/api/restaurant-portal/menu/item/:id', authenticate, authorize('restaurant', 'admin'), foodController.updateFood);
app.delete('/api/restaurant-portal/menu/item/:id', authenticate, authorize('restaurant', 'admin'), foodController.deleteFood);
app.get('/api/restaurant-portal/analytics', authenticate, authorize('restaurant', 'admin'), restaurantController.getAnalytics);

app.get('/api/delivery-portal/profile', authenticate, authorize('delivery', 'admin'), deliveryController.getProfile);
app.put('/api/delivery-portal/status', authenticate, authorize('delivery', 'admin'), deliveryController.updateStatus);
app.get('/api/delivery-portal/available-jobs', authenticate, authorize('delivery', 'admin'), deliveryController.getAvailableJobs);
app.post('/api/delivery-portal/accept-job/:orderId', authenticate, authorize('delivery', 'admin'), deliveryController.acceptJob);
app.put('/api/delivery-portal/orders/:id/status', authenticate, authorize('delivery', 'admin'), deliveryController.updateDeliveryStatus);
app.put('/api/delivery-portal/location', authenticate, authorize('delivery', 'admin'), deliveryController.updateLocation);
app.get('/api/delivery-portal/history', authenticate, authorize('delivery', 'admin'), deliveryController.getHistory);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    platform: 'SNAKKY',
    database: 'MySQL',
    timestamp: new Date().toISOString()
  });
});

// 404 Route Handler
app.use((req, res) => {
  res.status(404).json({ success: false, error: `Endpoint ${req.method} ${req.url} not found.` });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal server error.'
  });
});

// Socket.IO event handling
io.on('connection', (socket) => {
  console.log(`⚡ Socket client connected: ${socket.id}`);

  // Join Order Room
  socket.on('join:order', (orderId) => {
    socket.join(`order_${orderId}`);
    console.log(`Socket ${socket.id} joined order_${orderId}`);
  });

  // Join Restaurant Room
  socket.on('join:restaurant', (restaurantId) => {
    socket.join(`restaurant_${restaurantId}`);
    console.log(`Socket ${socket.id} joined restaurant_${restaurantId}`);
  });

  // Join Delivery Partner Room
  socket.on('join:delivery', (partnerId) => {
    socket.join(`delivery_${partnerId}`);
    console.log(`Socket ${socket.id} joined delivery_${partnerId}`);
  });

  // Join Super Admin Room
  socket.on('join:admin', () => {
    socket.join('admin_room');
    console.log(`Socket ${socket.id} joined admin_room`);
  });

  // Live Location Update Relay
  socket.on('delivery:send_location', (data) => {
    const { orderId, latitude, longitude } = data;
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

const PORT = process.env.PORT || 5000;

server.listen(PORT, async () => {
  await testConnection();
  console.log(`🍕 SNAKKY Backend & Socket.IO server running on http://localhost:${PORT}`);
});
