/**
 * Soil Observation Routes
 * Routes for farmer-friendly soil analysis
 */

const express = require('express');
const multer = require('multer');
const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
const {
  analyzeSoilObservation,
  analyzeSoilHealthCard,
  extractShcFromImage,
  getSoilAnalysisHistory,
  getSoilAnalysisById,
  getObservationOptions,
  deleteSoilAnalysis
} = require('../controllers/soilObservationController');
const { protect } = require('../middleware/authMiddleware');

// Public routes
router.get('/observation-options', getObservationOptions);

// Protected routes (require authentication)
router.post('/analyze-observation', protect, analyzeSoilObservation);
router.post('/analyze-shc', protect, analyzeSoilHealthCard);
router.post('/extract-shc', protect, upload.single('image'), extractShcFromImage);
router.get('/history', protect, getSoilAnalysisHistory);
router.get('/analysis/:id', protect, getSoilAnalysisById);
router.delete('/:id', protect, deleteSoilAnalysis);

module.exports = router;