const mongoose = require('mongoose');

const diseaseFeedbackSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  sessionId: {
    type: String,
    required: true,
    index: true,
  },
  messageId: {
    type: String,
    required: true,
    index: true,
  },
  requestId: {
    type: String,
    default: null,
    index: true,
  },
  imageSha256: {
    type: String,
    default: null,
  },
  rating: {
    type: String,
    enum: ['like', 'dislike'],
    required: true,
  },
  feedbackText: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: '',
  },
  suggestedCrop: {
    type: String,
    trim: true,
    default: '',
  },
  suggestedDisease: {
    type: String,
    trim: true,
    default: '',
  },
  predictedOutcome: {
    type: String,
    default: null,
  },
  predictedCrop: {
    type: String,
    default: null,
  },
  predictedDisease: {
    type: String,
    default: null,
  },
  predictedConfidence: {
    type: Number,
    default: null,
  },
  modelVersion: {
    type: String,
    default: null,
  },
  botResponse: {
    type: String,
    maxlength: 5000,
    default: '',
  },
  // Controlled Continuous Learning Pipeline fields:
  // Never directly retrain production models on unverified feedback.
  reviewStatus: {
    type: String,
    enum: ['pending_review', 'verified_correct', 'verified_correction', 'rejected'],
    default: 'pending_review',
    index: true,
  },
  verifiedLabel: {
    cropSlug: { type: String, default: '' },
    diseaseSlug: { type: String, default: '' },
    reviewerNotes: { type: String, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  usedInTraining: {
    type: Boolean,
    default: false,
  },
  trainingBatchId: {
    type: String,
    default: null,
  },
}, {
  timestamps: true,
});

// Prevent duplicate feedback submissions from the same user for the same response
diseaseFeedbackSchema.index({ user: 1, sessionId: 1, messageId: 1 }, { unique: true });

module.exports = mongoose.model('DiseaseFeedback', diseaseFeedbackSchema);
