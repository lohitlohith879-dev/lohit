const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const paymentController = require('../controllers/paymentController');
const { authenticate, authorize } = require('../middleware/authMiddleware');

// Configure Multer Storage for QR codes and screenshots
const qrDir = path.join(__dirname, '..', 'uploads', 'qr');
const screenshotDir = path.join(__dirname, '..', 'uploads', 'screenshots');

[qrDir, screenshotDir].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

const qrStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, qrDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `qr_${Date.now()}${ext}`);
  }
});

const screenshotStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, screenshotDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `pay_ss_${Date.now()}_${Math.random().toString(36).substring(2, 6)}${ext}`);
  }
});

const uploadQr = multer({
  storage: qrStorage,
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB
});

const uploadScreenshot = multer({
  storage: screenshotStorage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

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
