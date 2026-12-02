const mongoose = require('mongoose');

const advisorySchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 240 },
  description: { type: String, required: true, trim: true, maxlength: 8000 },
  category: {
    type: String,
    enum: [
      'crop_cultivation',
      'fertiliser_management',
      'pest_management',
      'disease_management',
      'irrigation',
      'harvesting',
      'soil_health',
      'seasonal_guidance',
      'agricultural_news',
      'emergency_warnings',
    ],
    default: 'crop_cultivation',
    index: true,
  },
  targetCrop: { type: String, trim: true, default: 'All Crops' },
  targetDistrict: { type: String, trim: true, default: 'All Districts' },
  targetBlock: { type: String, trim: true, default: '' },
  targetFarmerGroup: { type: String, trim: true, default: 'All Farmers' },
  language: { type: String, enum: ['en', 'hi', 'bn'], default: 'en' },
  status: {
    type: String,
    enum: ['draft', 'scheduled', 'published', 'archived'],
    default: 'draft',
    index: true,
  },
  publishAt: { type: Date, default: null },
  expiresAt: { type: Date, default: null },
  author: { type: String, trim: true, default: 'AgriSathi Editorial' },
  sourceOrganization: { type: String, trim: true, default: 'AgriSathi' },
  verificationStatus: {
    type: String,
    enum: ['unverified', 'verified'],
    default: 'unverified',
  },
  imageUrl: { type: String, trim: true, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

module.exports = mongoose.model('Advisory', advisorySchema);
