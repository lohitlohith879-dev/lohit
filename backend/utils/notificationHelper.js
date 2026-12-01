const { pool } = require('../config/db');

/**
 * Persist a notification in MySQL and broadcast over Socket.IO to the user's personal room.
 */
async function notifyUser(ioOrReq, { userId, title, message, type = 'order', link = '/home' }) {
  if (!userId || !title || !message) return null;

  const io = ioOrReq?.io || (typeof ioOrReq?.app?.get === 'function' ? ioOrReq.app.get('io') : ioOrReq);

  try {
    const [result] = await pool.query(
      'INSERT INTO notifications (user_id, title, message, type, link) VALUES (?, ?, ?, ?, ?)',
      [userId, String(title).slice(0, 150), String(message), type, link]
    );

    const notification = {
      id: result.insertId,
      user_id: userId,
      title,
      message,
      type,
      is_read: 0,
      link,
      created_at: new Date().toISOString()
    };

    if (io && typeof io.to === 'function') {
      io.to(`user_${userId}`).emit('user:notification', notification);
    }

    return notification;
  } catch (err) {
    console.warn('notifyUser error:', err.message);
    return null;
  }
}

module.exports = {
  notifyUser
};
