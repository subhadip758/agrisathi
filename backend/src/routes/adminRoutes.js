const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const adminController = require('../controllers/adminController');
const adminExtendedController = require('../controllers/adminExtendedController');
const plantDiseaseController = require('../controllers/plantDiseaseController');
const { verifyToken, getTokenFromHeader } = require('../config/jwt');
const User = require('../models/User');

// Strict JWT + Admin Role authentication middleware (no header bypass, no fallback user)
const requireAdminAuth = async (req, res, next) => {
  try {
    const token = getTokenFromHeader(req);
    if (!token) {
      return res.status(401).json({ success: false, error: 'Admin authentication required' });
    }
    const decoded = verifyToken(token);
    if (!decoded || !decoded.id) {
      return res.status(401).json({ success: false, error: 'Invalid admin token' });
    }
    if (!mongoose.connection || mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, error: 'Database unavailable' });
    }
    const user = await User.findById(decoded.id).select('-password');
    if (!user || user.role !== 'admin' || user.isActive === false) {
      return res.status(403).json({ success: false, error: 'Access denied: Admin privileges required' });
    }
    req.adminUser = user;
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: 'Invalid or expired admin session' });
  }
};

// Public admin auth & public platform config (for main AgriSathi app)
router.post('/login', adminController.adminLogin);
router.get('/public-config', adminController.getPublicConfig);

// Strictly protected Admin endpoints
router.use(requireAdminAuth);
router.get('/me', adminController.getAdminMe);
router.post('/change-password', adminController.changeAdminPassword);
router.get('/admins', adminController.getAdmins);
router.post('/admins', adminController.createAdmin);
router.get('/stats', adminController.getAdminStats);
router.get('/analytics-trends', adminController.getAnalyticsTrends);
router.get('/users', adminController.getUsers);
router.patch('/users/:id/toggle-active', adminController.toggleUserActive);

router.get('/config', adminController.getAdminConfig);
router.put('/config', adminController.updateAdminConfig);
router.get('/targeted-alerts', adminController.getTargetedAlerts);
router.post('/targeted-alerts', adminController.createTargetedAlert);

router.get('/feedback/summary', plantDiseaseController.getFeedbackSummary);
router.get('/feedback/queue', plantDiseaseController.getFeedbackQueue);
router.patch('/feedback/:feedbackId/review', plantDiseaseController.reviewFeedback);
router.get('/feedback/export-training', plantDiseaseController.exportVerifiedTrainingData);
router.get('/dataset', plantDiseaseController.getApprovedDataset);
router.get('/dataset/image/:sampleId', plantDiseaseController.getApprovedDatasetImage);
router.get('/scans', adminController.getDiseaseScans);
router.patch('/users/:id', adminExtendedController.updateFarmerProfile);
router.get('/audit-logs', adminExtendedController.getAuditLogs);

router.get('/crops-catalog', adminExtendedController.getCropsCatalog);
router.post('/crops-catalog', adminExtendedController.createCropCatalog);
router.put('/crops-catalog/:id', adminExtendedController.updateCropCatalog);
router.delete('/crops-catalog/:id', adminExtendedController.deleteCropCatalog);
router.post('/crops-catalog/:id/diseases', adminExtendedController.addDiseaseToCrop);

router.get('/advisories', adminExtendedController.getAdvisories);
router.post('/advisories', adminExtendedController.createAdvisory);
router.put('/advisories/:id', adminExtendedController.updateAdvisory);
router.delete('/advisories/:id', adminExtendedController.deleteAdvisory);

router.get('/knowledge', adminExtendedController.getKnowledgeDocs);
router.post('/knowledge', adminExtendedController.createKnowledgeDoc);
router.patch('/knowledge/:id/status', adminExtendedController.updateKnowledgeStatus);
router.delete('/knowledge/:id', adminExtendedController.deleteKnowledgeDoc);

router.get('/staff', adminExtendedController.getStaff);
router.post('/staff', adminExtendedController.createStaff);
router.put('/staff/:id', adminExtendedController.updateStaff);
router.delete('/staff/:id', adminExtendedController.deleteStaff);

router.get('/reports/export', adminExtendedController.exportReportData);

router.get('/platform-feedbacks', adminController.getPlatformFeedbacks);
router.patch('/platform-feedbacks/:id', adminController.updatePlatformFeedbackStatus);
router.get('/market-listings', adminController.getAdminMarketListings);
router.get('/schemes', adminController.getAdminSchemes);
router.post('/schemes', adminController.createAdminScheme);
router.put('/schemes/:id', adminController.updateAdminScheme);
router.delete('/schemes/:id', adminController.deleteAdminScheme);

router.get('/reports', adminController.getReports);
router.put('/reports/:id', adminController.updateReportStatus);
router.get('/freshness-rules', adminController.getFreshnessRules);
router.post('/freshness-rules', adminController.upsertFreshnessRule);
router.put('/market-listings/:id/moderate', adminController.moderateListing);
router.put('/schemes/:id/verify', adminController.verifyScheme);

module.exports = router;
