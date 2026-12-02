const mongoose = require('mongoose');

const knowledgeDocumentSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 300 },
  sourceOrganization: { type: String, required: true, trim: true },
  author: { type: String, trim: true, default: '' },
  publicationDate: { type: Date, default: null },
  referenceUrl: { type: String, trim: true, default: '' },
  crop: { type: String, trim: true, default: 'General' },
  region: { type: String, trim: true, default: 'All India' },
  category: { type: String, trim: true, default: 'Guideline' },
  summary: { type: String, trim: true, default: '' },
  verificationStatus: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'archived'],
    default: 'pending',
    index: true,
  },
  reviewerName: { type: String, trim: true, default: '' },
  lastReviewedAt: { type: Date, default: null },
  nextReviewAt: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

module.exports = mongoose.model('KnowledgeDocument', knowledgeDocumentSchema);
