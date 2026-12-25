# Telegram Job Scraping Bot (MERN Stack)

A personal job-hunting & data collection assistant built with **MongoDB, Express, React, and Node.js**, controlled via **Telegram** and linked to **Gmail** for automated digests.

## Features
- **Telegram Bot Commands:**
  - `/jobs <keyword>` or `/scrape <keyword>` — Scrapes live job listings (RemoteOK, Remotive, Arbeitnow) and custom URLs, deduplicates in MongoDB, and replies with top matches + interactive buttons.
  - `/watch <keyword> [hours]` — Schedules automated scraping and alerts you on Telegram & Gmail only when **new** jobs appear.
  - `/watchlist` / `/unwatch <keyword>` — Manage active job alerts.
  - `/email [address]` — Sends a formatted HTML job digest + CSV attachment via Gmail.
  - `/stats` — View job database & watchlist summary.
  - **Free-text search:** Send any keyword directly (e.g. `react developer`) to scrape immediately.
- **MERN Web Dashboard:**
  - Trigger scrapes, filter/search collected jobs, track application status (`new`, `saved`, `applied`, `ignored`), export CSVs, manage automated watchlists, and view scrape history.

## Quick Start

### 1. Prerequisites
- Node.js 18+
- MongoDB running locally (`mongod`) or MongoDB Atlas URI
- Telegram Bot Token from `@BotFather`
- Gmail App Password (for email digests)

### 2. Setup Backend
```bash
cd server
cp .env.example .env
# Edit .env with your MONGO_URI, TELEGRAM_BOT_TOKEN, GMAIL_USER, GMAIL_APP_PASSWORD
npm install
npm start
```

### 3. Setup Frontend
```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173` for the dashboard and message your bot on Telegram!
