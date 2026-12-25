const mongoose = require('mongoose');

const watchlistSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true, default: null },
    keyword: { type: String, required: true, trim: true, lowercase: true },
    workMode: {
      type: String,
      enum: ['all', 'remote', 'hybrid', 'onsite'],
      default: 'all',
    },
    maxYears: { type: Number, default: null },
    intervalHours: { type: Number, default: 12, min: 1 },
    emailNotify: { type: Boolean, default: true },
    notifyEmail: { type: String, default: '' },
    telegramChatId: { type: String, default: '' },
    active: { type: Boolean, default: true },
    lastRunAt: { type: Date, default: null },
  },
  { timestamps: true }
);

watchlistSchema.index({ userId: 1, keyword: 1 }, { unique: true });

module.exports = mongoose.model('Watchlist', watchlistSchema);
