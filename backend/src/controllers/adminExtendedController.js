const User = require('../models/User');
const Advisory = require('../models/Advisory');
const CropCatalog = require('../models/CropCatalog');
const KnowledgeDocument = require('../models/KnowledgeDocument');
const StaffMember = require('../models/StaffMember');
const AuditLog = require('../models/AuditLog');
const DiseaseScan = require('../models/DiseaseScan');
const PlatformFeedback = require('../models/PlatformFeedback');
const MarketListing = require('../models/MarketListing');
const GovernmentScheme = require('../models/GovernmentScheme');

async function recordAudit({ adminUser, action, module, targetId = null, details = '' }) {
  try {
    await AuditLog.create({
      adminUser: adminUser?._id || null,
      adminEmail: adminUser?.email || 'admin',
      action,
      module,
      targetId: targetId ? String(targetId) : null,
      details: String(details || '').slice(0, 500),
    });
  } catch (_) {}
}

exports.getAuditLogs = async (req, res) => {
  try {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100).lean();
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.updateFarmerProfile = async (req, res) => {
  try {
    const allowed = ['name', 'phone', 'preferredLanguage', 'isEmailVerified', 'isActive'];
    const update = {};
    for (const k of allowed) {
      if (req.body[k] !== undefined) update[k] = req.body[k];
    }
    if (req.body.location) update.location = req.body.location;
    if (req.body.farmDetails) update.farmDetails = req.body.farmDetails;

    const user = await User.findByIdAndUpdate(req.params.id, { $set: update }, { new: true })
      .select('-password -passwordResetToken -emailVerificationToken');
    if (!user) return res.status(404).json({ success: false, error: 'Farmer not found' });

    await recordAudit({
      adminUser: req.adminUser,
      action: 'UPDATE_FARMER_PROFILE',
      module: 'farmers',
      targetId: user._id,
      details: `Updated profile for ${user.name || user.email}`,
    });
    res.json({ success: true, user });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

// ── Crop & Disease Catalog CRUD ───────────────────────────────────────────────
exports.getCropsCatalog = async (req, res) => {
  try {
    const crops = await CropCatalog.find().sort({ createdAt: -1 }).lean();
    res.json({ success: true, crops });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.createCropCatalog = async (req, res) => {
  try {
    const crop = await CropCatalog.create(req.body);
    await recordAudit({ adminUser: req.adminUser, action: 'CREATE_CROP', module: 'crops', targetId: crop._id, details: crop.name });
    res.status(201).json({ success: true, crop });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

exports.updateCropCatalog = async (req, res) => {
  try {
    const crop = await CropCatalog.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!crop) return res.status(404).json({ success: false, error: 'Crop not found' });
    await recordAudit({ adminUser: req.adminUser, action: 'UPDATE_CROP', module: 'crops', targetId: crop._id, details: crop.name });
    res.json({ success: true, crop });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

exports.deleteCropCatalog = async (req, res) => {
  try {
    await CropCatalog.findByIdAndDelete(req.params.id);
    await recordAudit({ adminUser: req.adminUser, action: 'DELETE_CROP', module: 'crops', targetId: req.params.id });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

exports.addDiseaseToCrop = async (req, res) => {
  try {
    const crop = await CropCatalog.findById(req.params.id);
    if (!crop) return res.status(404).json({ success: false, error: 'Crop not found' });
    crop.diseases.push(req.body);
    await crop.save();
    await recordAudit({ adminUser: req.adminUser, action: 'ADD_CROP_DISEASE', module: 'crops', targetId: crop._id, details: req.body.name });
    res.status(201).json({ success: true, crop });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

// ── Agricultural Advisories ───────────────────────────────────────────────────
exports.getAdvisories = async (req, res) => {
  try {
    const advisories = await Advisory.find().sort({ createdAt: -1 }).lean();
    res.json({ success: true, advisories });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.createAdvisory = async (req, res) => {
  try {
    const adv = await Advisory.create({ ...req.body, createdBy: req.adminUser?._id || null });
    await recordAudit({ adminUser: req.adminUser, action: 'CREATE_ADVISORY', module: 'advisories', targetId: adv._id, details: adv.title });
    res.status(201).json({ success: true, advisory: adv });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

exports.updateAdvisory = async (req, res) => {
  try {
    const adv = await Advisory.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!adv) return res.status(404).json({ success: false, error: 'Advisory not found' });
    await recordAudit({ adminUser: req.adminUser, action: 'UPDATE_ADVISORY', module: 'advisories', targetId: adv._id, details: `${adv.title} (${adv.status})` });
    res.json({ success: true, advisory: adv });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

exports.deleteAdvisory = async (req, res) => {
  try {
    await Advisory.findByIdAndDelete(req.params.id);
    await recordAudit({ adminUser: req.adminUser, action: 'DELETE_ADVISORY', module: 'advisories', targetId: req.params.id });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

// ── Knowledge Base & Source Verification ──────────────────────────────────────
exports.getKnowledgeDocs = async (req, res) => {
  try {
    const docs = await KnowledgeDocument.find().sort({ createdAt: -1 }).lean();
    res.json({ success: true, documents: docs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.createKnowledgeDoc = async (req, res) => {
  try {
    const doc = await KnowledgeDocument.create({ ...req.body, createdBy: req.adminUser?._id || null });
    await recordAudit({ adminUser: req.adminUser, action: 'CREATE_KNOWLEDGE_DOC', module: 'knowledge', targetId: doc._id, details: doc.title });
    res.status(201).json({ success: true, document: doc });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

exports.updateKnowledgeStatus = async (req, res) => {
  try {
    const { verificationStatus, reviewerName } = req.body;
    const doc = await KnowledgeDocument.findByIdAndUpdate(
      req.params.id,
      { verificationStatus, reviewerName: reviewerName || req.adminUser?.name || 'Admin', lastReviewedAt: new Date() },
      { new: true }
    );
    if (!doc) return res.status(404).json({ success: false, error: 'Document not found' });
    await recordAudit({ adminUser: req.adminUser, action: 'REVIEW_KNOWLEDGE_DOC', module: 'knowledge', targetId: doc._id, details: verificationStatus });
    res.json({ success: true, document: doc });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

exports.deleteKnowledgeDoc = async (req, res) => {
  try {
    await KnowledgeDocument.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

// ── Basic Staff Directory (No RBAC) ───────────────────────────────────────────
exports.getStaff = async (req, res) => {
  try {
    const staff = await StaffMember.find().sort({ createdAt: -1 }).lean();
    res.json({ success: true, staff });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

exports.createStaff = async (req, res) => {
  try {
    const member = await StaffMember.create(req.body);
    await recordAudit({ adminUser: req.adminUser, action: 'CREATE_STAFF', module: 'staff', targetId: member._id, details: member.name });
    res.status(201).json({ success: true, member });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

exports.updateStaff = async (req, res) => {
  try {
    const member = await StaffMember.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!member) return res.status(404).json({ success: false, error: 'Staff member not found' });
    res.json({ success: true, member });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

exports.deleteStaff = async (req, res) => {
  try {
    await StaffMember.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
};

// ── Real Database Report Export ───────────────────────────────────────────────
exports.exportReportData = async (req, res) => {
  try {
    const { type = 'farmers', from, to } = req.query;
    const dateFilter = {};
    if (from || to) {
      dateFilter.createdAt = {};
      if (from) dateFilter.createdAt.$gte = new Date(from);
      if (to) dateFilter.createdAt.$lte = new Date(to);
    }

    let rows = [];
    if (type === 'farmers') {
      rows = await User.find({ role: { $ne: 'admin' }, ...dateFilter })
        .select('name email phone location farmDetails isActive isEmailVerified createdAt')
        .sort({ createdAt: -1 })
        .lean();
    } else if (type === 'scans') {
      rows = await DiseaseScan.find(dateFilter).populate('user', 'name email').sort({ createdAt: -1 }).lean();
    } else if (type === 'tickets') {
      rows = await PlatformFeedback.find(dateFilter).populate('user', 'name email').sort({ createdAt: -1 }).lean();
    } else if (type === 'listings') {
      rows = await MarketListing.find(dateFilter).populate('farmer', 'name email').sort({ createdAt: -1 }).lean();
    } else if (type === 'advisories') {
      rows = await Advisory.find(dateFilter).sort({ createdAt: -1 }).lean();
    } else if (type === 'schemes') {
      rows = await GovernmentScheme.find(dateFilter).sort({ createdAt: -1 }).lean();
    }

    res.json({ success: true, type, count: rows.length, generatedAt: new Date().toISOString(), rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};
