const mongoose = require('mongoose');
const MarketListing = require('../models/MarketListing');
const CropFreshnessRule = require('../models/CropFreshnessRule');
const GovernmentScheme = require('../models/GovernmentScheme');
const MarketReport = require('../models/MarketReport');
const MarketFeedback = require('../models/MarketFeedback');
const CommunityReport = require('../models/CommunityReport');
const ChatHistory = require('../models/ChatHistory');
const DiseaseFeedback = require('../models/DiseaseFeedback');
const DiseaseScan = require('../models/DiseaseScan');
const PlatformConfig = require('../models/PlatformConfig');
const PlatformFeedback = require('../models/PlatformFeedback');
const TargetedAlert = require('../models/TargetedAlert');
const User = require('../models/User');
const { generateToken } = require('../config/jwt');
const { AUTHENTIC_TRILINGUAL_SCHEMES } = require('./schemeController');

async function getOrCreatePlatformConfig() {
  if (!mongoose.connection || mongoose.connection.readyState !== 1) {
    return {
      key: 'global',
      announcement: { enabled: false, title: '', message: '', severity: 'info' },
      maintenanceMode: { enabled: false, message: 'Scheduled maintenance in progress.' },
      features: {
        chatbot: true,
        plantDoctor: true,
        soilAnalysis: true,
        weather: true,
        irrigation: true,
        waterAnalytics: true,
        yieldPrediction: true,
        marketplace: true,
        schemes: true,
        community: true,
      },
    };
  }
  let cfg = await PlatformConfig.findOne({ key: 'global' }).lean();
  if (!cfg) {
    const created = await PlatformConfig.create({ key: 'global' });
    cfg = created.toObject();
  }
  return cfg;
}

// ── Strict Admin Login ────────────────────────────────────────────────────────
exports.adminLogin = async (req, res) => {
  try {
    const email = req.body?.email ? String(req.body.email).trim().toLowerCase() : '';
    const password = req.body?.password ? String(req.body.password) : '';

    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Email and password are required' });
    }
    if (!mongoose.connection || mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, error: 'Database unavailable' });
    }

    const envAdminEmail = (process.env.ADMIN_EMAIL || 'admin@agrisathi.com').trim().toLowerCase();
    const envAdminPassword = process.env.ADMIN_PASSWORD || 'AgriAdmin@2026!';

    let user = await User.findOne({ email }).select('+password');

    // Provision or authenticate configured primary admin account
    if (!user && email === envAdminEmail && password === envAdminPassword) {
      user = await User.create({
        name: 'AgriSathi Administrator',
        email: envAdminEmail,
        password: envAdminPassword,
        role: 'admin',
        isEmailVerified: true,
        isActive: true,
        profileCompleted: true,
      });
    }

    if (!user) {
      return res.status(401).json({ success: false, error: 'Invalid admin credentials' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: 'Invalid admin credentials' });
    }

    if (user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'Access denied. This portal is restricted to authorized administrators only.',
      });
    }

    if (user.isActive === false) {
      return res.status(403).json({ success: false, error: 'Admin account is deactivated.' });
    }

    await user.updateLastLogin();
    const token = generateToken(user._id);
    const userObj = user.toObject();
    delete userObj.password;

    return res.status(200).json({
      success: true,
      token,
      user: userObj,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

exports.getAdminMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    user: req.adminUser,
  });
};

// ── Public Platform Config (consumed by main AgriSathi app) ──────────────────
exports.getPublicConfig = async (req, res) => {
  try {
    const cfg = await getOrCreatePlatformConfig();
    return res.status(200).json({
      success: true,
      config: {
        announcement: cfg.announcement,
        maintenanceMode: cfg.maintenanceMode,
        features: cfg.features,
        updatedAt: cfg.updatedAt,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

exports.getAdminConfig = async (req, res) => {
  try {
    const cfg = await getOrCreatePlatformConfig();
    return res.status(200).json({ success: true, config: cfg });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

exports.updateAdminConfig = async (req, res) => {
  try {
    const { announcement, maintenanceMode, features } = req.body || {};
    const existing = await getOrCreatePlatformConfig();

    const nextUpdate = {
      announcement: announcement
        ? {
            enabled: Boolean(announcement.enabled),
            title: String(announcement.title || '').trim(),
            message: String(announcement.message || '').trim(),
            severity: ['info', 'warning', 'urgent'].includes(announcement.severity)
              ? announcement.severity
              : 'info',
            updatedAt: new Date(),
          }
        : existing.announcement,
      maintenanceMode: maintenanceMode
        ? {
            enabled: Boolean(maintenanceMode.enabled),
            message: String(maintenanceMode.message || '').trim() || existing.maintenanceMode?.message,
          }
        : existing.maintenanceMode,
      features: features ? { ...(existing.features || {}), ...features } : existing.features,
      updatedBy: req.adminUser?._id || null,
    };

    const updated = await PlatformConfig.findOneAndUpdate(
      { key: 'global' },
      nextUpdate,
      { upsert: true, new: true }
    );

    return res.status(200).json({
      success: true,
      message: 'Platform configuration updated and published to all AgriSathi users',
      config: updated,
    });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

// ── GET Admin System Stats ────────────────────────────────────────────────────
exports.getAdminStats = async (req, res) => {
  try {
    const isConnected = mongoose.connection && mongoose.connection.readyState === 1;
    if (!isConnected) {
      return res.status(503).json({ success: false, error: 'Database unavailable' });
    }

    const [
      totalUsers,
      activeUsers,
      verifiedUsers,
      activeListings,
      totalSchemes,
      totalChats,
      totalFeedback,
      pendingFeedback,
      totalPlatformFeedback,
      openComplaints,
      totalScans,
    ] = await Promise.all([
      User.countDocuments({ role: { $ne: 'admin' } }),
      User.countDocuments({ role: { $ne: 'admin' }, isActive: { $ne: false } }),
      User.countDocuments({ role: { $ne: 'admin' }, isEmailVerified: true }),
      MarketListing.countDocuments({ status: 'active' }),
      GovernmentScheme.countDocuments({ status: 'published' }),
      ChatHistory.countDocuments(),
      DiseaseFeedback.countDocuments(),
      DiseaseFeedback.countDocuments({ reviewStatus: 'pending_review' }),
      PlatformFeedback.countDocuments({ type: 'dashboard_feedback' }),
      PlatformFeedback.countDocuments({ type: { $in: ['helpdesk_complaint', 'helpdesk_officer_inquiry'] }, status: 'open' }),
      DiseaseScan.countDocuments(),
    ]);

    res.json({
      success: true,
      stats: {
        totalUsers,
        activeUsers,
        verifiedUsers,
        activeListings,
        totalSchemes: totalSchemes || (AUTHENTIC_TRILINGUAL_SCHEMES ? AUTHENTIC_TRILINGUAL_SCHEMES.length : 0),
        totalChats,
        totalFeedback,
        pendingFeedback,
        totalPlatformFeedback,
        openComplaints,
        totalScans,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── User Management ───────────────────────────────────────────────────────────
exports.getUsers = async (req, res) => {
  try {
    const users = await User.find({ role: { $ne: 'admin' } })
      .select('-password -passwordResetToken -emailVerificationToken')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    res.json({ success: true, count: users.length, users });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.toggleUserActive = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) return res.status(404).json({ success: false, error: 'User not found' });
    if (user.role === 'admin') {
      return res.status(400).json({ success: false, error: 'Cannot deactivate admin account' });
    }
    user.isActive = !user.isActive;
    await user.save({ validateBeforeSave: false });
    res.json({ success: true, user });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

// ── GET Marketplace & Community Moderation Reports ───────────────────────────
exports.getReports = async (req, res) => {
  try {
    let marketReports = [];
    let communityReports = [];

    if (mongoose.connection && mongoose.connection.readyState === 1) {
      marketReports = await MarketReport.find().populate('listing reportedSeller reporter').sort({ createdAt: -1 });
      communityReports = await CommunityReport.find().populate('reporter').sort({ createdAt: -1 });
    }

    res.json({
      success: true,
      data: {
        marketReports,
        communityReports,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── Update Report Moderation Status ──────────────────────────────────────────
exports.updateReportStatus = async (req, res) => {
  try {
    const { reportType, status, adminNotes } = req.body;
    const reportId = req.params.id;

    if (reportType === 'market' && mongoose.connection && mongoose.connection.readyState === 1) {
      await MarketReport.findByIdAndUpdate(reportId, { status, adminNotes });
    } else if (reportType === 'community' && mongoose.connection && mongoose.connection.readyState === 1) {
      await CommunityReport.findByIdAndUpdate(reportId, { status, adminNotes });
    }

    res.json({ success: true, message: `Report status updated to ${status}` });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

// ── GET/PUT Crop Freshness Rules ──────────────────────────────────────────────
exports.getFreshnessRules = async (req, res) => {
  try {
    const rules = await CropFreshnessRule.find().sort({ cropName: 1 });
    res.json({ success: true, count: rules.length, data: rules });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.upsertFreshnessRule = async (req, res) => {
  try {
    const { cropName, storageType = 'fresh', newly_arrived_days, fresh_days, aging_days, old_after_days, source, sourceUrl } = req.body;

    const rule = await CropFreshnessRule.findOneAndUpdate(
      { cropName: cropName.toLowerCase(), storageType },
      {
        cropName: cropName.toLowerCase(),
        storageType,
        newly_arrived_days,
        fresh_days,
        aging_days,
        old_after_days,
        source: source || 'ICAR Verified Rule',
        sourceUrl: sourceUrl || 'https://icar.org.in',
        lastVerifiedAt: new Date(),
        verificationStatus: 'verified_production',
      },
      { upsert: true, new: true }
    );

    res.json({ success: true, message: 'Freshness rule saved', data: rule });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

// ── Moderate Market Listing ───────────────────────────────────────────────────
exports.moderateListing = async (req, res) => {
  try {
    const { status, moderationNotes } = req.body;
    const listing = await MarketListing.findByIdAndUpdate(
      req.params.id,
      { status, moderationNotes },
      { new: true }
    );
    res.json({ success: true, message: `Listing status updated to ${status}`, data: listing });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

// ── Verify Government Scheme ──────────────────────────────────────────────────
exports.verifyScheme = async (req, res) => {
  try {
    const scheme = await GovernmentScheme.findByIdAndUpdate(
      req.params.id,
      { status: 'published', lastVerifiedAt: new Date(), verificationStatus: 'verified_production' },
      { new: true }
    );
    res.json({ success: true, message: 'Scheme verified', data: scheme });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

// ── Platform Feedbacks (Dashboard, Helpdesk Complaints, Market) ───────────────
exports.getPlatformFeedbacks = async (req, res) => {
  try {
    const [dashboardFeedbacks, complaints, officerInquiries, marketFeedbacks, marketReports, communityReports] =
      await Promise.all([
        PlatformFeedback.find({ type: 'dashboard_feedback' }).populate('user', 'name email').sort({ createdAt: -1 }).limit(100).lean(),
        PlatformFeedback.find({ type: 'helpdesk_complaint' }).populate('user', 'name email').sort({ createdAt: -1 }).limit(100).lean(),
        PlatformFeedback.find({ type: 'helpdesk_officer_inquiry' }).populate('user', 'name email').sort({ createdAt: -1 }).limit(100).lean(),
        MarketFeedback.find().populate('listing', 'title cropType').populate('buyer', 'name email').sort({ createdAt: -1 }).limit(100).lean(),
        MarketReport.find().populate('listing reportedSeller reporter').sort({ createdAt: -1 }).limit(100).lean(),
        CommunityReport.find().populate('reporter').sort({ createdAt: -1 }).limit(100).lean(),
      ]);

    res.json({
      success: true,
      data: {
        dashboardFeedbacks,
        complaints,
        officerInquiries,
        marketFeedbacks,
        marketReports,
        communityReports,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.updatePlatformFeedbackStatus = async (req, res) => {
  try {
    const { status, adminNotes } = req.body || {};
    if (!['open', 'in_review', 'resolved', 'dismissed'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Invalid status' });
    }
    const updated = await PlatformFeedback.findByIdAndUpdate(
      req.params.id,
      {
        status,
        adminNotes: String(adminNotes || '').trim(),
        ...(status === 'resolved' || status === 'dismissed'
          ? { resolvedAt: new Date(), resolvedBy: req.adminUser?._id || null }
          : {}),
      },
      { new: true }
    );
    if (!updated) return res.status(404).json({ success: false, error: 'Record not found' });
    res.json({ success: true, item: updated });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

exports.getAdminMarketListings = async (req, res) => {
  try {
    const listings = await MarketListing.find()
      .populate('farmer', 'name email phone')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ success: true, listings });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.getAdminSchemes = async (req, res) => {
  try {
    let schemes = await GovernmentScheme.find().sort({ createdAt: -1 }).limit(100).lean();
    if (!schemes || schemes.length === 0) {
      schemes = (AUTHENTIC_TRILINGUAL_SCHEMES || []).map((s) => ({
        ...s,
        status: 'published',
      }));
    }
    res.json({ success: true, schemes });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── Admin Security: Change Password & Multi-Admin Management ──────────────────
exports.changeAdminPassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 8) {
      return res.status(400).json({
        success: false,
        error: 'Current password and a new password (min 8 characters) are required.',
      });
    }
    const admin = await User.findById(req.adminUser._id).select('+password');
    if (!admin) return res.status(404).json({ success: false, error: 'Admin not found' });
    const isMatch = await admin.comparePassword(currentPassword);
    if (!isMatch) return res.status(401).json({ success: false, error: 'Current password is incorrect' });

    admin.password = newPassword;
    await admin.save();
    return res.json({ success: true, message: 'Admin password updated successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

exports.getAdmins = async (req, res) => {
  try {
    const admins = await User.find({ role: 'admin' }).select('name email isActive lastLogin createdAt').sort({ createdAt: -1 }).lean();
    res.json({ success: true, admins });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.createAdmin = async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!name || !email || password.length < 8) {
      return res.status(400).json({ success: false, error: 'Name, valid email, and password (min 8 chars) are required' });
    }
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists' });
    }
    const created = await User.create({
      name,
      email,
      password,
      role: 'admin',
      isEmailVerified: true,
      isActive: true,
      profileCompleted: true,
    });
    const obj = created.toObject();
    delete obj.password;
    res.status(201).json({ success: true, admin: obj });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

exports.getDiseaseScans = async (req, res) => {
  try {
    const scans = await DiseaseScan.find()
      .populate('user', 'name email')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ success: true, scans });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── Analytics Trends (Daily Registrations, Disease Crops, Feedback Ratio) ─────
exports.getAnalyticsTrends = async (req, res) => {
  try {
    const sevenDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const [regAgg, cropAgg, likesCount, dislikesCount, topMisclassified] = await Promise.all([
      User.aggregate([
        { $match: { role: { $ne: 'admin' }, createdAt: { $gte: sevenDaysAgo } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      DiseaseFeedback.aggregate([
        { $match: { predictedCrop: { $ne: null } } },
        { $group: { _id: '$predictedCrop', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 6 },
      ]),
      DiseaseFeedback.countDocuments({ rating: 'like' }),
      DiseaseFeedback.countDocuments({ rating: 'dislike' }),
      DiseaseFeedback.aggregate([
        { $match: { rating: 'dislike', predictedDisease: { $ne: null } } },
        { $group: { _id: { crop: '$predictedCrop', disease: '$predictedDisease' }, count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
    ]);

    const regMap = new Map(regAgg.map((r) => [r._id, r.count]));
    const dailyRegistrations = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      dailyRegistrations.push({ date: key.slice(5), count: regMap.get(key) || 0 });
    }

    res.json({
      success: true,
      trends: {
        dailyRegistrations,
        diseaseByCrop: cropAgg.map((c) => ({ crop: c._id, count: c.count })),
        feedbackRatio: { likes: likesCount, dislikes: dislikesCount },
        topMisclassified: topMisclassified.map((m) => ({
          crop: m._id?.crop || 'unknown',
          disease: m._id?.disease || 'unknown',
          count: m.count,
        })),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── Targeted Alerts (to Specific Farmers or Districts) ────────────────────────
exports.getTargetedAlerts = async (req, res) => {
  try {
    const alerts = await TargetedAlert.find()
      .populate('targetUser', 'name email')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ success: true, alerts });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.createTargetedAlert = async (req, res) => {
  try {
    const { targetType = 'all', targetUser = null, targetDistrict = '', title, message, severity = 'medium' } = req.body || {};
    if (!title || !message) {
      return res.status(400).json({ success: false, error: 'Title and message are required' });
    }
    const alert = await TargetedAlert.create({
      targetType,
      targetUser: targetType === 'user' && targetUser ? targetUser : null,
      targetDistrict: targetType === 'district' ? String(targetDistrict || '').trim() : '',
      title: String(title).trim(),
      message: String(message).trim(),
      severity,
      createdBy: req.adminUser?._id || null,
    });
    res.status(201).json({ success: true, alert });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

// ── Government Scheme Full CRUD ───────────────────────────────────────────────
exports.createAdminScheme = async (req, res) => {
  try {
    const { schemeName, department, governmentLevel = 'central', state = 'All', description, benefit, officialPortalUrl, status = 'published' } = req.body || {};
    if (!schemeName || !description || !benefit || !officialPortalUrl) {
      return res.status(400).json({ success: false, error: 'Scheme name, description, benefit, and portal URL are required' });
    }
    let domain = 'gov.in';
    try { domain = new URL(officialPortalUrl).hostname; } catch (_) {}
    const created = await GovernmentScheme.create({
      schemeName,
      department: department || 'Department of Agriculture & Farmers Welfare',
      governmentLevel,
      state,
      description,
      benefit,
      officialPortalUrl,
      sourceUrl: officialPortalUrl,
      officialSourceDomain: domain,
      status,
      lastVerifiedAt: new Date(),
    });
    res.status(201).json({ success: true, scheme: created });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

exports.updateAdminScheme = async (req, res) => {
  try {
    const updated = await GovernmentScheme.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!updated) return res.status(404).json({ success: false, error: 'Scheme not found' });
    res.json({ success: true, scheme: updated });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

exports.deleteAdminScheme = async (req, res) => {
  try {
    const deleted = await GovernmentScheme.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ success: false, error: 'Scheme not found' });
    res.json({ success: true, message: 'Scheme deleted' });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};
