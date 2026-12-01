const { pool } = require('../config/db');
const { notifyUser } = require('../utils/notificationHelper');

/**
 * Get Delivery Partner Profile & Current Active Order
 */
exports.getProfile = async (req, res) => {
  try {
    let dpQuery = 'SELECT dp.*, u.name, u.phone, u.avatar, u.email FROM delivery_partners dp JOIN users u ON dp.user_id = u.id WHERE dp.user_id = ?';
    let params = [req.user.id];

    if (req.user.role === 'admin') {
      dpQuery = 'SELECT dp.*, u.name, u.phone, u.avatar, u.email FROM delivery_partners dp JOIN users u ON dp.user_id = u.id LIMIT 1';
      params = [];
    }

    const [dps] = await pool.query(dpQuery, params);
    if (dps.length === 0) {
      return res.status(404).json({ success: false, error: 'Delivery partner record not found.' });
    }

    const partner = dps[0];

    // Find active order assigned to this partner
    const [orders] = await pool.query(`
      SELECT o.*,
             r.name as restaurant_name, r.address as restaurant_address, r.phone as restaurant_phone,
             r.latitude as restaurant_lat, r.longitude as restaurant_lng,
             u.name as customer_name, u.phone as customer_phone
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      JOIN users u ON o.user_id = u.id
      WHERE o.delivery_partner_id = ? AND o.status IN ('delivery_partner_assigned', 'picked_up', 'out_for_delivery')
      LIMIT 1
    `, [partner.id]);

    let activeOrder = null;
    if (orders.length > 0) {
      activeOrder = orders[0];
      const [items] = await pool.query('SELECT * FROM order_items WHERE order_id = ?', [activeOrder.id]);
      activeOrder.items = items;
    }

    return res.json({
      partner,
      activeOrder
    });
  } catch (error) {
    console.error('Get delivery profile error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve delivery partner profile.' });
  }
};

/**
 * Toggle Duty Status (Online / Offline)
 */
exports.updateStatus = async (req, res) => {
  try {
    const { is_online } = req.body;
    let query = 'UPDATE delivery_partners SET is_online = ? WHERE user_id = ?';
    let params = [is_online ? 1 : 0, req.user.id];

    if (req.user.role === 'admin') {
      query = 'UPDATE delivery_partners SET is_online = ? WHERE id = (SELECT id FROM (SELECT id FROM delivery_partners LIMIT 1) as t)';
      params = [is_online ? 1 : 0];
    }

    await pool.query(query, params);
    return res.json({
      success: true,
      message: `Duty status updated to ${is_online ? 'ONLINE' : 'OFFLINE'}.`,
      is_online
    });
  } catch (error) {
    console.error('Update delivery status error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update duty status.' });
  }
};

/**
 * Get Available Jobs (Orders ready for delivery pickup without assigned rider)
 */
exports.getAvailableJobs = async (req, res) => {
  try {
    const [jobs] = await pool.query(`
      SELECT o.id, o.order_number, o.restaurant_id, o.delivery_address, o.grand_total, o.payment_method, o.created_at,
             r.name as restaurant_name, r.address as restaurant_address, r.latitude as restaurant_lat, r.longitude as restaurant_lng,
             (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) as item_count
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      WHERE o.status IN ('ready_for_pickup', 'preparing') AND o.delivery_partner_id IS NULL
      ORDER BY o.created_at ASC
    `);

    return res.json(jobs);
  } catch (error) {
    console.error('Get available jobs error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve available jobs.' });
  }
};

/**
 * Accept Delivery Job
 */
exports.acceptJob = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { orderId } = req.params;
    const isNumeric = /^\d+$/.test(orderId);

    // Get rider
    let riderId;
    if (req.user.role === 'admin') {
      const [dps] = await connection.query('SELECT id FROM delivery_partners LIMIT 1');
      if (dps.length > 0) riderId = dps[0].id;
    } else {
      const [dps] = await connection.query('SELECT id FROM delivery_partners WHERE user_id = ?', [req.user.id]);
      if (dps.length > 0) riderId = dps[0].id;
    }

    if (!riderId) {
      connection.release();
      return res.status(404).json({ success: false, error: 'Delivery partner record not found.' });
    }

    await connection.beginTransaction();

    const [orders] = await connection.query(
      `SELECT * FROM orders WHERE ${isNumeric ? 'id = ?' : 'order_number = ?'} FOR UPDATE`,
      [orderId]
    );

    if (orders.length === 0) {
      await connection.rollback();
      connection.release();
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const order = orders[0];

    if (order.delivery_partner_id && order.delivery_partner_id !== riderId) {
      await connection.rollback();
      connection.release();
      return res.status(400).json({ success: false, error: 'This delivery job was already accepted by another partner.' });
    }

    await connection.query(
      'UPDATE orders SET delivery_partner_id = ?, status = "delivery_partner_assigned", updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [riderId, order.id]
    );

    await connection.query(
      'UPDATE delivery_partners SET is_available = FALSE WHERE id = ?',
      [riderId]
    );

    await connection.commit();
    connection.release();

    if (req.io) {
      req.io.to(`order_${order.order_number}`).emit('order:status_update', {
        orderId: order.order_number,
        status: 'delivery_partner_assigned',
        delivery_partner_id: riderId
      });
    }

    await notifyUser(req, {
      userId: order.user_id,
      title: 'Delivery Partner Assigned! 🛵',
      message: `A Snakky rider has been assigned to pick up your order #${order.order_number}.`,
      type: 'order',
      link: `/track/${order.order_number}`
    });

    return res.json({
      success: true,
      message: 'Delivery job accepted successfully.',
      orderId: order.order_number
    });
  } catch (error) {
    await connection.rollback();
    connection.release();
    console.error('Accept job error:', error);
    return res.status(500).json({ success: false, error: 'Failed to accept delivery job.' });
  }
};

/**
 * Update Delivery Progress (picked_up, out_for_delivery, delivered)
 */
exports.updateDeliveryStatus = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
    const { status } = req.body;
    const isNumeric = /^\d+$/.test(id);

    await connection.beginTransaction();

    const [orders] = await connection.query(
      `SELECT * FROM orders WHERE ${isNumeric ? 'id = ?' : 'order_number = ?'} FOR UPDATE`,
      [id]
    );

    if (orders.length === 0) {
      await connection.rollback();
      connection.release();
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const order = orders[0];

    await connection.query(
      'UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [status, order.id]
    );

    if (status === 'delivered') {
      // Credit ₹50 to delivery partner, increment completed deliveries, reset availability
      if (order.delivery_partner_id) {
        await connection.query(`
          UPDATE delivery_partners
          SET is_available = TRUE,
              total_deliveries = total_deliveries + 1,
              total_earnings = total_earnings + 50.00
          WHERE id = ?
        `, [order.delivery_partner_id]);
      }

      // If COD, mark payment as paid upon delivery
      if (order.payment_method === 'COD') {
        await connection.query('UPDATE orders SET payment_status = "paid" WHERE id = ?', [order.id]);
        await connection.query(
          'UPDATE payments SET status = "paid", verification_status = "verified", captured_at = COALESCE(captured_at, CURRENT_TIMESTAMP) WHERE order_id = ? AND payment_method = "COD"',
          [order.id]
        );
      }
    }

    await connection.commit();
    connection.release();

    if (req.io) {
      req.io.to(`order_${order.order_number}`).emit('order:status_update', {
        orderId: order.order_number,
        status,
        timestamp: new Date().toISOString()
      });
      req.io.to(`restaurant_${order.restaurant_id}`).emit('restaurant:order_status_change', {
        orderId: order.order_number,
        status
      });
      req.io.to('admin_room').emit('admin:order_updated', {
        orderId: order.order_number,
        status
      });
    }

    const dpNotif = {
      picked_up: {
        title: 'Food Picked Up! 🍱',
        message: `Your rider has picked up order #${order.order_number} from the kitchen.`
      },
      out_for_delivery: {
        title: 'Out for Delivery! 🚀',
        message: `Your rider is heading to your doorstep with order #${order.order_number}.`
      },
      delivered: {
        title: 'Order Delivered! 🎉',
        message: `Order #${order.order_number} has been delivered. Enjoy your meal & leave a verified review!`
      }
    };

    if (dpNotif[status]) {
      await notifyUser(req, {
        userId: order.user_id,
        title: dpNotif[status].title,
        message: dpNotif[status].message,
        type: 'order',
        link: `/track/${order.order_number}`
      });
    }

    return res.json({
      success: true,
      message: `Delivery status updated to ${status}.`
    });
  } catch (error) {
    await connection.rollback();
    connection.release();
    console.error('Update delivery progress error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update delivery progress.' });
  }
};

/**
 * Update GPS Location
 */
exports.updateLocation = async (req, res) => {
  try {
    const { latitude, longitude, orderId } = req.body;
    if (!latitude || !longitude) {
      return res.status(400).json({ success: false, error: 'Latitude and longitude are required.' });
    }

    await pool.query(
      'UPDATE delivery_partners SET current_lat = ?, current_lng = ? WHERE user_id = ?',
      [latitude, longitude, req.user.id]
    );

    if (req.io && orderId) {
      let roomOrderNumber = String(orderId);
      if (/^\d+$/.test(roomOrderNumber)) {
        const [ordRows] = await pool.query('SELECT order_number FROM orders WHERE id = ?', [orderId]);
        if (ordRows.length > 0) roomOrderNumber = ordRows[0].order_number;
      }
      req.io.to(`order_${roomOrderNumber}`).emit('delivery:location_update', {
        orderId: roomOrderNumber,
        latitude,
        longitude,
        timestamp: Date.now()
      });
    }

    return res.json({ success: true, message: 'Location updated.' });
  } catch (error) {
    console.error('Update location error:', error);
    return res.status(500).json({ success: false, error: 'Failed to update location.' });
  }
};

/**
 * Trip History and Earnings
 */
exports.getHistory = async (req, res) => {
  try {
    let dpId;
    if (req.user.role === 'admin') {
      const [dps] = await pool.query('SELECT id, total_deliveries, total_earnings, rating FROM delivery_partners LIMIT 1');
      if (dps.length > 0) dpId = dps[0].id;
    } else {
      const [dps] = await pool.query('SELECT id, total_deliveries, total_earnings, rating FROM delivery_partners WHERE user_id = ?', [req.user.id]);
      if (dps.length > 0) dpId = dps[0].id;
    }

    if (!dpId) {
      return res.json({ trips: [], summary: {} });
    }

    const [partner] = await pool.query('SELECT total_deliveries, total_earnings, rating FROM delivery_partners WHERE id = ?', [dpId]);

    const [trips] = await pool.query(`
      SELECT o.id, o.order_number, o.grand_total, o.created_at, o.updated_at, o.payment_method,
             r.name as restaurant_name, o.delivery_address
      FROM orders o
      JOIN restaurants r ON o.restaurant_id = r.id
      WHERE o.delivery_partner_id = ? AND o.status = 'delivered'
      ORDER BY o.updated_at DESC
    `, [dpId]);

    const todayStr = new Date().toISOString().slice(0, 10);
    const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let todayTrips = 0;
    let weeklyTrips = 0;
    const dailyMap = new Map();

    trips.forEach((t) => {
      const dateKey = new Date(t.updated_at || t.created_at).toISOString().slice(0, 10);
      if (dateKey === todayStr) todayTrips += 1;
      if (new Date(t.updated_at || t.created_at).getTime() >= weekAgoMs) weeklyTrips += 1;
      dailyMap.set(dateKey, (dailyMap.get(dateKey) || 0) + 50);
    });

    const dailyBreakdown = Array.from(dailyMap.entries())
      .slice(0, 7)
      .map(([date, earnings]) => ({ date, earnings, trips: Math.round(earnings / 50) }));

    return res.json({
      trips,
      summary: {
        totalDeliveries: partner[0].total_deliveries,
        totalEarnings: partner[0].total_earnings,
        todayTrips,
        todayEarnings: todayTrips * 50.0,
        weeklyTrips,
        weeklyEarnings: weeklyTrips * 50.0,
        rating: partner[0].rating,
        dailyBreakdown
      }
    });
  } catch (error) {
    console.error('Get delivery history error:', error);
    return res.status(500).json({ success: false, error: 'Failed to retrieve delivery history.' });
  }
};
