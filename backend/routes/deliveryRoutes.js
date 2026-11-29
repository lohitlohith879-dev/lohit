const express = require('express');
const router = express.Router();
const deliveryController = require('../controllers/deliveryController');
const { authenticate, authorize } = require('../middleware/authMiddleware');

router.use(authenticate);
router.use(authorize('delivery', 'admin'));

router.get('/profile', deliveryController.getProfile);
router.put('/status', deliveryController.updateStatus);
router.get('/available-jobs', deliveryController.getAvailableJobs);
router.post('/accept-job/:orderId', deliveryController.acceptJob);
router.put('/orders/:id/status', deliveryController.updateDeliveryStatus);
router.put('/location', deliveryController.updateLocation);
router.get('/history', deliveryController.getHistory);

module.exports = router;
