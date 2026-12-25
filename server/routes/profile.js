const express = require('express');
const Profile = require('../models/Profile');
const { requireAuth } = require('../middleware/auth');
const { scoreAndUpdateAllJobs, getTopMatchedJobsWithDrafts } = require('../services/aiMatcher');

const router = express.Router();

router.use(requireAuth);

// GET /api/profile
router.get('/', async (req, res) => {
  try {
    const profile = await Profile.findOne({ userId: req.user._id }).lean();
    const topMatches = profile ? await getTopMatchedJobsWithDrafts(profile, 5, req.user._id) : [];
    res.json({ profile: profile || null, topMatches });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/profile - save resume/skills, re-score all existing jobs for this user, and return top 5 matches + drafts
router.put('/', async (req, res) => {
  try {
    const { name, email, skills, yearsExperience, resumeSummary } = req.body;

    const cleanSkills = Array.isArray(skills)
      ? skills.map((s) => String(s).trim()).filter(Boolean)
      : String(skills || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

    const profile = await Profile.findOneAndUpdate(
      { userId: req.user._id },
      {
        userId: req.user._id,
        name: (name || req.user.name || 'Candidate').trim(),
        email: (email || req.user.email || '').trim(),
        skills: cleanSkills,
        yearsExperience: Math.max(0, Number(yearsExperience) || 0),
        resumeSummary: (resumeSummary || '').trim(),
      },
      { upsert: true, new: true }
    );

    const rescoredCount = await scoreAndUpdateAllJobs(profile, req.user._id);
    const topMatches = await getTopMatchedJobsWithDrafts(profile, 5, req.user._id);
    res.json({ profile, rescoredCount, topMatches });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
