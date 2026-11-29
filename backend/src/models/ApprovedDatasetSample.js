const mongoose = require('mongoose');

const approvedDatasetSampleSchema = new mongoose.Schema({
  sampleId: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  feedbackId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'DiseaseFeedback',
    default: null,
    index: true,
  },
  requestId: {
    type: String,
    default: null,
  },
  imageSha256: {
    type: String,
    required: true,
    index: true,
  },
  dhash: {
    type: String,
    default: null,
    index: true,
  },
  cropSlug: {
    type: String,
    required: true,
    index: true,
  },
  diseaseSlug: {
    type: String,
    required: true,
    index: true,
  },
  cropLabel: {
    type: String,
    default: '',
  },
  diseaseLabel: {
    type: String,
    default: '',
  },
  classLabel: {
    type: String,
    required: true,
    index: true,
  },
  split: {
    type: String,
    enum: ['train', 'val'],
    default: 'train',
  },
  format: {
    type: String,
    default: 'plantguard-imagefolder-v1',
  },
  relativePath: {
    type: String,
    required: true,
  },
  imageMimeType: {
    type: String,
    default: 'image/jpeg',
  },
  imageData: {
    type: Buffer,
    default: null,
  },
  hasImage: {
    type: Boolean,
    default: false,
  },
  predictedCrop: {
    type: String,
    default: null,
  },
  predictedDisease: {
    type: String,
    default: null,
  },
  farmerNote: {
    type: String,
    default: '',
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  reviewedAt: {
    type: Date,
    default: Date.now,
  },
  syncedToMl: {
    type: Boolean,
    default: false,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('ApprovedDatasetSample', approvedDatasetSampleSchema);
