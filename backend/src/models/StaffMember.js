const mongoose = require('mongoose');

const staffMemberSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true },
  phone: { type: String, trim: true, default: '' },
  designation: { type: String, required: true, trim: true },
  department: { type: String, trim: true, default: 'Agricultural Operations' },
  joiningDate: { type: Date, default: Date.now },
  status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
}, { timestamps: true });

module.exports = mongoose.model('StaffMember', staffMemberSchema);
