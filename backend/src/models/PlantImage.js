const mongoose = require('mongoose');

const plantImageSchema = new mongoose.Schema({
  imageSha256: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  requestId: {
    type: String,
    default: null,
    index: true,
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  mimeType: {
    type: String,
    default: 'image/jpeg',
  },
  originalName: {
    type: String,
    default: 'plant_leaf.jpg',
  },
  sizeBytes: {
    type: Number,
    default: 0,
  },
  imageData: {
    type: Buffer,
    required: true,
  },
  source: {
    type: String,
    enum: ['chatbot', 'plant_doctor', 'admin_upload'],
    default: 'chatbot',
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('PlantImage', plantImageSchema);
