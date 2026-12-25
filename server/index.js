require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const jobsRouter = require('./routes/jobs');
const watchlistsRouter = require('./routes/watchlists');
const profileRouter = require('./routes/profile');
const authRouter = require('./routes/auth');
const { startTelegramBot, getBotInstance } = require('./bot/telegramBot');
const { startScheduler } = require('./services/scheduler');
const { isGmailConfigured } = require('./services/mailer');

const app = express();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/telegram_job_bot';

app.use(cors({ origin: process.env.CLIENT_URL || '*' }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mongoConnected: mongoose.connection.readyState === 1,
    telegramBotActive: Boolean(getBotInstance()),
    gmailConfigured: isGmailConfigured(),
  });
});

app.use('/api/auth', authRouter);
app.use('/api/jobs', jobsRouter);
app.use('/api/watchlists', watchlistsRouter);
app.use('/api/profile', profileRouter);

async function bootstrap() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('[MongoDB] Connected:', MONGO_URI);
  } catch (err) {
    console.error('[MongoDB] Connection failed:', err.message);
  }

  startTelegramBot();
  startScheduler(getBotInstance);

  app.listen(PORT, () => {
    console.log(`[Server] Running on http://localhost:${PORT}`);
  });
}

bootstrap();
