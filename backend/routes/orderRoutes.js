const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { authenticate } = require('../middleware/authMiddleware');
const { upload } = require('../middleware/uploadMiddleware');

// Place order & payment verification
router.post('/create', authenticate, orderController.createOrder);
router.post('/', authenticate, orderController.createOrder);
router.post('/verify-payment', authenticate, orderController.verifyPayment);

// Customer order history & tracking
router.get('/', authenticate, orderController.getOrderHistory);
router.get('/:id', authenticate, orderController.getOrderById);
router.get('/:id/invoice', authenticate, orderController.getInvoice);

// Actions
router.post('/:id/reorder', authenticate, orderController.reorder);
router.post('/:id/cancel', authenticate, orderController.cancelOrder);
router.post('/:id/review', authenticate, upload.array('photos', 3), orderController.submitReview);

module.exports = router;
