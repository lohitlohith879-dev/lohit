const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');

router.use(authenticateToken);
router.use(requireRole('delivery', 'admin'));

async function getDeliveryPartner(userId, role) {
  if (role === 'admin') {
    return db.getOne(
      'SELECT dp.*, u.name, u.phone, u.avatar FROM delivery_partners dp JOIN users u ON dp.user_id = u.id LIMIT 1'
    );
  }
  return db.getOne(
    'SELECT dp.*, u.name, u.phone, u.avatar FROM delivery_partners dp JOIN users u ON dp.user_id = u.id WHERE dp.user_id = $1',
    [userId]
  );
}

// Get Profile & Current Active Order
router.get('/profile', async (req, res) => {
  try {
    const partner = await getDeliveryPartner(req.user.id, req.user.role);
    if (!partner) {
      return res.status(404).json({ error: 'Delivery partner record not found' });
    }

    let activeOrder = null;
    if (partner.active_order_id) {
      activeOrder = await db.getOne(
        `SELECT o.*,
                r.name AS restaurant_name, r.address AS restaurant_address, r.phone AS restaurant_phone,
                r.latitude AS restaurant_lat, r.longitude AS restaurant_lng,
                u.name AS customer_name, u.phone AS customer_phone
         FROM orders o
         JOIN restaurants r ON o.restaurant_id = r.id
         JOIN users u ON o.user_id = u.id
         WHERE o.id = $1`,
        [partner.active_order_id]
      );

      if (activeOrder) {
        activeOrder.items = await db.getAll('SELECT * FROM order_items WHERE order_id = $1', [activeOrder.id]);
      }
    }

    res.json({
      partner,
      activeOrder
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load delivery partner profile' });
  }
});

// Toggle Online / Offline status
router.put('/status', async (req, res) => {
  try {
    const partner = await getDeliveryPartner(req.user.id, req.user.role);
    if (!partner) return res.status(404).json({ error: 'Delivery partner record not found' });

    const { is_online } = req.body;
    await db.run('UPDATE delivery_partners SET is_online = $1 WHERE id = $2', [is_online ? 1 : 0, partner.id]);
    res.json({ message: `Duty status updated to ${is_online ? 'ONLINE' : 'OFFLINE'}`, is_online });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update duty status' });
  }
});

// Available delivery jobs
router.get('/available-jobs', async (req, res) => {
  try {
    const jobs = await db.getAll(
      `SELECT o.id, o.restaurant_id, o.delivery_address, o.grand_total, o.payment_method, o.created_at,
              r.name AS restaurant_name, r.address AS restaurant_address, r.latitude AS restaurant_lat, r.longitude AS restaurant_lng,
              (SELECT COUNT(*)::int FROM order_items WHERE order_id = o.id) AS item_count
       FROM orders o
       JOIN restaurants r ON o.restaurant_id = r.id
       WHERE o.status IN ('ready_for_pickup', 'preparing') AND o.delivery_partner_id IS NULL
       ORDER BY o.created_at ASC`
    );

    res.json(jobs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch available jobs' });
  }
});

// Accept delivery request
router.post('/accept-job/:orderId', async (req, res) => {
  try {
    const partner = await getDeliveryPartner(req.user.id, req.user.role);
    if (!partner) return res.status(404).json({ error: 'Delivery partner record not found' });

    const { orderId } = req.params;
    const order = await db.getOne('SELECT * FROM orders WHERE id = $1', [orderId]);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (order.delivery_partner_id && order.delivery_partner_id !== partner.id) {
      return res.status(400).json({ error: 'This delivery job was already accepted by another partner' });
    }

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE orders
         SET delivery_partner_id = $1, status = 'delivery_partner_assigned', updated_at = NOW()
         WHERE id = $2`,
        [partner.id, orderId]
      );

      await tx.run(
        `UPDATE delivery_partners
         SET is_available = 0, active_order_id = $1
         WHERE id = $2`,
        [orderId, partner.id]
      );
    });

    if (req.io) {
      req.io.to(`order_${orderId}`).emit('order:status_update', {
        orderId,
        status: 'delivery_partner_assigned',
        partnerName: partner.name,
        partnerPhone: partner.phone
      });
    }

    res.json({ message: 'Delivery job accepted successfully!', orderId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to accept delivery job' });
  }
});

// Update delivery progress status
router.put('/orders/:id/status', async (req, res) => {
  try {
    const partner = await getDeliveryPartner(req.user.id, req.user.role);
    if (!partner) return res.status(404).json({ error: 'Delivery partner not found' });

    const { id } = req.params;
    const { status } = req.body;

    const order = await db.getOne('SELECT * FROM orders WHERE id = $1', [id]);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE orders
         SET status = $1, updated_at = NOW()
         WHERE id = $2`,
        [status, id]
      );

      if (status === 'delivered') {
        await tx.run(
          `UPDATE delivery_partners
           SET is_available = 1,
               active_order_id = NULL,
               total_deliveries = total_deliveries + 1,
               total_earnings = total_earnings + 50
           WHERE id = $1`,
          [partner.id]
        );

        if (order.payment_method === 'COD') {
          await tx.run(`UPDATE orders SET payment_status = 'paid' WHERE id = $1`, [id]);
          await tx.run(`UPDATE payments SET status = 'paid' WHERE order_id = $1`, [id]);
        }
      }
    });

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
  } catch (err) {
    res.status(500).json({ error: 'Failed to update delivery status' });
  }
});

// Update rider live GPS location
router.put('/location', async (req, res) => {
  try {
    const partner = await getDeliveryPartner(req.user.id, req.user.role);
    if (!partner) return res.status(404).json({ error: 'Delivery partner not found' });

    const { latitude, longitude, orderId } = req.body;
    if (!latitude || !longitude) {
      return res.status(400).json({ error: 'Latitude and longitude required' });
    }

    await db.run('UPDATE delivery_partners SET current_lat = $1, current_lng = $2 WHERE id = $3', [latitude, longitude, partner.id]);

    if (req.io && orderId) {
      req.io.to(`order_${orderId}`).emit('delivery:location_update', {
        orderId,
        latitude,
        longitude,
        partnerId: partner.id
      });
    }

    res.json({ message: 'Location updated', latitude, longitude });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update location' });
  }
});

// Trip History & Earnings
router.get('/history', async (req, res) => {
  try {
    const partner = await getDeliveryPartner(req.user.id, req.user.role);
    if (!partner) return res.status(404).json({ error: 'Delivery partner not found' });

    const trips = await db.getAll(
      `SELECT o.id, o.grand_total, o.created_at, o.updated_at, o.payment_method,
              r.name AS restaurant_name, o.delivery_address
       FROM orders o
       JOIN restaurants r ON o.restaurant_id = r.id
       WHERE o.delivery_partner_id = $1 AND o.status = 'delivered'
       ORDER BY o.updated_at DESC`,
      [partner.id]
    );

    res.json({
      trips,
      summary: {
        totalDeliveries: partner.total_deliveries,
        totalEarnings: partner.total_earnings,
        todayEarnings: partner.total_deliveries > 0 ? (trips.length * 50) : 0,
        rating: partner.rating
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch trip history' });
  }
});

module.exports = router;
