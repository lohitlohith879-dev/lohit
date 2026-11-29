const express = require('express');
const router = express.Router();
const restaurantController = require('../controllers/restaurantController');
const foodController = require('../controllers/foodController');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { upload } = require('../middleware/uploadMiddleware');

// Public Restaurant Discovery
router.get('/', restaurantController.getRestaurants);
router.get('/categories', foodController.getCategories);
router.get('/:id', restaurantController.getRestaurantById);

// Restaurant Owner Portal Endpoints
router.get('/portal/my-restaurant', authenticate, authorize('restaurant', 'admin'), restaurantController.getMyRestaurant);
router.put('/portal/status', authenticate, authorize('restaurant', 'admin'), restaurantController.updateStatus);
router.get('/portal/orders', authenticate, authorize('restaurant', 'admin'), restaurantController.getRestaurantOrders);
router.put('/portal/orders/:id/status', authenticate, authorize('restaurant', 'admin'), restaurantController.updateOrderStatus);
router.get('/portal/menu', authenticate, authorize('restaurant', 'admin'), restaurantController.getRestaurantMenu);
router.post('/portal/menu/item', authenticate, authorize('restaurant', 'admin'), upload.single('image'), foodController.addFood);
router.put('/portal/menu/item/:id', authenticate, authorize('restaurant', 'admin'), upload.single('image'), foodController.updateFood);
router.delete('/portal/menu/item/:id', authenticate, authorize('restaurant', 'admin'), foodController.deleteFood);
router.get('/portal/analytics', authenticate, authorize('restaurant', 'admin'), restaurantController.getAnalytics);

module.exports = router;
