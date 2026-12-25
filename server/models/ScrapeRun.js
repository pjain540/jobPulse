const mongoose = require('mongoose');

const scrapeRunSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true, default: null },
    keyword: { type: String, required: true },
    sources: [{ type: String }],
    totalFound: { type: Number, default: 0 },
    newAdded: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['success', 'partial', 'failed'],
      default: 'success',
    },
    triggeredBy: {
      type: String,
      enum: ['telegram', 'dashboard', 'scheduler'],
      default: 'dashboard',
    },
    error: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ScrapeRun', scrapeRunSchema);
