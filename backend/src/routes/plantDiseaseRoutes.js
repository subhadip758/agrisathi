const express = require('express');
const multer = require('multer');
const path = require('path');
const { protect, authorize } = require('../middleware/authMiddleware');
const controller = require('../controllers/plantDiseaseController');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|webp/;
    const extOk = allowed.test(path.extname(file.originalname).toLowerCase());
    const mimeOk = allowed.test(file.mimetype);
    if (extOk && mimeOk) return cb(null, true);
    return cb(new Error('Only JPG, JPEG, PNG, and WEBP image files are allowed.'));
  },
});

router.get('/health', controller.getHealth);
router.get('/history', protect, controller.getHistory);
router.get('/kb/crops', controller.getKbCrops);
router.get('/kb/datasets', controller.proxyGet('/api/v1/kb/datasets'));
router.get('/kb/models', controller.proxyGet('/api/v1/kb/models'));
router.get('/kb/sources', controller.proxyGet('/api/v1/kb/sources'));
router.get('/kb/diseases/:cropSlug', controller.getKbDiseases);

router.post('/diagnose', protect, upload.single('image'), controller.diagnoseSingle);
router.post(
  '/diagnose-multi-view',
  protect,
  upload.fields([
    { name: 'closeup_leaf', maxCount: 1 },
    { name: 'whole_plant', maxCount: 1 },
    { name: 'leaf_underside', maxCount: 1 },
  ]),
  controller.diagnoseMultiView
);
router.post(
  '/followup/compare',
  protect,
  upload.fields([
    { name: 'baseline_image', maxCount: 1 },
    { name: 'followup_image', maxCount: 1 },
  ]),
  controller.compareFollowup
);

router.get('/comparison/benchmark', controller.proxyGet('/api/v1/comparison/benchmark'));
router.get('/comparison/synonyms', controller.proxyGet('/api/v1/comparison/synonyms'));
router.post('/comparison/import', protect, controller.proxyJsonPost('/api/v1/comparison/import'));
router.post('/comparison/evaluate-model', protect, controller.proxyJsonPost('/api/v1/comparison/evaluate-model'));

// Feedback & Controlled Continuous Learning Pipeline
router.get('/image/:sampleId', controller.getApprovedDatasetImage);
router.post('/feedback', protect, controller.submitPlantDoctorFeedback);
router.get('/feedback/summary', protect, authorize('admin'), controller.getFeedbackSummary);
router.get('/feedback/queue', protect, authorize('admin'), controller.getFeedbackQueue);
router.patch('/feedback/:feedbackId/review', protect, authorize('admin'), controller.reviewFeedback);
router.get('/feedback/export-training', protect, authorize('admin'), controller.exportVerifiedTrainingData);

module.exports = router;
