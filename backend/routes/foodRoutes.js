const express = require('express');
const router = express.Router();
const foodController = require('../controllers/foodController');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { upload } = require('../middleware/uploadMiddleware');

// Public Food Discovery
router.get('/', foodController.getAllFood);
router.get('/recommended', foodController.getRecommended);
router.get('/categories', foodController.getCategories);
router.get('/:id', foodController.getFoodById);

// Protected: Food Management (Restaurant Owner or Admin)
router.post('/', authenticate, authorize('restaurant', 'admin'), upload.single('image'), foodController.addFood);
router.put('/:id', authenticate, authorize('restaurant', 'admin'), upload.single('image'), foodController.updateFood);
router.delete('/:id', authenticate, authorize('restaurant', 'admin'), foodController.deleteFood);

module.exports = router;
