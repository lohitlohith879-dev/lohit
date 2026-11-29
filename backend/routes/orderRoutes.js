const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { authenticate } = require('../middleware/authMiddleware');

// Place order & payment verification
router.post('/create', authenticate, orderController.createOrder);
router.post('/', authenticate, orderController.createOrder);
router.post('/verify-payment', authenticate, orderController.verifyPayment);

// Customer order history & tracking
router.get('/', authenticate, orderController.getOrderHistory);
router.get('/:id', orderController.getOrderById);
router.get('/:id/invoice', orderController.getInvoice);

// Actions
router.post('/:id/cancel', authenticate, orderController.cancelOrder);
router.post('/:id/review', authenticate, orderController.submitReview);

module.exports = router;
