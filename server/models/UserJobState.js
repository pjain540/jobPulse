const mongoose = require('mongoose');

const userJobStateSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true, index: true },
    status: {
      type: String,
      enum: ['new', 'saved', 'applied', 'ignored'],
      default: 'new',
      index: true,
    },
    hidden: { type: Boolean, default: false, index: true },
    matchScore: { type: Number, default: null, index: true },
    matchedSkills: [{ type: String }],
    missingSkills: [{ type: String }],
    coverLetter: { type: String, default: '' },
    coldEmail: { type: String, default: '' },
  },
  { timestamps: true }
);

userJobStateSchema.index({ userId: 1, jobId: 1 }, { unique: true });

module.exports = mongoose.model('UserJobState', userJobStateSchema);
