const nodemailer = require('nodemailer');
const { jobsToCsv } = require('./exporter');

function isGmailConfigured() {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

function createTransporter() {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Sends a formatted HTML job digest + CSV attachment via Gmail SMTP.
 */
async function sendJobDigestEmail({ to, keyword, jobs }) {
  if (!isGmailConfigured()) {
    throw new Error('Gmail is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in server/.env');
  }

  const recipient = to || process.env.DEFAULT_NOTIFY_EMAIL || process.env.GMAIL_USER;
  if (!recipient) {
    throw new Error('No recipient email provided');
  }

  const list = jobs.slice(0, 30);
  const rowsHtml = list
    .map(
      (job) => `
      <tr>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;">
          <a href="${escapeHtml(job.url)}" style="color:#2563eb;font-weight:600;text-decoration:none;">
            ${escapeHtml(job.title)}
          </a>
        </td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(job.company)}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(job.location)}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(job.salary || '—')}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(job.source)}</td>
      </tr>`
    )
    .join('');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:760px;margin:0 auto;color:#0f172a;">
      <h2 style="margin-bottom:4px;">Job Digest: ${escapeHtml(keyword || 'Latest Jobs')}</h2>
      <p style="color:#475569;margin-top:0;">Found ${jobs.length} matching job(s). Top ${list.length} shown below (full CSV attached).</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <thead>
          <tr style="background:#f1f5f9;text-align:left;">
            <th style="padding:10px;">Role</th>
            <th style="padding:10px;">Company</th>
            <th style="padding:10px;">Location</th>
            <th style="padding:10px;">Salary</th>
            <th style="padding:10px;">Source</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;

  const csvContent = jobsToCsv(jobs);
  const transporter = createTransporter();

  const info = await transporter.sendMail({
    from: `"Job Bot Assistant" <${process.env.GMAIL_USER}>`,
    to: recipient,
    subject: `[Job Bot] ${jobs.length} job(s) for "${keyword || 'Latest'}"`,
    html,
    attachments: [
      {
        filename: `jobs-${(keyword || 'digest').replace(/[^a-z0-9-_]/gi, '_')}.csv`,
        content: csvContent,
      },
    ],
  });

  return { messageId: info.messageId, recipient, count: jobs.length };
}

module.exports = { sendJobDigestEmail, isGmailConfigured };
