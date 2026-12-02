const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  adminUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  adminEmail: { type: String, default: 'admin' },
  action: { type: String, required: true },
  module: { type: String, required: true, index: true },
  targetId: { type: String, default: null },
  details: { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('AuditLog', auditLogSchema);
