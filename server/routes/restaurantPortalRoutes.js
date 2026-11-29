const express = require('express');
const router = express.Router();
const db = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

router.use(authenticateToken);
router.use(requireRole('restaurant', 'admin'));

async function getRestaurantForUser(userId, role) {
  if (role === 'admin') {
    return db.getOne('SELECT * FROM restaurants LIMIT 1');
  }
  return db.getOne('SELECT * FROM restaurants WHERE owner_id = $1', [userId]);
}

// Get restaurant profile & overview
router.get('/my-restaurant', async (req, res) => {
  try {
    const restaurant = await getRestaurantForUser(req.user.id, req.user.role);
    if (!restaurant) {
      return res.status(404).json({ error: 'No restaurant found for this account' });
    }
    restaurant.cuisines = JSON.parse(restaurant.cuisines || '[]');
    res.json(restaurant);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load restaurant' });
  }
});

// Update restaurant open/close status
router.put('/status', async (req, res) => {
  try {
    const restaurant = await getRestaurantForUser(req.user.id, req.user.role);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

    const { is_active } = req.body;
    await db.run('UPDATE restaurants SET is_active = $1 WHERE id = $2', [is_active ? 1 : 0, restaurant.id]);
    res.json({ message: `Restaurant is now ${is_active ? 'Online & Accepting Orders' : 'Offline'}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update restaurant status' });
  }
});

// Get orders queue
router.get('/orders', async (req, res) => {
  try {
    const restaurant = await getRestaurantForUser(req.user.id, req.user.role);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

    const { status } = req.query;
    let query = `
      SELECT o.*, u.name AS customer_name, u.phone AS customer_phone
      FROM orders o
      JOIN users u ON o.user_id = u.id
      WHERE o.restaurant_id = $1
    `;
    const params = [restaurant.id];

    if (status && status !== 'all') {
      query += ' AND o.status = $2';
      params.push(status);
    }

    query += ' ORDER BY o.created_at DESC';

    const rawOrders = await db.getAll(query, params);
    const orders = await Promise.all(
      rawOrders.map(async (ord) => {
        const rawItems = await db.getAll('SELECT * FROM order_items WHERE order_id = $1', [ord.id]);
        const items = rawItems.map(it => ({
          ...it,
          customizations: JSON.parse(it.customizations || '{}')
        }));
        return { ...ord, items };
      })
    );

    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch restaurant orders' });
  }
});

// Update order status
router.put('/orders/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, cancelReason } = req.body;
    const restaurant = await getRestaurantForUser(req.user.id, req.user.role);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

    const order = await db.getOne(
      'SELECT * FROM orders WHERE id = $1 AND restaurant_id = $2',
      [id, restaurant.id]
    );
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (status === 'cancelled') {
      await db.run(
        `UPDATE orders
         SET status = 'cancelled', cancel_reason = $1, updated_at = NOW()
         WHERE id = $2`,
        [cancelReason || 'Cancelled by restaurant', id]
      );
    } else {
      await db.run(
        `UPDATE orders
         SET status = $1, updated_at = NOW()
         WHERE id = $2`,
        [status, id]
      );
    }

    if (status === 'ready_for_pickup' && !order.delivery_partner_id) {
      const dp = await db.getOne(
        'SELECT id FROM delivery_partners WHERE is_online = 1 AND is_available = 1 LIMIT 1'
      );
      if (dp) {
        await db.run(
          `UPDATE orders
           SET delivery_partner_id = $1, status = 'delivery_partner_assigned', updated_at = NOW()
           WHERE id = $2`,
          [dp.id, id]
        );
        await db.run(
          'UPDATE delivery_partners SET is_available = 0, active_order_id = $1 WHERE id = $2',
          [id, dp.id]
        );
      }
    }

    const updatedOrder = await db.getOne('SELECT * FROM orders WHERE id = $1', [id]);

    if (req.io) {
      req.io.to(`order_${id}`).emit('order:status_update', {
        orderId: id,
        status: updatedOrder.status,
        delivery_partner_id: updatedOrder.delivery_partner_id
      });
      req.io.to('admin_room').emit('admin:order_updated', updatedOrder);
      if (updatedOrder.status === 'ready_for_pickup' || updatedOrder.status === 'delivery_partner_assigned') {
        req.io.emit('delivery:new_job_available', { orderId: id, restaurantName: restaurant.name });
      }
    }

    res.json({ message: `Order status updated to ${updatedOrder.status}`, order: updatedOrder });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update order status' });
  }
});

// Menu Management: Get all items
router.get('/menu', async (req, res) => {
  try {
    const restaurant = await getRestaurantForUser(req.user.id, req.user.role);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

    const rawItems = await db.getAll(
      `SELECT fi.*, c.name AS category_name
       FROM food_items fi
       JOIN categories c ON fi.category_id = c.id
       WHERE fi.restaurant_id = $1
       ORDER BY fi.created_at DESC`,
      [restaurant.id]
    );
    const items = rawItems.map(it => ({
      ...it,
      customization_options: JSON.parse(it.customization_options || '[]')
    }));

    const categories = await db.getAll('SELECT * FROM categories WHERE is_active = 1');

    res.json({ items, categories });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch menu' });
  }
});

// Add Menu Item
router.post('/menu/item', async (req, res) => {
  try {
    const restaurant = await getRestaurantForUser(req.user.id, req.user.role);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

    const {
      name,
      category_id,
      description,
      price,
      original_price,
      image_url,
      is_veg = 1,
      is_bestseller = 0,
      preparation_time = 15,
      calories = 350,
      customization_options = []
    } = req.body;
    if (!name || !category_id || !price) {
      return res.status(400).json({ error: 'Name, category, and price are required' });
    }

    const id = 'food-' + uuidv4().substring(0, 8);
    await db.run(
      `INSERT INTO food_items (
        id, restaurant_id, category_id, name, description, price, original_price,
        image_url, is_veg, is_available, is_bestseller, preparation_time, calories, customization_options
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, 1, $10, $11, $12, $13
      )`,
      [
        id, restaurant.id, category_id, name, description || '', price, original_price || price,
        image_url || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80',
        is_veg ? 1 : 0, is_bestseller ? 1 : 0, preparation_time, calories,
        JSON.stringify(customization_options)
      ]
    );

    const created = await db.getOne('SELECT * FROM food_items WHERE id = $1', [id]);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create menu item' });
  }
});

// Update Menu Item / Toggle Availability
router.put('/menu/item/:id', async (req, res) => {
  try {
    const restaurant = await getRestaurantForUser(req.user.id, req.user.role);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

    const { id } = req.params;
    const {
      name, category_id, description, price, original_price, image_url,
      is_veg, is_available, is_bestseller, preparation_time, calories, customization_options
    } = req.body;

    const current = await db.getOne(
      'SELECT * FROM food_items WHERE id = $1 AND restaurant_id = $2',
      [id, restaurant.id]
    );
    if (!current) return res.status(404).json({ error: 'Food item not found' });

    await db.run(
      `UPDATE food_items
       SET name = COALESCE($1::text, name),
           category_id = COALESCE($2::text, category_id),
           description = COALESCE($3::text, description),
           price = COALESCE($4::double precision, price),
           original_price = COALESCE($5::double precision, original_price),
           image_url = COALESCE($6::text, image_url),
           is_veg = COALESCE($7::integer, is_veg),
           is_available = COALESCE($8::integer, is_available),
           is_bestseller = COALESCE($9::integer, is_bestseller),
           preparation_time = COALESCE($10::integer, preparation_time),
           calories = COALESCE($11::integer, calories),
           customization_options = COALESCE($12::text, customization_options)
       WHERE id = $13`,
      [
        name ?? null,
        category_id ?? null,
        description ?? null,
        price ?? null,
        original_price ?? null,
        image_url ?? null,
        is_veg !== undefined ? (is_veg ? 1 : 0) : null,
        is_available !== undefined ? (is_available ? 1 : 0) : null,
        is_bestseller !== undefined ? (is_bestseller ? 1 : 0) : null,
        preparation_time ?? null,
        calories ?? null,
        customization_options ? JSON.stringify(customization_options) : null,
        id
      ]
    );

    const updated = await db.getOne('SELECT * FROM food_items WHERE id = $1', [id]);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update menu item' });
  }
});

// Delete Menu Item
router.delete('/menu/item/:id', async (req, res) => {
  try {
    const restaurant = await getRestaurantForUser(req.user.id, req.user.role);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

    await db.run('DELETE FROM food_items WHERE id = $1 AND restaurant_id = $2', [req.params.id, restaurant.id]);
    res.json({ message: 'Menu item deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete menu item' });
  }
});

// Restaurant Sales Analytics
router.get('/analytics', async (req, res) => {
  try {
    const restaurant = await getRestaurantForUser(req.user.id, req.user.role);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

    const totalOrders = (await db.getOne(
      'SELECT COUNT(*)::int AS count FROM orders WHERE restaurant_id = $1',
      [restaurant.id]
    )).count;
    const todayRevenue = (await db.getOne(
      `SELECT COALESCE(SUM(grand_total), 0)::float AS revenue
       FROM orders
       WHERE restaurant_id = $1 AND payment_status = 'paid'`,
      [restaurant.id]
    )).revenue;
    const pendingOrders = (await db.getOne(
      `SELECT COUNT(*)::int AS count FROM orders
       WHERE restaurant_id = $1 AND status IN ('placed', 'accepted', 'preparing')`,
      [restaurant.id]
    )).count;
    const completedOrders = (await db.getOne(
      `SELECT COUNT(*)::int AS count FROM orders
       WHERE restaurant_id = $1 AND status = 'delivered'`,
      [restaurant.id]
    )).count;
    const cancelledOrders = (await db.getOne(
      `SELECT COUNT(*)::int AS count FROM orders
       WHERE restaurant_id = $1 AND status = 'cancelled'`,
      [restaurant.id]
    )).count;

    const recentOrders = await db.getAll(
      `SELECT o.*, u.name AS customer_name
       FROM orders o
       JOIN users u ON o.user_id = u.id
       WHERE o.restaurant_id = $1
       ORDER BY o.created_at DESC
       LIMIT 5`,
      [restaurant.id]
    );

    res.json({
      restaurant,
      stats: {
        totalOrders,
        todayRevenue,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        averageRating: restaurant.rating
      },
      recentOrders
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load restaurant analytics' });
  }
});

module.exports = router;
