/**
 * Soil Observation Routes
 * Routes for farmer-friendly soil analysis
 */

const express = require('express');
const router = express.Router();
const {
  analyzeSoilObservation,
  analyzeSoilHealthCard,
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
router.get('/history', protect, getSoilAnalysisHistory);
router.get('/analysis/:id', protect, getSoilAnalysisById);
router.delete('/:id', protect, deleteSoilAnalysis);

module.exports = router;