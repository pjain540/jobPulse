const express = require('express');
const User = require('../models/User');
const { hashPassword, verifyPassword, signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    const existing = await User.findOne({ email: cleanEmail });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const user = await User.create({
      name: String(name).trim(),
      email: cleanEmail,
      passwordHash: hashPassword(String(password)),
    });

    const token = signToken({ userId: String(user._id) });
    res.status(201).json({
      token,
      user: { _id: user._id, name: user.name, email: user.email },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    const user = await User.findOne({ email: cleanEmail });
    if (!user || !verifyPassword(String(password), user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signToken({ userId: String(user._id) });
    res.json({
      token,
      user: { _id: user._id, name: user.name, email: user.email },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// PUT /api/auth/me - update account name, email, or password
router.put('/me', requireAuth, async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const updates = {};

    if (name && String(name).trim()) {
      updates.name = String(name).trim();
    }

    if (email && String(email).trim()) {
      const cleanEmail = String(email).trim().toLowerCase();
      if (!EMAIL_REGEX.test(cleanEmail)) {
        return res.status(400).json({ error: 'Please enter a valid email address' });
      }
      if (cleanEmail !== req.user.email) {
        const exists = await User.findOne({ email: cleanEmail, _id: { $ne: req.user._id } });
        if (exists) {
          return res.status(409).json({ error: 'Another account already uses this email' });
        }
        updates.email = cleanEmail;
      }
    }

    if (password && String(password).trim()) {
      if (String(password).length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters' });
      }
      updates.passwordHash = hashPassword(String(password));
    }

    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true }
    ).select('-passwordHash');

    res.json({ user: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
