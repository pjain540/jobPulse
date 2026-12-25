const TelegramBot = require('node-telegram-bot-api');
const Job = require('../models/Job');
const Watchlist = require('../models/Watchlist');
const Profile = require('../models/Profile');
const { runJobScrape } = require('../scrapers');
const { parseSearchQuery } = require('../scrapers/parser');
const { sendJobDigestEmail, isGmailConfigured } = require('../services/mailer');
const { jobsToCsv } = require('../services/exporter');
const { generateCoverLetter } = require('../services/aiMatcher');

let bot = null;

function isAuthorized(msg) {
  const allowed = process.env.TELEGRAM_ALLOWED_USER_ID;
  if (!allowed) return true;
  return String(msg.from?.id) === String(allowed).trim();
}

function formatJobsMessage(keyword, result) {
  const jobs = result.newJobs.length > 0 ? result.newJobs : result.allMatches;
  const top = jobs.slice(0, 6);

  if (top.length === 0) {
    return `No jobs found for *"${keyword}"*. Try another keyword like \`react\`, \`node\`, or \`python\`.`;
  }

  const lines = top.map(
    (j, idx) =>
      `${idx + 1}. *${j.title}*\n   🏢 ${j.company} | 📍 ${j.location}${
        j.workMode && j.workMode !== 'unspecified' ? ` (${j.workMode})` : ''
      }${j.experience ? ` | 🧑‍💻 ${j.experience}` : ''}${
        j.matchScore !== null && j.matchScore !== undefined ? ` | 🎯 ${j.matchScore}% match` : ''
      }${j.salary ? ` | 💰 ${j.salary}` : ''}\n   🔗 [Apply](${j.url}) _(${j.source})_${
        j._id ? `\n   🆔 \`${j._id}\`` : ''
      }`
  );

  return (
    `💼 *Job Search: "${keyword}"*\n` +
    `Found *${result.totalFound}* matches (*${result.newAdded}* new saved to MongoDB)\n\n` +
    lines.join('\n\n')
  );
}

function startTelegramBot() {
  if (process.env.ENABLE_TELEGRAM_BOT === 'false') {
    console.log('[Telegram] Bot polling disabled (ENABLE_TELEGRAM_BOT=false).');
    return null;
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log('[Telegram] TELEGRAM_BOT_TOKEN not set — bot polling disabled.');
    return null;
  }

  bot = new TelegramBot(token, { polling: true });
  console.log('[Telegram] Bot polling started');

  bot.on('polling_error', (err) => {
    if (String(err?.message || '').includes('409 Conflict')) {
      console.warn(
        '[Telegram] 409 Conflict: Another instance (e.g. Render or another terminal) is already polling this token. Stopping local polling to avoid conflict.'
      );
      bot.stopPolling().catch(() => {});
      bot = null;
    } else {
      console.error('[Telegram] Polling error:', err.message);
    }
  });

  const stopPolling = () => {
    if (bot) bot.stopPolling().catch(() => {});
  };
  process.once('SIGINT', stopPolling);
  process.once('SIGTERM', stopPolling);

  const helpText =
    `🤖 *MERN Job Scraper Assistant*\n\n` +
    `Commands:\n` +
    `• \`/jobs <keyword>\` or \`/scrape <keyword>\` — Scrape live job listings\n` +
    `• \`/watch <keyword> [hours]\` — Auto-monitor & alert on new jobs\n` +
    `• \`/watchlist\` — View active watches\n` +
    `• \`/unwatch <keyword>\` — Stop watching a keyword\n` +
    `• \`/email [address]\` — Email latest jobs via Gmail\n` +
    `• \`/coverletter [jobId]\` — Generate tailored cover letter\n` +
    `• \`/stats\` — View database & watchlist stats\n` +
    `• Or just send any keyword (e.g. \`react\`) directly!`;

  bot.onText(/\/(start|help)/, (msg) => {
    if (!isAuthorized(msg)) return;
    bot.sendMessage(msg.chat.id, helpText, { parse_mode: 'Markdown' });
  });

  async function handleScrape(chatId, rawQuery) {
    const { keyword, workMode, maxYears } = parseSearchQuery(rawQuery);
    const filterNote = [
      workMode !== 'all' ? workMode : null,
      maxYears !== null ? `≤${maxYears} yrs` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const statusMsg = await bot.sendMessage(
      chatId,
      `🔎 Scraping job boards for *"${keyword}"*${filterNote ? ` (${filterNote})` : ''}...`,
      { parse_mode: 'Markdown' }
    );

    try {
      const result = await runJobScrape({
        keyword,
        workMode,
        maxYears,
        triggeredBy: 'telegram',
      });
      const text = formatJobsMessage(keyword, result);

      await bot.editMessageText(text, {
        chat_id: chatId,
        message_id: statusMsg.message_id,
        parse_mode: 'Markdown',
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [
            [
              { text: '📧 Email Digest', callback_data: `email:${keyword}` },
              { text: '📄 Export CSV', callback_data: `csv:${keyword}` },
            ],
            [{ text: '🔔 Watch (12h)', callback_data: `watch:${keyword}` }],
          ],
        },
      });
    } catch (err) {
      await bot.editMessageText(`❌ Scrape failed: ${err.message}`, {
        chat_id: chatId,
        message_id: statusMsg.message_id,
      });
    }
  }

  bot.onText(/\/(jobs|scrape)\s+(.+)/, async (msg, match) => {
    if (!isAuthorized(msg)) return;
    const keyword = match[2].trim();
    await handleScrape(msg.chat.id, keyword);
  });

  bot.onText(/\/watch\s+(.+)/, async (msg, match) => {
    if (!isAuthorized(msg)) return;
    const parts = match[1].trim().split(/\s+/);
    const maybeHours = Number(parts[parts.length - 1]);
    const hasHours = parts.length > 1 && !Number.isNaN(maybeHours) && maybeHours >= 1;
    const intervalHours = hasHours ? maybeHours : 12;
    const keyword = (hasHours ? parts.slice(0, -1) : parts).join(' ').toLowerCase();

    await Watchlist.findOneAndUpdate(
      { keyword },
      {
        keyword,
        intervalHours,
        telegramChatId: String(msg.chat.id),
        active: true,
      },
      { upsert: true, new: true }
    );

    bot.sendMessage(
      msg.chat.id,
      `🔔 Now watching *"${keyword}"* every *${intervalHours}h*. You'll get alerts when new jobs appear!`,
      { parse_mode: 'Markdown' }
    );
  });

  bot.onText(/\/unwatch\s+(.+)/, async (msg, match) => {
    if (!isAuthorized(msg)) return;
    const keyword = match[1].trim().toLowerCase();
    const deleted = await Watchlist.findOneAndDelete({ keyword });
    bot.sendMessage(
      msg.chat.id,
      deleted ? `🔕 Stopped watching *"${keyword}"*.` : `No active watch found for "${keyword}".`,
      { parse_mode: 'Markdown' }
    );
  });

  bot.onText(/\/watchlist/, async (msg) => {
    if (!isAuthorized(msg)) return;
    const list = await Watchlist.find({ active: true }).sort({ createdAt: -1 });
    if (list.length === 0) {
      return bot.sendMessage(msg.chat.id, 'No active watchlists. Use `/watch react 12` to add one.', {
        parse_mode: 'Markdown',
      });
    }
    const text = list
      .map((w, i) => `${i + 1}. *${w.keyword}* — every ${w.intervalHours}h`)
      .join('\n');
    bot.sendMessage(msg.chat.id, `🔔 *Active Watchlists*\n\n${text}`, { parse_mode: 'Markdown' });
  });

  bot.onText(/\/email(?:\s+(.+))?/, async (msg, match) => {
    if (!isAuthorized(msg)) return;
    if (!isGmailConfigured()) {
      return bot.sendMessage(
        msg.chat.id,
        '⚠️ Gmail is not configured. Set `GMAIL_USER` and `GMAIL_APP_PASSWORD` in `server/.env`.',
        { parse_mode: 'Markdown' }
      );
    }

    const to = match[1]?.trim();
    const latestJobs = await Job.find().sort({ scrapedAt: -1 }).limit(25).lean();
    if (latestJobs.length === 0) {
      return bot.sendMessage(msg.chat.id, 'No jobs in database yet. Run `/jobs <keyword>` first.', {
        parse_mode: 'Markdown',
      });
    }

    try {
      const info = await sendJobDigestEmail({ to, keyword: 'Latest Saved Jobs', jobs: latestJobs });
      bot.sendMessage(
        msg.chat.id,
        `📧 Sent *${info.count}* job(s) to \`${info.recipient}\`!`,
        { parse_mode: 'Markdown' }
      );
    } catch (err) {
      bot.sendMessage(msg.chat.id, `❌ Email failed: ${err.message}`);
    }
  });

  bot.onText(/\/coverletter(?:\s+(.+))?/, async (msg, match) => {
    if (!isAuthorized(msg)) return;
    const jobId = match[1]?.trim();

    try {
      const job = jobId
        ? await Job.findById(jobId)
        : await Job.findOne().sort({ scrapedAt: -1 });

      if (!job) {
        return bot.sendMessage(msg.chat.id, 'Job not found. Run `/jobs <keyword>` first or pass a valid Job ID.', {
          parse_mode: 'Markdown',
        });
      }

      const profile = await Profile.findOne().lean();
      const { coverLetter } = await generateCoverLetter(job, profile, 'cover_letter');

      await bot.sendMessage(
        msg.chat.id,
        `✉️ *Cover Letter for ${job.title} at ${job.company}*\n\n${coverLetter}`,
        { parse_mode: 'Markdown' }
      );
    } catch (err) {
      bot.sendMessage(msg.chat.id, `❌ Could not generate cover letter: ${err.message}`);
    }
  });

  bot.onText(/\/stats/, async (msg) => {
    if (!isAuthorized(msg)) return;
    const [total, saved, applied, watches] = await Promise.all([
      Job.countDocuments(),
      Job.countDocuments({ status: 'saved' }),
      Job.countDocuments({ status: 'applied' }),
      Watchlist.countDocuments({ active: true }),
    ]);

    bot.sendMessage(
      msg.chat.id,
      `📊 *Job Assistant Stats*\n• Total Jobs: *${total}*\n• Saved: *${saved}*\n• Applied: *${applied}*\n• Active Watchlists: *${watches}*\n• Gmail Linked: *${
        isGmailConfigured() ? 'Yes ✅' : 'No ⚠️'
      }*`,
      { parse_mode: 'Markdown' }
    );
  });

  // Inline keyboard actions
  bot.on('callback_query', async (query) => {
    const chatId = query.message.chat.id;
    const [action, ...rest] = (query.data || '').split(':');
    const keyword = rest.join(':');

    await bot.answerCallbackQuery(query.id);

    if (action === 'email') {
      if (!isGmailConfigured()) {
        return bot.sendMessage(chatId, '⚠️ Gmail not configured in `server/.env`.', {
          parse_mode: 'Markdown',
        });
      }
      const jobs = await Job.find({ keyword }).sort({ scrapedAt: -1 }).limit(25).lean();
      try {
        const info = await sendJobDigestEmail({ keyword, jobs });
        bot.sendMessage(chatId, `📧 Emailed ${info.count} "${keyword}" job(s) to ${info.recipient}`);
      } catch (err) {
        bot.sendMessage(chatId, `❌ Email failed: ${err.message}`);
      }
    } else if (action === 'csv') {
      const jobs = await Job.find({ keyword }).sort({ scrapedAt: -1 }).limit(50).lean();
      const csv = jobsToCsv(jobs);
      await bot.sendDocument(
        chatId,
        Buffer.from(csv, 'utf-8'),
        { caption: `📄 ${jobs.length} jobs for "${keyword}"` },
        { filename: `jobs-${keyword.replace(/[^a-z0-9]/gi, '_')}.csv`, contentType: 'text/csv' }
      );
    } else if (action === 'watch') {
      await Watchlist.findOneAndUpdate(
        { keyword: keyword.toLowerCase() },
        { keyword: keyword.toLowerCase(), intervalHours: 12, telegramChatId: String(chatId), active: true },
        { upsert: true }
      );
      bot.sendMessage(chatId, `🔔 Watchlist added for *"${keyword}"* (every 12h).`, {
        parse_mode: 'Markdown',
      });
    }
  });

  // Treat plain text (non-command) as a job keyword search
  bot.on('message', async (msg) => {
    if (!isAuthorized(msg)) return;
    if (!msg.text || msg.text.startsWith('/')) return;
    await handleScrape(msg.chat.id, msg.text.trim());
  });

  return bot;
}

function getBotInstance() {
  return bot;
}

module.exports = { startTelegramBot, getBotInstance };
