const mongoose = require('mongoose');

const diseaseEntrySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  symptoms: { type: String, trim: true, default: '' },
  causes: { type: String, trim: true, default: '' },
  preventiveMeasures: { type: String, trim: true, default: '' },
  treatmentRecommendations: { type: String, trim: true, default: '' },
  referenceSource: { type: String, trim: true, default: '' },
  expertStatus: {
    type: String,
    enum: ['pending', 'verified', 'rejected'],
    default: 'pending',
  },
}, { _id: true });

const cropCatalogSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, index: true },
  scientificName: { type: String, trim: true, default: '' },
  category: { type: String, trim: true, default: 'Cereal / Vegetable', index: true },
  description: { type: String, trim: true, default: '' },
  seasons: [{ type: String, trim: true }],
  suitableSoils: [{ type: String, trim: true }],
  regions: [{ type: String, trim: true }],
  irrigationRequirements: { type: String, trim: true, default: '' },
  guidelines: { type: String, trim: true, default: '' },
  imageUrl: { type: String, trim: true, default: '' },
  diseases: [diseaseEntrySchema],
  status: { type: String, enum: ['active', 'archived'], default: 'active', index: true },
}, { timestamps: true });

module.exports = mongoose.model('CropCatalog', cropCatalogSchema);
