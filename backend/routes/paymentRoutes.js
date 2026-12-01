const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { createImageUpload } = require('../middleware/uploadMiddleware');

const uploadQr = createImageUpload({ subDir: 'qr', prefix: 'qr', maxSizeMb: 5 });
const uploadScreenshot = createImageUpload({ subDir: 'screenshots', prefix: 'pay_ss', maxSizeMb: 10 });

// ─── Customer Payment APIs ───
// 1. Create Razorpay order (Trusted server-side amount calculation)
router.post('/create-order', authenticate, paymentController.createOrder);

// 2. Verify Razorpay cryptographic payment signature & capture status
router.post('/verify', authenticate, paymentController.verifyPayment);

// 3. Record Razorpay failure safely without marking paid or creating COD fallback
router.post('/mark-failed', authenticate, paymentController.markPaymentFailed);

// 4. Razorpay Webhook Handler (Uses rawBody buffer & HMAC-SHA256 verification)
router.post('/webhook', paymentController.handleWebhook);

// 5. Get Payment & Order Status (Authenticated & owner-checked)
router.get('/status/:orderId', authenticate, paymentController.getPaymentStatus);

// 6. Submit Manual UPI Reference & Screenshot (for Direct QR payments)
router.post('/manual-submit', authenticate, uploadScreenshot.single('screenshot'), paymentController.submitManualPayment);

// 6. Public Payment & UPI Settings (For Customer Checkout)
router.get('/public-settings', paymentController.getPublicPaymentSettings);

// ─── Admin Payment Management APIs ───
// 7. Get All Payments & Revenue Dashboard Metrics
router.get('/admin/all', authenticate, authorize('admin'), paymentController.getAdminPayments);

// 8. Approve Manual UPI Payment Submission
router.post('/admin/manual/:id/approve', authenticate, authorize('admin'), paymentController.approveManualPayment);

// 9. Reject Manual UPI Payment Submission
router.post('/admin/manual/:id/reject', authenticate, authorize('admin'), paymentController.rejectManualPayment);

// 10. Admin Payment Settings (Get & Update)
router.get('/admin/settings', authenticate, authorize('admin'), paymentController.getAdminPaymentSettings);
router.put('/admin/settings', authenticate, authorize('admin'), paymentController.updateAdminPaymentSettings);

// 11. Upload / Replace UPI QR Code
router.post('/admin/upload-qr', authenticate, authorize('admin'), uploadQr.single('qr_image'), paymentController.uploadQrCode);

module.exports = router;
