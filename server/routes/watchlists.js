const express = require('express');
const Watchlist = require('../models/Watchlist');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const watchlists = await Watchlist.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
    res.json({ watchlists });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { keyword, intervalHours = 12, emailNotify = true, notifyEmail = '' } = req.body;
    if (!keyword || !keyword.trim()) {
      return res.status(400).json({ error: 'Keyword is required' });
    }

    const cleanKeyword = keyword.trim().toLowerCase();
    const watch = await Watchlist.findOneAndUpdate(
      { userId: req.user._id, keyword: cleanKeyword },
      {
        userId: req.user._id,
        keyword: cleanKeyword,
        intervalHours: Math.max(1, Number(intervalHours) || 12),
        emailNotify: Boolean(emailNotify),
        notifyEmail: notifyEmail.trim(),
        active: true,
      },
      { upsert: true, new: true }
    );

    res.status(201).json(watch);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const updated = await Watchlist.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      req.body,
      { new: true }
    );
    if (!updated) return res.status(404).json({ error: 'Watchlist not found' });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    await Watchlist.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
