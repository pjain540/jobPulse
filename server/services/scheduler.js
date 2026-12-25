const cron = require('node-cron');
const Watchlist = require('../models/Watchlist');
const { runJobScrape } = require('../scrapers');
const { sendJobDigestEmail, isGmailConfigured } = require('./mailer');

let scheduledTask = null;

/**
 * Checks active watchlists and runs scrapes for those whose interval has elapsed.
 */
async function processWatchlists(botInstance = null) {
  const watches = await Watchlist.find({ active: true });
  const now = Date.now();

  for (const watch of watches) {
    const intervalMs = (watch.intervalHours || 12) * 60 * 60 * 1000;
    const due = !watch.lastRunAt || now - new Date(watch.lastRunAt).getTime() >= intervalMs;
    if (!due) continue;

    try {
      const result = await runJobScrape({
        keyword: watch.keyword,
        workMode: watch.workMode || 'all',
        maxYears: watch.maxYears ?? null,
        triggeredBy: 'scheduler',
        userId: watch.userId || null,
      });

      watch.lastRunAt = new Date();
      await watch.save();

      if (result.newAdded > 0) {
        if (botInstance && watch.telegramChatId) {
          const preview = result.newJobs
            .slice(0, 5)
            .map((j, i) => `${i + 1}. *${j.title}* at ${j.company}\n   ${j.url}`)
            .join('\n\n');
          await botInstance
            .sendMessage(
              watch.telegramChatId,
              `🔔 *Watchlist Alert: "${watch.keyword}"*\nFound *${result.newAdded}* new job(s)!\n\n${preview}`,
              { parse_mode: 'Markdown', disable_web_page_preview: true }
            )
            .catch(() => {});
        }

        if (watch.emailNotify && isGmailConfigured()) {
          await sendJobDigestEmail({
            to: watch.notifyEmail || undefined,
            keyword: `Watch Alert: ${watch.keyword}`,
            jobs: result.newJobs,
          }).catch((err) => console.error('[Scheduler] Email failed:', err.message));
        }
      }
    } catch (err) {
      console.error(`[Scheduler] Watch "${watch.keyword}" failed:`, err.message);
    }
  }
}

function startScheduler(getBotInstance) {
  if (scheduledTask) return scheduledTask;

  // Check every 15 minutes for due watchlists
  scheduledTask = cron.schedule('*/15 * * * *', () => {
    const bot = typeof getBotInstance === 'function' ? getBotInstance() : null;
    processWatchlists(bot).catch((err) => console.error('[Scheduler] Error:', err.message));
  });

  console.log('[Scheduler] Watchlist cron started (checks every 15 min)');
  return scheduledTask;
}

module.exports = { startScheduler, processWatchlists };
