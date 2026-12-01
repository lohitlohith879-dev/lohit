const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const adminController = require('../controllers/adminController');
const paymentController = require('../controllers/paymentController');
const { authenticate, authorize } = require('../middleware/authMiddleware');

const qrDir = path.join(__dirname, '..', 'uploads', 'qr');
if (!fs.existsSync(qrDir)) {
  fs.mkdirSync(qrDir, { recursive: true });
}
const qrStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, qrDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `qr_${Date.now()}${ext}`);
  }
});
const uploadQr = multer({ storage: qrStorage, limits: { fileSize: 5 * 1024 * 1024 } });

// =========================================================================
// 1. DEDICATED SUPER ADMIN AUTHENTICATION (Public login)
// =========================================================================
router.post('/login', adminController.adminLogin);

// =========================================================================
// SUPER ADMIN AUTHENTICATION GUARD (Requires valid JWT with role='admin')
// =========================================================================
router.use(authenticate);
router.use(authorize('admin'));

// Security & Account Management
router.put('/change-password', adminController.changePassword);
router.post('/create-admin', adminController.createAdminAccount);

// 2. Overview Telemetry & Real-Time Analytics
router.get('/metrics', adminController.getMetrics);
router.get('/analytics', adminController.getAnalytics);

// 3. Customer Management
router.get('/customers', adminController.getCustomers);
router.get('/customers/:id', adminController.getCustomerDetails);
router.put('/customers/:id/status', adminController.updateCustomerStatus);
router.get('/users', adminController.getCustomers); // compatibility

// 4. Restaurant Management
router.get('/restaurants', adminController.getRestaurants);
router.post('/restaurants', adminController.createRestaurant);
router.put('/restaurants/:id', adminController.updateRestaurant);
router.put('/restaurants/:id/approve', adminController.approveRestaurant);
router.delete('/restaurants/:id', adminController.deleteRestaurant);

// 5. Food Management
router.get('/food-items', adminController.getFoodItems);
router.post('/food-items', adminController.createFoodItem);
router.put('/food-items/:id', adminController.updateFoodItem);
router.delete('/food-items/:id', adminController.deleteFoodItem);
router.put('/food-items/:id/availability', adminController.toggleFoodAvailability);

// 6. Category Management
router.get('/categories', adminController.getCategories);
router.post('/categories', adminController.createCategory);
router.put('/categories/:id', adminController.updateCategory);
router.delete('/categories/:id', adminController.deleteCategory);

// 7. Order Management & Dispatch
router.get('/orders', adminController.getOrders);
router.put('/orders/:id/status', adminController.updateOrderStatus);
router.put('/orders/:id/assign-delivery', adminController.assignDeliveryPartner);
router.put('/orders/:id/cancel', adminController.cancelOrder);
router.post('/orders/:id/refund', adminController.processOrderRefund);

// 8. Delivery Fleet Management
router.get('/delivery-partners', adminController.getDeliveryPartners);
router.put('/delivery-partners/:id/status', adminController.updateDeliveryPartnerStatus);

// 9. Payment & Revenue Management
router.get('/payments', paymentController.getAdminPayments);
router.get('/revenue-breakdown', adminController.getRevenueReport);
router.post('/payments/manual/:id/approve', paymentController.approveManualPayment);
router.post('/payments/manual/:id/reject', paymentController.rejectManualPayment);
router.get('/payments/settings', paymentController.getAdminPaymentSettings);
router.put('/payments/settings', paymentController.updateAdminPaymentSettings);
router.post('/payments/upload-qr', uploadQr.single('qr_image'), paymentController.uploadQrCode);

// 10. Coupons & Offers Management
router.get('/coupons', adminController.getCoupons);
router.post('/coupons', adminController.createCoupon);
router.put('/coupons/:id', adminController.updateCoupon);
router.delete('/coupons/:id', adminController.deleteCoupon);

// 11. Homepage & Website Management
router.get('/banners', adminController.getBanners);
router.post('/banners', adminController.createBanner);
router.put('/banners/:id', adminController.updateBanner);
router.delete('/banners/:id', adminController.deleteBanner);

// 12. Reviews & Complaints Management
router.get('/reviews', adminController.getReviews);
router.put('/reviews/:id/moderate', adminController.moderateReview);
router.delete('/reviews/:id', adminController.deleteReview);
router.get('/complaints', adminController.getComplaints);
router.put('/complaints/:id', adminController.updateComplaint);

// 13. Snakky Gold Membership Management
router.get('/memberships', adminController.getMemberships);
router.post('/memberships/plans', adminController.createMembershipPlan);
router.put('/memberships/plans/:id', adminController.updateMembershipPlan);
router.put('/memberships/users/:id/status', adminController.updateUserMembershipStatus);

// 13. Notification Management & Broadcasts
router.get('/notifications', adminController.getNotifications);
router.post('/notifications/broadcast', adminController.broadcastNotification);

// 14. Activity Audit Logs
router.get('/activity-logs', adminController.getActivityLogs);

// 15. Reports & Exports
router.get('/reports/:type', adminController.getReportData);

// 16. Platform Settings
router.get('/settings', adminController.getSettings);
router.put('/settings', adminController.updateSettings);

module.exports = router;
