const express = require('express');
const router = express.Router();
const membershipController = require('../controllers/membershipController');
const { authenticate } = require('../middleware/authMiddleware');

router.get('/plans', membershipController.getPlans);
router.get('/my', authenticate, membershipController.getMyMembership);
router.post('/create-order', authenticate, membershipController.createSubscriptionOrder);
router.post('/verify', authenticate, membershipController.verifySubscriptionPayment);
router.post('/cancel', authenticate, membershipController.cancelMembership);

module.exports = router;
