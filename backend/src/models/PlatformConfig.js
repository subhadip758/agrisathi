const mongoose = require('mongoose');

const platformConfigSchema = new mongoose.Schema({
  key: {
    type: String,
    default: 'global',
    unique: true,
    required: true,
  },
  announcement: {
    enabled: { type: Boolean, default: false },
    title: { type: String, default: '' },
    message: { type: String, default: '' },
    severity: { type: String, enum: ['info', 'warning', 'urgent'], default: 'info' },
    updatedAt: { type: Date, default: Date.now },
  },
  maintenanceMode: {
    enabled: { type: Boolean, default: false },
    message: {
      type: String,
      default: 'AgriSathi is currently undergoing scheduled maintenance. Please check back shortly.',
    },
  },
  features: {
    chatbot: { type: Boolean, default: true },
    plantDoctor: { type: Boolean, default: true },
    soilAnalysis: { type: Boolean, default: true },
    weather: { type: Boolean, default: true },
    irrigation: { type: Boolean, default: true },
    waterAnalytics: { type: Boolean, default: true },
    yieldPrediction: { type: Boolean, default: true },
    marketplace: { type: Boolean, default: true },
    schemes: { type: Boolean, default: true },
    community: { type: Boolean, default: true },
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('PlatformConfig', platformConfigSchema);
