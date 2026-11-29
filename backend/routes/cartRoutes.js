const express = require('express');
const router = express.Router();
const cartController = require('../controllers/cartController');
const { authenticate } = require('../middleware/authMiddleware');

// All cart operations require authentication
router.use(authenticate);

router.get('/', cartController.getCart);
router.post('/add', cartController.addToCart);
router.post('/update-item', cartController.updateItem);
router.post('/clear', cartController.clearCart);
router.post('/apply-coupon', cartController.applyCoupon);
router.post('/remove-coupon', cartController.removeCoupon);
router.get('/coupons/list', cartController.getCoupons);

module.exports = router;
