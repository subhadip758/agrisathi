const mongoose = require('mongoose');

const diseaseScanSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true,
  },
  requestId: {
    type: String,
    required: true,
    index: true,
  },
  imageSha256: {
    type: String,
    default: null,
    index: true,
  },
  cropSlug: {
    type: String,
    default: null,
    index: true,
  },
  cropName: {
    type: String,
    default: null,
  },
  diseaseSlug: {
    type: String,
    default: null,
  },
  diseaseName: {
    type: String,
    default: null,
  },
  pipelineOutcome: {
    type: String,
    default: 'UNKNOWN',
  },
  confidence: {
    type: Number,
    default: null,
  },
  source: {
    type: String,
    enum: ['plant_doctor', 'plant_doctor_learned', 'plant_doctor_multi_view', 'chatbot', 'chatbot_learned'],
    default: 'plant_doctor',
  },
  modelVersion: {
    type: String,
    default: 'plantguard-v1',
  },
  learnedFromFeedback: {
    type: Boolean,
    default: false,
  },
  instructionSheet: {
    type: mongoose.Schema.Types.Mixed,
    default: null,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('DiseaseScan', diseaseScanSchema);
