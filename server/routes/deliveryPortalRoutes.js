const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');

router.use(authenticateToken);
router.use(requireRole('delivery', 'admin'));

// Helper to get delivery partner record
function getDeliveryPartner(userId, role) {
  if (role === 'admin') {
    return db.prepare('SELECT dp.*, u.name, u.phone, u.avatar FROM delivery_partners dp JOIN users u ON dp.user_id = u.id LIMIT 1').get();
  }
  return db.prepare('SELECT dp.*, u.name, u.phone, u.avatar FROM delivery_partners dp JOIN users u ON dp.user_id = u.id WHERE dp.user_id = ?').get(userId);
}

// Get Profile & Current Active Order
router.get('/profile', (req, res) => {
  const partner = getDeliveryPartner(req.user.id, req.user.role);
  if (!partner) {
    return res.status(404).json({ error: 'Delivery partner record not found' });
  }

  let activeOrder = null;
  if (partner.active_order_id) {
    activeOrder = db.prepare(`
      SELECT o.*,
             r.name as restaurant_name, r.address as restaurant_address, r.phone as restaurant_phone,
             r.latitude as restaurant_lat, r.longitude as restaurant_lng,
             u.name as customer_name, u.phone as customer_phone
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      JOIN users u ON o.user_id = u.id
      WHERE o.id = ?
    `).get(partner.active_order_id);

    if (activeOrder) {
      activeOrder.items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(activeOrder.id);
    }
  }

  res.json({
    partner,
    activeOrder
  });
});

// Toggle Online / Offline status
router.put('/status', (req, res) => {
  const partner = getDeliveryPartner(req.user.id, req.user.role);
  if (!partner) return res.status(404).json({ error: 'Delivery partner record not found' });

  const { is_online } = req.body;
  db.prepare('UPDATE delivery_partners SET is_online = ? WHERE id = ?').run(is_online ? 1 : 0, partner.id);
  res.json({ message: `Duty status updated to ${is_online ? 'ONLINE' : 'OFFLINE'}`, is_online });
});

// Available delivery jobs (Orders ready for pickup without an assigned rider)
router.get('/available-jobs', (req, res) => {
  const jobs = db.prepare(`
    SELECT o.id, o.restaurant_id, o.delivery_address, o.grand_total, o.payment_method, o.created_at,
           r.name as restaurant_name, r.address as restaurant_address, r.latitude as restaurant_lat, r.longitude as restaurant_lng,
           (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) as item_count
    FROM orders o
    JOIN restaurants r ON o.restaurant_id = r.id
    WHERE o.status IN ('ready_for_pickup', 'preparing') AND o.delivery_partner_id IS NULL
    ORDER BY o.created_at ASC
  `).all();

  res.json(jobs);
});

// Accept delivery request
router.post('/accept-job/:orderId', (req, res) => {
  const partner = getDeliveryPartner(req.user.id, req.user.role);
  if (!partner) return res.status(404).json({ error: 'Delivery partner record not found' });

  const { orderId } = req.params;
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  if (order.delivery_partner_id && order.delivery_partner_id !== partner.id) {
    return res.status(400).json({ error: 'This delivery job was already accepted by another partner' });
  }

  db.prepare(`
    UPDATE orders
    SET delivery_partner_id = ?, status = 'delivery_partner_assigned', updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(partner.id, orderId);

  db.prepare(`
    UPDATE delivery_partners
    SET is_available = 0, active_order_id = ?
    WHERE id = ?
  `).run(orderId, partner.id);

  if (req.io) {
    req.io.to(`order_${orderId}`).emit('order:status_update', {
      orderId,
      status: 'delivery_partner_assigned',
      partnerName: partner.name,
      partnerPhone: partner.phone
    });
  }

  res.json({ message: 'Delivery job accepted successfully!', orderId });
});

// Update delivery progress status (e.g. 'picked_up', 'out_for_delivery', 'delivered')
router.put('/orders/:id/status', (req, res) => {
  const partner = getDeliveryPartner(req.user.id, req.user.role);
  if (!partner) return res.status(404).json({ error: 'Delivery partner not found' });

  const { id } = req.params;
  const { status } = req.body;
  // valid: 'picked_up', 'out_for_delivery', 'delivered'

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  db.prepare(`
    UPDATE orders
    SET status = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(status, id);

  if (status === 'delivered') {
    // Mark delivery partner as available again, credit delivery trip & earnings (₹50 per delivery)
    db.prepare(`
      UPDATE delivery_partners
      SET is_available = 1,
          active_order_id = NULL,
          total_deliveries = total_deliveries + 1,
          total_earnings = total_earnings + 50
      WHERE id = ?
    `).run(partner.id);

    // If COD, mark payment as paid upon delivery
    if (order.payment_method === 'COD') {
      db.prepare("UPDATE orders SET payment_status = 'paid' WHERE id = ?").run(id);
      db.prepare("UPDATE payments SET status = 'paid' WHERE order_id = ?").run(id);
    }
  }

  if (req.io) {
    req.io.to(`order_${id}`).emit('order:status_update', {
      orderId: id,
      status,
      timestamp: new Date().toISOString()
    });
    req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:order_status_change', { orderId: id, status });
    req.io.to('admin_room').emit('admin:order_updated', { orderId: id, status });
  }

  res.json({ message: `Order status updated to ${status}` });
});

// Update rider live GPS location (simulation or real)
router.put('/location', (req, res) => {
  const partner = getDeliveryPartner(req.user.id, req.user.role);
  if (!partner) return res.status(404).json({ error: 'Delivery partner not found' });

  const { latitude, longitude, orderId } = req.body;
  if (!latitude || !longitude) {
    return res.status(400).json({ error: 'Latitude and longitude required' });
  }

  db.prepare('UPDATE delivery_partners SET current_lat = ?, current_lng = ? WHERE id = ?').run(latitude, longitude, partner.id);

  if (req.io && orderId) {
    req.io.to(`order_${orderId}`).emit('delivery:location_update', {
      orderId,
      latitude,
      longitude,
      partnerId: partner.id
    });
  }

  res.json({ message: 'Location updated', latitude, longitude });
});

// Trip History & Earnings
router.get('/history', (req, res) => {
  const partner = getDeliveryPartner(req.user.id, req.user.role);
  if (!partner) return res.status(404).json({ error: 'Delivery partner not found' });

  const trips = db.prepare(`
    SELECT o.id, o.grand_total, o.created_at, o.updated_at, o.payment_method,
           r.name as restaurant_name, o.delivery_address
    FROM orders o
    JOIN restaurants r ON o.restaurant_id = r.id
    WHERE o.delivery_partner_id = ? AND o.status = 'delivered'
    ORDER BY o.updated_at DESC
  `).all(partner.id);

  res.json({
    trips,
    summary: {
      totalDeliveries: partner.total_deliveries,
      totalEarnings: partner.total_earnings,
      todayEarnings: partner.total_deliveries > 0 ? (trips.length * 50) : 0,
      rating: partner.rating
    }
  });
});

module.exports = router;
