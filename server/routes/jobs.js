const express = require('express');
const Job = require('../models/Job');
const ScrapeRun = require('../models/ScrapeRun');
const Profile = require('../models/Profile');
const UserJobState = require('../models/UserJobState');
const { requireAuth } = require('../middleware/auth');
const { runJobScrape, AVAILABLE_SOURCES } = require('../scrapers');
const { jobsToCsv } = require('../services/exporter');
const { sendJobDigestEmail } = require('../services/mailer');
const { generateCoverLetter } = require('../services/aiMatcher');

const router = express.Router();
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

router.use(requireAuth);

/**
 * Helper to build a Job filter + merge per-user UserJobState for a user.
 */
async function getUserJobsWithState(userId, query) {
  const { search, source, status, workMode, maxYears, keyword } = query;
  const baseFilter = {};

  if (source && source !== 'all') baseFilter.source = source;
  if (workMode && workMode !== 'all') baseFilter.workMode = workMode;
  if (maxYears !== undefined && maxYears !== '' && maxYears !== 'all') {
    const cap = Number(maxYears);
    if (!Number.isNaN(cap)) {
      baseFilter.$and = [
        ...(baseFilter.$and || []),
        { $or: [{ minYears: { $lte: cap } }, { minYears: null }] },
      ];
    }
  }
  if (keyword) baseFilter.keyword = new RegExp(keyword, 'i');
  if (search) {
    const rx = new RegExp(search, 'i');
    baseFilter.$and = [
      ...(baseFilter.$and || []),
      { $or: [{ title: rx }, { company: rx }, { location: rx }, { tags: rx }] },
    ];
  }

  const [allJobs, userStates] = await Promise.all([
    Job.find(baseFilter).sort({ scrapedAt: -1 }).lean(),
    UserJobState.find({ userId }).lean(),
  ]);

  const stateMap = new Map(userStates.map((s) => [String(s.jobId), s]));

  // Merge user-specific status, matchScore, skills, drafts, and hidden flag
  const wantHidden = status === 'hidden';
  const mergedAll = [];
  for (const job of allJobs) {
    const st = stateMap.get(String(job._id));
    const isHidden = Boolean(st?.hidden);
    if (wantHidden ? !isHidden : isHidden) continue;

    mergedAll.push({
      ...job,
      status: st?.status || 'new',
      hidden: isHidden,
      matchScore: st?.matchScore ?? null,
      matchedSkills: st?.matchedSkills || [],
      missingSkills: st?.missingSkills || [],
      coverLetter: st?.coverLetter || '',
      coldEmail: st?.coldEmail || '',
    });
  }

  const filtered =
    status && status !== 'all' && status !== 'hidden'
      ? mergedAll.filter((j) => j.status === status)
      : mergedAll;

  return { filtered, stateMap };
}

// GET /api/jobs - list & filter jobs with per-user status & pagination
router.get('/', async (req, res) => {
  try {
    const { sort = 'latest', page = 1, limit = 10 } = req.query;
    const { filtered } = await getUserJobsWithState(req.user._id, req.query);

    if (sort === 'match') {
      filtered.sort((a, b) => (b.matchScore ?? -1) - (a.matchScore ?? -1));
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(Math.max(1, Number(limit) || 10), 100);
    const skip = (pageNum - 1) * limitNum;
    const pagedJobs = filtered.slice(skip, skip + limitNum);
    const totalFiltered = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / limitNum));

    // Per-user stats across all non-hidden jobs
    const [totalRaw, hiddenCount, savedCount, appliedCount, ignoredCount] = await Promise.all([
      Job.countDocuments(),
      UserJobState.countDocuments({ userId: req.user._id, hidden: true }),
      UserJobState.countDocuments({ userId: req.user._id, hidden: { $ne: true }, status: 'saved' }),
      UserJobState.countDocuments({ userId: req.user._id, hidden: { $ne: true }, status: 'applied' }),
      UserJobState.countDocuments({ userId: req.user._id, hidden: { $ne: true }, status: 'ignored' }),
    ]);

    const total = Math.max(0, totalRaw - hiddenCount);
    const newCount = Math.max(0, total - savedCount - appliedCount - ignoredCount);

    res.json({
      jobs: pagedJobs,
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalFiltered,
        totalPages,
      },
      stats: { total, new: newCount, saved: savedCount, applied: appliedCount, hidden: hiddenCount },
      availableSources: AVAILABLE_SOURCES,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/jobs/scrape - trigger a scrape from dashboard (shared Job pool, per-user state)
router.post('/scrape', async (req, res) => {
  try {
    const { keyword, sources, workMode = 'all', maxYears = null } = req.body;
    if (!keyword || !keyword.trim()) {
      return res.status(400).json({ error: 'Keyword or URL is required' });
    }
    const result = await runJobScrape({
      keyword: keyword.trim(),
      sources: Array.isArray(sources) && sources.length ? sources : undefined,
      workMode,
      maxYears,
      triggeredBy: 'dashboard',
      userId: req.user._id,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/jobs/export - download CSV with per-user status
router.get('/export', async (req, res) => {
  try {
    const { filtered } = await getUserJobsWithState(req.user._id, req.query);
    const csv = jobsToCsv(filtered.slice(0, 500));

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="jobs-export.csv"');
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/jobs/email - send job digest via Gmail
router.post('/email', async (req, res) => {
  try {
    const { to, keyword, status } = req.body;
    if (to && String(to).trim() && !EMAIL_REGEX.test(String(to).trim())) {
      return res.status(400).json({ error: 'Please enter a valid recipient email address' });
    }
    const { filtered } = await getUserJobsWithState(req.user._id, { keyword, status });
    const jobs = filtered.slice(0, 30);

    if (jobs.length === 0) {
      return res.status(400).json({ error: 'No matching jobs found to email' });
    }

    const info = await sendJobDigestEmail({
      to: to || req.user.email,
      keyword: keyword || 'Latest Jobs',
      jobs,
    });
    res.json({ ok: true, ...info });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/jobs/runs - recent scrape runs for this user
router.get('/runs', async (req, res) => {
  try {
    const runs = await ScrapeRun.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(30).lean();
    res.json({ runs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/jobs/:id/coverletter - generate tailored cover letter or cold email (on-demand)
router.post('/:id/coverletter', async (req, res) => {
  try {
    const job = await Job.findById(req.params.id).lean();
    if (!job) return res.status(404).json({ error: 'Job not found' });

    const { type = 'cover_letter', profile: bodyProfile, persist = false } = req.body || {};
    const profile = bodyProfile || (await Profile.findOne({ userId: req.user._id }).lean());
    const result = await generateCoverLetter(job, profile, type, req.user._id, Boolean(persist));
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/jobs/:id - update per-user job status (only store non-default states)
router.patch('/:id', async (req, res) => {
  try {
    const { status } = req.body;
    if (!['new', 'saved', 'applied', 'ignored'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    const job = await Job.findById(req.params.id).lean();
    if (!job) return res.status(404).json({ error: 'Job not found' });

    if (status === 'new') {
      await UserJobState.findOneAndDelete({ userId: req.user._id, jobId: req.params.id });
      return res.json({ ...job, status: 'new' });
    }

    const state = await UserJobState.findOneAndUpdate(
      { userId: req.user._id, jobId: req.params.id },
      { $set: { status, hidden: false } },
      { upsert: true, new: true }
    );
    res.json({ ...job, status: state.status });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/jobs/:id/restore - unhide a previously hidden job for this user
router.post('/:id/restore', async (req, res) => {
  try {
    const existing = await UserJobState.findOne({ userId: req.user._id, jobId: req.params.id });
    if (existing) {
      if (existing.status === 'new') {
        await UserJobState.deleteOne({ _id: existing._id });
      } else {
        existing.hidden = false;
        await existing.save();
      }
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/jobs/:id - hide job for this user without deleting shared job for other users
router.delete('/:id', async (req, res) => {
  try {
    await UserJobState.findOneAndUpdate(
      { userId: req.user._id, jobId: req.params.id },
      { $set: { hidden: true } },
      { upsert: true }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
