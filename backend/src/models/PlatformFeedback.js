const mongoose = require('mongoose');

const platformFeedbackSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['dashboard_feedback', 'helpdesk_complaint', 'helpdesk_officer_inquiry'],
    required: true,
    index: true,
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true,
  },
  name: { type: String, trim: true, default: '' },
  email: { type: String, trim: true, default: '' },
  phone: { type: String, trim: true, default: '' },
  district: { type: String, trim: true, default: '' },
  rating: { type: Number, min: 1, max: 5, default: null },
  categories: { type: [String], default: [] },
  category: { type: String, trim: true, default: '' },
  message: { type: String, trim: true, maxlength: 3000, default: '' },
  status: {
    type: String,
    enum: ['open', 'in_review', 'resolved', 'dismissed'],
    default: 'open',
    index: true,
  },
  adminNotes: { type: String, trim: true, default: '' },
  resolvedAt: { type: Date, default: null },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: true,
});

module.exports = mongoose.model('PlatformFeedback', platformFeedbackSchema);
