const axios = require('axios');
const Job = require('../models/Job');
const UserJobState = require('../models/UserJobState');

const COMMON_TECH_SKILLS = [
  'javascript', 'typescript', 'react', 'node', 'node.js', 'express', 'mongodb',
  'postgres', 'postgresql', 'mysql', 'python', 'django', 'flask', 'java', 'spring',
  'go', 'rust', 'aws', 'docker', 'kubernetes', 'graphql', 'rest', 'next.js',
  'tailwind', 'css', 'html', 'git', 'ci/cd', 'redis', 'linux', 'sql', 'vue', 'angular',
];

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Scores a single job (0-100) against a user's saved Profile and identifies
 * matched and missing skills.
 */
function scoreJobAgainstProfile(job, profile) {
  if (!profile || (!profile.skills?.length && !profile.resumeSummary)) {
    return { matchScore: null, matchedSkills: [], missingSkills: [] };
  }

  const userSkills = (profile.skills || [])
    .map((s) => s.trim())
    .filter(Boolean);

  const jobText = [
    job.title,
    job.description,
    job.keyword,
    ...(Array.isArray(job.tags) ? job.tags : []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  // Also include skills implied by resumeSummary if userSkills is sparse
  const effectiveSkills = [...userSkills];
  if (effectiveSkills.length === 0 && profile.resumeSummary) {
    const summaryLower = profile.resumeSummary.toLowerCase();
    for (const tech of COMMON_TECH_SKILLS) {
      if (new RegExp(`\\b${escapeRegex(tech)}\\b`, 'i').test(summaryLower)) {
        effectiveSkills.push(tech);
      }
    }
  }

  const matchedSkills = [];
  for (const skill of effectiveSkills) {
    const rx = new RegExp(`\\b${escapeRegex(skill.toLowerCase())}\\b`, 'i');
    if (rx.test(jobText)) {
      matchedSkills.push(skill);
    }
  }

  // Identify required/mentioned skills in the job that the user doesn't have
  const userSkillLower = new Set(effectiveSkills.map((s) => s.toLowerCase()));
  const jobRequiredCandidates = new Set();

  for (const tag of job.tags || []) {
    const cleanTag = String(tag || '').trim();
    if (cleanTag && cleanTag.length <= 24 && !/remote|full[- ]?time|contract/i.test(cleanTag)) {
      jobRequiredCandidates.add(cleanTag);
    }
  }
  for (const tech of COMMON_TECH_SKILLS) {
    if (new RegExp(`\\b${escapeRegex(tech)}\\b`, 'i').test(jobText)) {
      jobRequiredCandidates.add(tech);
    }
  }

  const missingSkills = [];
  for (const reqSkill of jobRequiredCandidates) {
    if (!userSkillLower.has(reqSkill.toLowerCase())) {
      missingSkills.push(reqSkill);
    }
  }

  // Compute 0-100 score
  const totalJobSignals = Math.max(matchedSkills.length + missingSkills.length, 1);
  const skillCoverage = matchedSkills.length / totalJobSignals;

  // Experience alignment bonus/penalty
  let expFactor = 0.15;
  if (job.minYears !== null && job.minYears !== undefined && profile.yearsExperience !== undefined) {
    if (profile.yearsExperience >= job.minYears) {
      expFactor = 0.2;
    } else if (job.minYears - profile.yearsExperience <= 1) {
      expFactor = 0.1;
    } else {
      expFactor = 0.0;
    }
  }

  const rawScore = Math.round(skillCoverage * 80 + expFactor * 100);
  const matchScore = Math.max(5, Math.min(100, matchedSkills.length === 0 ? Math.min(rawScore, 25) : rawScore));

  return {
    matchScore,
    matchedSkills: matchedSkills.slice(0, 8),
    missingSkills: missingSkills.slice(0, 6),
  };
}

/**
 * Re-scores all existing jobs in MongoDB against the user's updated Profile
 * and stores scores per-user in UserJobState.
 */
async function scoreAndUpdateAllJobs(profile, userId = null) {
  const jobs = await Job.find({}).lean();
  if (jobs.length === 0) return 0;

  if (userId) {
    const ops = jobs.map((job) => {
      const scored = scoreJobAgainstProfile(job, profile);
      return {
        updateOne: {
          filter: { userId, jobId: job._id },
          update: {
            $set: scored,
            $setOnInsert: { status: 'new', hidden: false },
          },
          upsert: true,
        },
      };
    });
    await UserJobState.bulkWrite(ops);
    return ops.length;
  }

  const ops = jobs.map((job) => {
    const scored = scoreJobAgainstProfile(job, profile);
    return {
      updateOne: {
        filter: { _id: job._id },
        update: { $set: scored },
      },
    };
  });

  await Job.bulkWrite(ops);
  return ops.length;
}

/**
 * Generates a tailored cover letter or cold email for a job.
 * Uses Gemini API if GEMINI_API_KEY is configured, otherwise uses a smart template.
 * Set persist=false to return the draft in memory without saving to MongoDB.
 */
async function generateCoverLetter(job, profile, type = 'cover_letter', userId = null, persist = true) {
  const candidateName = profile?.name || 'Candidate';
  const candidateSkills = (profile?.skills || []).join(', ') || 'full-stack development';
  const summary = profile?.resumeSummary || `${profile?.yearsExperience ?? 2}+ years of software engineering experience`;
  const matched = job.matchedSkills?.length ? job.matchedSkills.join(', ') : candidateSkills;
  const isColdEmail = type === 'cold_email';

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    const prompt = isColdEmail
      ? `Write a concise, high-converting cold outreach email (under 150 words, include a crisp Subject line) from ${candidateName} to the hiring team at ${job.company} for the "${job.title}" role (${job.location}).
Candidate skills: ${candidateSkills}
Candidate summary: ${summary}
Matched skills for this role: ${matched}
Job description snippet: ${job.description || 'N/A'}
Keep it natural, specific, and ready to send.`
      : `Write a tailored, professional cover letter (around 200-250 words) from ${candidateName} for the "${job.title}" position at ${job.company} (${job.location}).
Candidate skills: ${candidateSkills}
Candidate summary: ${summary}
Matched skills for this role: ${matched}
Job description snippet: ${job.description || 'N/A'}
Keep it specific, confident, and free of generic fluff.`;

    try {
      const { data } = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
        {
          contents: [{ parts: [{ text: prompt }] }],
        },
        { timeout: 15000 }
      );

      const aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (aiText) {
        if (persist) {
          const updateField = isColdEmail ? { coldEmail: aiText } : { coverLetter: aiText };
          if (userId) {
            await UserJobState.findOneAndUpdate(
              { userId, jobId: job._id },
              { $set: updateField, $setOnInsert: { status: 'new', hidden: false } },
              { upsert: true }
            );
          } else {
            await Job.findByIdAndUpdate(job._id, updateField);
          }
        }
        return { coverLetter: aiText, usedAI: true };
      }
    } catch (err) {
      console.warn('[AI Matcher] Gemini API fallback triggered:', err.message);
    }
  }

  // Smart structured fallback when GEMINI_API_KEY is not set
  const draft = isColdEmail
    ? `Subject: ${job.title} at ${job.company} — ${candidateName}

Hi ${job.company} Hiring Team,

I noticed your opening for the ${job.title} (${job.location}) role and wanted to reach out directly.

With ${summary}, I bring hands-on experience in ${matched}—directly aligning with what your team is looking for.

I'd love to share how I can contribute to ${job.company} right away. Are you open to a brief 15-minute chat this week?

Best regards,
${candidateName}${profile?.email ? `\n${profile.email}` : ''}`
    : `Dear ${job.company} Hiring Team,

I am excited to apply for the ${job.title} (${job.location}) position at ${job.company}. With ${summary}, I have built strong expertise in ${matched}, making this role a great match for my background.

In my recent work, I have focused on delivering reliable, maintainable solutions using ${candidateSkills}. I am particularly drawn to ${job.company} because of the opportunity to apply these skills to impactful projects alongside your engineering team.

Thank you for your time and consideration. I would welcome the chance to discuss how my experience can support ${job.company}'s goals.

Sincerely,
${candidateName}${profile?.email ? `\n${profile.email}` : ''}`;

  if (persist) {
    const updateField = isColdEmail ? { coldEmail: draft } : { coverLetter: draft };
    if (userId) {
      await UserJobState.findOneAndUpdate(
        { userId, jobId: job._id },
        { $set: updateField, $setOnInsert: { status: 'new', hidden: false } },
        { upsert: true }
      );
    } else {
      await Job.findByIdAndUpdate(job._id, updateField);
    }
  }
  return { coverLetter: draft, usedAI: false };
}

/**
 * Scores all non-hidden jobs in memory against the provided profile (without saving to DB)
 * and returns the top N matches with tailored cover letter and cold email drafts.
 */
async function findTopMatchesInMemory(profile, limit = 5, userId = null) {
  if (!profile || (!profile.skills?.length && !profile.resumeSummary)) return [];

  const [allJobs, hiddenStates] = await Promise.all([
    Job.find({}).sort({ scrapedAt: -1 }).lean(),
    userId ? UserJobState.find({ userId, hidden: true }, { jobId: 1 }).lean() : Promise.resolve([]),
  ]);

  const hiddenIds = new Set(hiddenStates.map((s) => String(s.jobId)));

  const scored = allJobs
    .filter((j) => !hiddenIds.has(String(j._id)))
    .map((job) => {
      const match = scoreJobAgainstProfile(job, profile);
      return { ...job, ...match };
    })
    .filter((j) => j.matchScore !== null)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, limit);

  const enriched = await Promise.all(
    scored.map(async (job) => {
      const [clRes, ceRes] = await Promise.all([
        generateCoverLetter(job, profile, 'cover_letter', null, false),
        generateCoverLetter(job, profile, 'cold_email', null, false),
      ]);
      return {
        ...job,
        coverLetter: clRes.coverLetter,
        coldEmail: ceRes.coverLetter,
      };
    })
  );

  return enriched;
}

/**
 * Returns the top N highly matched jobs along with tailored cover letter and cold email drafts.
 */
async function getTopMatchedJobsWithDrafts(profile, limit = 5, userId = null) {
  if (!profile) return [];

  if (userId) {
    const states = await UserJobState.find({
      userId,
      hidden: { $ne: true },
      matchScore: { $ne: null },
    })
      .sort({ matchScore: -1, updatedAt: -1 })
      .limit(limit)
      .populate('jobId')
      .lean();

    const validStates = states.filter((s) => s.jobId);
    const enriched = await Promise.all(
      validStates.map(async (st) => {
        const job = {
          ...st.jobId,
          status: st.status,
          matchScore: st.matchScore,
          matchedSkills: st.matchedSkills || [],
          missingSkills: st.missingSkills || [],
          coverLetter: st.coverLetter || '',
          coldEmail: st.coldEmail || '',
        };
        const [clRes, ceRes] = await Promise.all([
          job.coverLetter
            ? Promise.resolve({ coverLetter: job.coverLetter })
            : generateCoverLetter(job, profile, 'cover_letter', userId),
          job.coldEmail
            ? Promise.resolve({ coverLetter: job.coldEmail })
            : generateCoverLetter(job, profile, 'cold_email', userId),
        ]);
        return { ...job, coverLetter: clRes.coverLetter, coldEmail: ceRes.coverLetter };
      })
    );
    return enriched;
  }

  const topJobs = await Job.find({ matchScore: { $ne: null } })
    .sort({ matchScore: -1, scrapedAt: -1 })
    .limit(limit)
    .lean();

  const enriched = await Promise.all(
    topJobs.map(async (job) => {
      const [clRes, ceRes] = await Promise.all([
        job.coverLetter
          ? Promise.resolve({ coverLetter: job.coverLetter })
          : generateCoverLetter(job, profile, 'cover_letter'),
        job.coldEmail
          ? Promise.resolve({ coverLetter: job.coldEmail })
          : generateCoverLetter(job, profile, 'cold_email'),
      ]);

      return {
        ...job,
        coverLetter: clRes.coverLetter,
        coldEmail: ceRes.coverLetter,
      };
    })
  );

  return enriched;
}

module.exports = {
  scoreJobAgainstProfile,
  scoreAndUpdateAllJobs,
  generateCoverLetter,
  getTopMatchedJobsWithDrafts,
  findTopMatchesInMemory,
};
