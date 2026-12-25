const Job = require('../models/Job');
const ScrapeRun = require('../models/ScrapeRun');
const Profile = require('../models/Profile');
const UserJobState = require('../models/UserJobState');
const { scoreJobAgainstProfile } = require('../services/aiMatcher');
const scrapeRemoteOK = require('./remoteok');
const scrapeRemotive = require('./remotive');
const scrapeArbeitnow = require('./arbeitnow');
const scrapeGenericUrl = require('./genericUrl');
const { parseJobAttributes } = require('./parser');

const SCRAPER_MAP = {
  remoteok: scrapeRemoteOK,
  remotive: scrapeRemotive,
  arbeitnow: scrapeArbeitnow,
};

/**
 * Runs job scrapers for a keyword (or direct URL), deduplicates via MongoDB,
 * records a ScrapeRun, and returns newly added + matched jobs.
 */
async function runJobScrape({
  keyword,
  sources = ['remoteok', 'remotive', 'arbeitnow'],
  workMode = 'all',
  maxYears = null,
  triggeredBy = 'dashboard',
  userId = null,
}) {
  const cleanQuery = (keyword || '').trim();
  if (!cleanQuery) {
    throw new Error('Keyword or URL is required');
  }

  const isUrl = /^https?:\/\//i.test(cleanQuery);
  const activeSources = isUrl
    ? ['custom-url']
    : sources.filter((s) => Boolean(SCRAPER_MAP[s]));

  const settled = await Promise.allSettled(
    isUrl
      ? [scrapeGenericUrl(cleanQuery, cleanQuery)]
      : activeSources.map((src) => SCRAPER_MAP[src](cleanQuery))
  );

  const collected = [];
  const errors = [];

  settled.forEach((res, idx) => {
    const srcName = activeSources[idx];
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      collected.push(...res.value);
    } else if (res.status === 'rejected') {
      errors.push(`${srcName}: ${res.reason?.message || 'Unknown error'}`);
    }
  });

  const profile = userId
    ? await Profile.findOne({ userId }).lean()
    : await Profile.findOne().lean();

  // Deduplicate within this batch by URL and enrich with workMode / experience
  const uniqueByUrl = new Map();
  for (const job of collected) {
    if (job.url && !uniqueByUrl.has(job.url)) {
      const attrs = parseJobAttributes(job);
      const enriched = { ...job, ...attrs };
      const match = scoreJobAgainstProfile(enriched, profile);
      uniqueByUrl.set(job.url, { ...enriched, ...match });
    }
  }
  let deduped = Array.from(uniqueByUrl.values());

  // Apply optional workMode and maxYears filters if requested
  if (workMode && workMode !== 'all') {
    deduped = deduped.filter((j) => j.workMode === workMode);
  }
  if (maxYears !== null && maxYears !== undefined && !Number.isNaN(Number(maxYears))) {
    const cap = Number(maxYears);
    deduped = deduped.filter((j) => j.minYears === null || j.minYears <= cap);
  }

  let newJobs = [];
  if (deduped.length > 0) {
    const existing = await Job.find(
      { url: { $in: deduped.map((j) => j.url) } }
    ).lean();
    const existingMap = new Map(existing.map((e) => [e.url, e]));

    const toInsert = deduped.filter((j) => !existingMap.has(j.url));
    if (toInsert.length > 0) {
      newJobs = await Job.insertMany(toInsert, { ordered: false }).catch((err) => {
        return err.insertedDocs || [];
      });
    }

    // If userId is provided, ensure UserJobState exists for all matched jobs without duplicating Job
    if (userId) {
      const allDocs = [...existing, ...newJobs];
      const stateOps = allDocs.map((doc) => {
        const match = scoreJobAgainstProfile(doc, profile);
        return {
          updateOne: {
            filter: { userId, jobId: doc._id },
            update: {
              $set: match,
              $setOnInsert: { status: 'new', hidden: false },
            },
            upsert: true,
          },
        };
      });
      if (stateOps.length > 0) {
        await UserJobState.bulkWrite(stateOps);
      }
    }
  }

  const status =
    errors.length === 0
      ? 'success'
      : errors.length < activeSources.length
      ? 'partial'
      : 'failed';

  await ScrapeRun.create({
    userId: userId || null,
    keyword: cleanQuery,
    sources: activeSources,
    totalFound: deduped.length,
    newAdded: newJobs.length,
    status,
    triggeredBy,
    error: errors.join('; '),
  });

  return {
    keyword: cleanQuery,
    sources: activeSources,
    totalFound: deduped.length,
    newAdded: newJobs.length,
    newJobs,
    allMatches: deduped,
    errors,
  };
}

module.exports = { runJobScrape, AVAILABLE_SOURCES: Object.keys(SCRAPER_MAP) };
