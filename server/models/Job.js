const mongoose = require('mongoose');

const jobSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    company: { type: String, default: 'Unknown', trim: true },
    location: { type: String, default: 'Remote', trim: true },
    workMode: {
      type: String,
      enum: ['remote', 'hybrid', 'onsite', 'unspecified'],
      default: 'unspecified',
      index: true,
    },
    experience: { type: String, default: '' },
    minYears: { type: Number, default: null, index: true },
    salary: { type: String, default: '' },
    tags: [{ type: String }],
    source: { type: String, required: true, index: true },
    url: { type: String, required: true, unique: true },
    description: { type: String, default: '' },
    keyword: { type: String, required: true, index: true },
    matchScore: { type: Number, default: null, index: true },
    matchedSkills: [{ type: String }],
    missingSkills: [{ type: String }],
    coverLetter: { type: String, default: '' },
    coldEmail: { type: String, default: '' },
    status: {
      type: String,
      enum: ['new', 'saved', 'applied', 'ignored'],
      default: 'new',
      index: true,
    },
    scrapedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

jobSchema.index({ title: 'text', company: 'text', tags: 'text', keyword: 'text' });

module.exports = mongoose.model('Job', jobSchema);
