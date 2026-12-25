const express = require('express');
const Profile = require('../models/Profile');
const { requireAuth } = require('../middleware/auth');
const { findTopMatchesInMemory } = require('../services/aiMatcher');

const router = express.Router();
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

router.use(requireAuth);

// GET /api/profile - returns saved profile metadata (without persisting/returning saved job matches)
router.get('/', async (req, res) => {
  try {
    const profile = await Profile.findOne({ userId: req.user._id }).lean();
    res.json({ profile: profile || null, topMatches: [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/profile/check - score jobs in memory against entered skills without saving jobs/scores to DB
router.post('/check', async (req, res) => {
  try {
    const { name, email, skills, yearsExperience, resumeSummary } = req.body || {};
    if (email && String(email).trim() && !EMAIL_REGEX.test(String(email).trim())) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    const cleanSkills = Array.isArray(skills)
      ? skills.map((s) => String(s).trim()).filter(Boolean)
      : String(skills || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

    const tempProfile = {
      name: (name || req.user.name || 'Candidate').trim(),
      email: (email || req.user.email || '').trim(),
      skills: cleanSkills,
      yearsExperience: Math.max(0, Number(yearsExperience) || 0),
      resumeSummary: (resumeSummary || '').trim(),
    };

    const topMatches = await findTopMatchesInMemory(tempProfile, 5, req.user._id);
    res.json({ topMatches });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
