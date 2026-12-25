const mongoose = require('mongoose');

const profileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true, sparse: true },
    name: { type: String, default: 'Candidate', trim: true },
    email: { type: String, default: '', trim: true },
    skills: [{ type: String, trim: true }],
    yearsExperience: { type: Number, default: 2, min: 0 },
    resumeSummary: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Profile', profileSchema);
