const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const PlatformFeedback = require('../models/PlatformFeedback');
const TargetedAlert = require('../models/TargetedAlert');
const Advisory = require('../models/Advisory');
const { optionalAuth, protect } = require('../middleware/authMiddleware');

router.post('/dashboard', optionalAuth, async (req, res) => {
  try {
    const { rating, categories = [], message = '' } = req.body || {};
    if (!rating || Number(rating) < 1 || Number(rating) > 5) {
      return res.status(400).json({ success: false, error: 'Rating between 1 and 5 is required' });
    }
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, error: 'Database unavailable' });
    }
    const doc = await PlatformFeedback.create({
      type: 'dashboard_feedback',
      user: req.user?._id && mongoose.Types.ObjectId.isValid(String(req.user._id)) ? req.user._id : null,
      name: req.user?.name || 'Farmer',
      email: req.user?.email || '',
      rating: Number(rating),
      categories: Array.isArray(categories) ? categories.map(String) : [],
      message: String(message || '').trim(),
      status: 'open',
    });
    return res.status(201).json({ success: true, feedback: doc });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/helpdesk', optionalAuth, async (req, res) => {
  try {
    const { type, name, email, phone, district, category, topic, message, description } = req.body || {};
    const validType = type === 'helpdesk_officer_inquiry' ? 'helpdesk_officer_inquiry' : 'helpdesk_complaint';
    const bodyText = String(description || message || '').trim();
    if (!name || (!bodyText && !topic)) {
      return res.status(400).json({ success: false, error: 'Name and description/message are required' });
    }
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, error: 'Database unavailable' });
    }
    const doc = await PlatformFeedback.create({
      type: validType,
      user: req.user?._id && mongoose.Types.ObjectId.isValid(String(req.user._id)) ? req.user._id : null,
      name: String(name || '').trim(),
      email: String(email || req.user?.email || '').trim(),
      phone: String(phone || '').trim(),
      district: String(district || '').trim(),
      category: String(category || topic || '').trim(),
      message: bodyText,
      status: 'open',
    });
    return res.status(201).json({ success: true, ticket: doc });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/my-alerts', protect, async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.json({ success: true, alerts: [] });
    }
    const uid = req.user?._id && mongoose.Types.ObjectId.isValid(String(req.user._id)) ? req.user._id : null;
    const userLoc = `${req.user?.address || ''} ${req.user?.farmDetails?.location?.district || ''} ${req.user?.farmDetails?.location?.city || ''}`.toLowerCase();

    const allActive = await TargetedAlert.find({ active: true })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const matched = allActive.filter((a) => {
      if (a.targetType === 'all') return true;
      if (a.targetType === 'user' && uid && String(a.targetUser) === String(uid)) return true;
      if (a.targetType === 'district' && a.targetDistrict) {
        return userLoc.includes(String(a.targetDistrict).trim().toLowerCase());
      }
      return false;
    });

    return res.json({ success: true, alerts: matched });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Public published agricultural advisories from Admin Portal
router.get('/public-advisories', async (req, res) => {
  try {
    const advisories = await Advisory.find({ status: 'published' }).sort({ createdAt: -1 }).limit(15).lean();
    res.json({ success: true, advisories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
