import React, { useEffect, useState, useCallback } from 'react';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getEmailError(val, required = false) {
  const trimmed = String(val || '').trim();
  if (!trimmed) return required ? 'Email is required' : '';
  return EMAIL_REGEX.test(trimmed) ? '' : 'Enter a valid email (e.g. name@example.com)';
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('jobpulse_token') || '');
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('jobpulse_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authEmailError, setAuthEmailError] = useState('');
  const [digestEmailError, setDigestEmailError] = useState('');
  const [profileEmailError, setProfileEmailError] = useState('');
  const [accountEmailError, setAccountEmailError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('jobpulse_theme') || 'dark');

  const [health, setHealth] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [stats, setStats] = useState({ total: 0, new: 0, saved: 0, applied: 0 });
  const [watchlists, setWatchlists] = useState([]);
  const [runs, setRuns] = useState([]);

  const [tab, setTab] = useState('jobs');
  const [scrapeKeyword, setScrapeKeyword] = useState('');
  const [emailTo, setEmailTo] = useState('');
  const [scraping, setScraping] = useState(false);
  const [notice, setNotice] = useState(null);

  // Filters & pagination
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [workModeFilter, setWorkModeFilter] = useState('all');
  const [maxYearsFilter, setMaxYearsFilter] = useState('all');
  const [sortBy, setSortBy] = useState('latest');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalFiltered: 0 });
  const [refreshing, setRefreshing] = useState(false);

  // Watchlist form
  const [watchKeyword, setWatchKeyword] = useState('');
  const [watchHours, setWatchHours] = useState(12);

  // Resume / AI Profile state
  const [profileForm, setProfileForm] = useState({
    name: '',
    email: '',
    yearsExperience: 2,
    skills: '',
    resumeSummary: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [topMatches, setTopMatches] = useState([]);
  const [topDraftTab, setTopDraftTab] = useState({}); // { [jobId]: 'cover_letter' | 'cold_email' }
  const [copiedId, setCopiedId] = useState(null);

  // Cover letter modal state
  const [draftModal, setDraftModal] = useState(null); // { job, type, text, loading, copied }

  // Account Profile modal state
  const [accountModal, setAccountModal] = useState(false);
  const [accountForm, setAccountForm] = useState({ name: '', email: '', password: '' });
  const [savingAccount, setSavingAccount] = useState(false);

  const handleLogout = useCallback(() => {
    localStorage.removeItem('jobpulse_token');
    localStorage.removeItem('jobpulse_user');
    setToken('');
    setUser(null);
    setJobs([]);
    setWatchlists([]);
    setRuns([]);
    setTopMatches([]);
    setProfileForm({
      name: '',
      email: '',
      yearsExperience: 2,
      skills: '',
      resumeSummary: '',
    });
  }, []);

  const authFetch = useCallback(
    async (url, options = {}) => {
      const headers = {
        ...(options.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      const res = await fetch(url, { ...options, headers });
      if (res.status === 401) {
        handleLogout();
      }
      return res;
    },
    [token, handleLogout]
  );

  const loadHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      setHealth(await res.json());
    } catch {
      setHealth(null);
    }
  }, []);

  const loadJobs = useCallback(async () => {
    if (!token) return;
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (sourceFilter !== 'all') params.set('source', sourceFilter);
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (workModeFilter !== 'all') params.set('workMode', workModeFilter);
    if (maxYearsFilter !== 'all') params.set('maxYears', maxYearsFilter);
    if (sortBy !== 'latest') params.set('sort', sortBy);
    params.set('page', String(page));
    params.set('limit', String(limit));

    const res = await authFetch(`/api/jobs?${params.toString()}`);
    const data = await res.json();
    if (res.ok) {
      const list = data.jobs || [];
      setJobs(list);
      setStats(data.stats || { total: 0, new: 0, saved: 0, applied: 0 });
      if (data.pagination) {
        setPagination(data.pagination);
      } else {
        const totalFallback = data.stats?.total ?? list.length;
        setPagination({
          page,
          limit,
          totalFiltered: totalFallback,
          totalPages: Math.max(1, Math.ceil(totalFallback / limit)),
        });
      }
    }
  }, [token, authFetch, search, sourceFilter, statusFilter, workModeFilter, maxYearsFilter, sortBy, page, limit]);

  const loadWatchlists = useCallback(async () => {
    if (!token) return;
    const res = await authFetch('/api/watchlists');
    const data = await res.json();
    if (res.ok) setWatchlists(data.watchlists || []);
  }, [token, authFetch]);

  const loadRuns = useCallback(async () => {
    if (!token) return;
    const res = await authFetch('/api/jobs/runs');
    const data = await res.json();
    if (res.ok) setRuns(data.runs || []);
  }, [token, authFetch]);

  const loadProfile = useCallback(async () => {
    if (!token) return;
    const res = await authFetch('/api/profile');
    const data = await res.json();
    if (res.ok) {
      if (data.profile) {
        setProfileForm({
          name: data.profile.name || user?.name || '',
          email: data.profile.email || user?.email || '',
          yearsExperience: data.profile.yearsExperience ?? 2,
          skills: (data.profile.skills || []).join(', '),
          resumeSummary: data.profile.resumeSummary || '',
        });
      } else {
        setProfileForm((prev) => ({
          ...prev,
          name: prev.name || user?.name || '',
          email: prev.email || user?.email || '',
        }));
      }
      setTopMatches(data.topMatches || []);
    }
  }, [token, authFetch, user]);

  useEffect(() => {
    loadHealth();
    if (token) {
      loadJobs();
      loadWatchlists();
      loadRuns();
      loadProfile();
    }
  }, [token, loadHealth, loadJobs, loadWatchlists, loadRuns, loadProfile]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('jobpulse_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    if (!EMAIL_REGEX.test(authForm.email.trim())) {
      setAuthError('Please enter a valid email address (e.g. name@example.com)');
      return;
    }
    setAuthLoading(true);
    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed');
      localStorage.setItem('jobpulse_token', data.token);
      localStorage.setItem('jobpulse_user', JSON.stringify(data.user));
      setToken(data.token);
      setUser(data.user);
      setAuthForm({ name: '', email: '', password: '' });
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    setNotice(null);
    try {
      await Promise.all([loadHealth(), loadJobs(), loadWatchlists(), loadRuns()]);
    } finally {
      setRefreshing(false);
    }
  }

  async function handleScrape(e) {
    e.preventDefault();
    if (!scrapeKeyword.trim()) return;
    setScraping(true);
    setNotice(null);
    try {
      const res = await authFetch('/api/jobs/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyword: scrapeKeyword.trim(),
          workMode: workModeFilter,
          maxYears: maxYearsFilter !== 'all' ? Number(maxYearsFilter) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Scrape failed');
      setNotice({
        type: 'info',
        text: `Scraped "${data.keyword}": ${data.totalFound} matches found, ${data.newAdded} new saved to MongoDB.`,
      });
      setPage(1);
      await Promise.all([loadJobs(), loadRuns()]);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setScraping(false);
    }
  }

  async function handleEmailDigest() {
    setNotice(null);
    if (emailTo.trim() && !EMAIL_REGEX.test(emailTo.trim())) {
      setNotice({ type: 'error', text: 'Please enter a valid recipient email address' });
      return;
    }
    try {
      const res = await authFetch('/api/jobs/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: emailTo.trim() || undefined,
          status: statusFilter,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Email failed');
      setNotice({
        type: 'info',
        text: `Emailed ${data.count} job(s) to ${data.recipient}!`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  async function handleStatusChange(id, status) {
    await authFetch(`/api/jobs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    loadJobs();
  }

  async function handleDeleteJob(id) {
    await authFetch(`/api/jobs/${id}`, { method: 'DELETE' });
    loadJobs();
  }

  async function handleRestoreJob(id) {
    await authFetch(`/api/jobs/${id}/restore`, { method: 'POST' });
    loadJobs();
  }

  async function handleUpdateAccount(e) {
    e.preventDefault();
    if (!EMAIL_REGEX.test(accountForm.email.trim())) {
      setNotice({ type: 'error', text: 'Please enter a valid email address' });
      return;
    }
    setSavingAccount(true);
    try {
      const payload = { name: accountForm.name, email: accountForm.email };
      if (accountForm.password.trim()) payload.password = accountForm.password;
      const res = await authFetch('/api/auth/me', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update account');
      localStorage.setItem('jobpulse_user', JSON.stringify(data.user));
      setUser(data.user);
      setAccountModal(false);
      setNotice({ type: 'info', text: 'Account profile updated!' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingAccount(false);
    }
  }

  async function handleAddWatchlist(e) {
    e.preventDefault();
    if (!watchKeyword.trim()) return;
    const res = await authFetch('/api/watchlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        keyword: watchKeyword.trim(),
        intervalHours: Number(watchHours) || 12,
        emailNotify: true,
      }),
    });
    if (res.ok) {
      setWatchKeyword('');
      loadWatchlists();
    }
  }

  async function handleDeleteWatchlist(id) {
    await authFetch(`/api/watchlists/${id}`, { method: 'DELETE' });
    loadWatchlists();
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    if (profileForm.email.trim() && !EMAIL_REGEX.test(profileForm.email.trim())) {
      setNotice({ type: 'error', text: 'Please enter a valid email address' });
      return;
    }
    setSavingProfile(true);
    setNotice(null);
    try {
      const res = await authFetch('/api/profile/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profileForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to check matches');
      setTopMatches(data.topMatches || []);
      setNotice({
        type: 'info',
        text: `Checked your skills and found top ${(data.topMatches || []).length} matched job(s)!`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleOpenDraft(job, type = 'cover_letter') {
    setDraftModal({ job, type, text: job.coverLetter || '', loading: true, copied: false });
    try {
      const cleanSkills = String(profileForm.skills || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await authFetch(`/api/jobs/${job._id}/coverletter`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          persist: false,
          profile: { ...profileForm, skills: cleanSkills },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate draft');
      setDraftModal({
        job,
        type,
        text: data.coverLetter,
        usedAI: data.usedAI,
        loading: false,
        copied: false,
      });
    } catch (err) {
      setDraftModal((prev) =>
        prev ? { ...prev, text: `Error: ${err.message}`, loading: false } : null
      );
    }
  }

  if (!token) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-header" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="brand-icon">⚡</div>
              <div>
                <h1>JobPulse AI</h1>
                <p>Sign in to access your personal jobs, saved status &amp; AI drafts</p>
              </div>
            </div>
            <button
              type="button"
              className="secondary"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              title="Toggle Light / Dark theme"
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
          </div>

          <div className="tabs" style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            <button
              type="button"
              className={`tab ${authMode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`tab ${authMode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
              }}
            >
              Create Account
            </button>
          </div>

          {authError && <div className="banner error">{authError}</div>}

          <form onSubmit={handleAuthSubmit}>
            {authMode === 'register' && (
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Poorti"
                  value={authForm.name}
                  onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                />
              </div>
            )}
            <div className="field" style={{ marginBottom: 12 }}>
              <label>Email</label>
              <input
                type="email"
                required
                className={authEmailError ? 'input-invalid' : ''}
                placeholder="you@example.com"
                value={authForm.email}
                onChange={(e) => {
                  const val = e.target.value;
                  setAuthForm({ ...authForm, email: val });
                  setAuthEmailError(getEmailError(val, true));
                }}
              />
              {authEmailError && <span className="field-error">{authEmailError}</span>}
            </div>
            <div className="field" style={{ marginBottom: 18 }}>
              <label>Password</label>
              <input
                type="password"
                required
                minLength={6}
                placeholder="Minimum 6 characters"
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
              />
            </div>
            <button type="submit" disabled={authLoading} style={{ width: '100%' }}>
              {authLoading
                ? 'Please wait...'
                : authMode === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <header className="header">
        <div className="brand">
          <div className="brand-icon">⚡</div>
          <div>
            <h1>JobPulse AI</h1>
            <div className="header-sub">
              <p>Telegram Job Assistant</p>
              <div className="sys-dots" title="System Connections">
                <span className="sys-dot-item">
                  <span
                    className="pill-dot"
                    style={{ background: health?.mongoConnected ? 'var(--success)' : 'var(--warn)' }}
                  />
                  DB
                </span>
                <span className="sys-dot-item">
                  <span
                    className="pill-dot"
                    style={{ background: health?.telegramBotActive ? 'var(--success)' : 'var(--warn)' }}
                  />
                  Bot
                </span>
                <span className="sys-dot-item">
                  <span
                    className="pill-dot"
                    style={{ background: health?.gmailConfigured ? 'var(--success)' : 'var(--warn)' }}
                  />
                  Gmail
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title="Switch Light / Dark theme"
          >
            {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
          </button>
          <button
            type="button"
            className="secondary refresh-btn"
            onClick={() => window.location.reload()}
            title="Reload whole page"
          >
            <span className="refresh-icon">↻</span>
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setAccountForm({ name: user?.name || '', email: user?.email || '', password: '' });
              setAccountModal(true);
            }}
            title="Edit account profile"
          >
            👤 {user?.name || 'Profile'}
          </button>
          <button type="button" className="danger" onClick={handleLogout} title="Sign out">
            Logout
          </button>
        </div>
      </header>

      <section className="stats-grid">
        <div
          className={`stat-card ${tab === 'jobs' && statusFilter === 'all' ? 'active' : ''}`}
          onClick={() => {
            setTab('jobs');
            setStatusFilter('all');
            setPage(1);
          }}
        >
          <div className="stat-top">
            <span className="label">Total Jobs</span>
            <span className="stat-badge">💼</span>
          </div>
          <div className="value">{stats.total}</div>
        </div>
        <div
          className={`stat-card ${tab === 'jobs' && statusFilter === 'new' ? 'active' : ''}`}
          onClick={() => {
            setTab('jobs');
            setStatusFilter('new');
            setPage(1);
          }}
        >
          <div className="stat-top">
            <span className="label">New Matches</span>
            <span className="stat-badge">✨</span>
          </div>
          <div className="value">{stats.new}</div>
        </div>
        <div
          className={`stat-card ${tab === 'jobs' && statusFilter === 'saved' ? 'active' : ''}`}
          onClick={() => {
            setTab('jobs');
            setStatusFilter('saved');
            setPage(1);
          }}
        >
          <div className="stat-top">
            <span className="label">Saved</span>
            <span className="stat-badge">🔖</span>
          </div>
          <div className="value">{stats.saved}</div>
        </div>
        <div
          className={`stat-card ${tab === 'jobs' && statusFilter === 'applied' ? 'active' : ''}`}
          onClick={() => {
            setTab('jobs');
            setStatusFilter('applied');
            setPage(1);
          }}
        >
          <div className="stat-top">
            <span className="label">Applied</span>
            <span className="stat-badge">🚀</span>
          </div>
          <div className="value">{stats.applied}</div>
        </div>
        <div
          className={`stat-card ${tab === 'watchlists' ? 'active' : ''}`}
          onClick={() => setTab('watchlists')}
        >
          <div className="stat-top">
            <span className="label">Watchlists</span>
            <span className="stat-badge">🔔</span>
          </div>
          <div className="value">{watchlists.filter((w) => w.active).length}</div>
        </div>
      </section>

      <section className="panel">
        <form className="scrape-form" onSubmit={handleScrape}>
          <div className="action-group">
            <div className="input-wrap grow">
              <input
                type="text"
                placeholder="Keyword (e.g. react, node) or job URL..."
                value={scrapeKeyword}
                onChange={(e) => setScrapeKeyword(e.target.value)}
              />
              {scrapeKeyword && (
                <button
                  type="button"
                  className="input-clear-btn"
                  onClick={() => setScrapeKeyword('')}
                  title="Clear keyword"
                  aria-label="Clear keyword"
                >
                  ✕
                </button>
              )}
            </div>
            <button type="submit" disabled={scraping}>
              {scraping ? 'Scraping...' : '⚡ Scrape Jobs'}
            </button>
          </div>
          <div className="action-group">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="input-wrap grow">
                <input
                  type="email"
                  className={digestEmailError ? 'input-invalid' : ''}
                  placeholder="Gmail recipient (optional)"
                  value={emailTo}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEmailTo(val);
                    setDigestEmailError(getEmailError(val, false));
                  }}
                />
                {emailTo && (
                  <button
                    type="button"
                    className="input-clear-btn"
                    onClick={() => {
                      setEmailTo('');
                      setDigestEmailError('');
                    }}
                    title="Clear email"
                    aria-label="Clear email"
                  >
                    ✕
                  </button>
                )}
              </div>
              {digestEmailError && <div className="field-error">{digestEmailError}</div>}
            </div>
            <button type="button" className="secondary" onClick={handleEmailDigest}>
              📧 Email Digest
            </button>
          </div>
        </form>
      </section>

      {notice && (
        <div className={`banner ${notice.type === 'error' ? 'error' : ''}`}>
          <span>{notice.text}</span>
          <button
            type="button"
            className="banner-close"
            onClick={() => setNotice(null)}
            title="Dismiss"
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      )}

      <div className="tabs">
        <button className={`tab ${tab === 'jobs' ? 'active' : ''}`} onClick={() => setTab('jobs')}>
          Job Listings ({pagination.totalFiltered ?? jobs.length})
        </button>
        <button
          className={`tab ${tab === 'watchlists' ? 'active' : ''}`}
          onClick={() => setTab('watchlists')}
        >
          Watchlists ({watchlists.length})
        </button>
        <button className={`tab ${tab === 'runs' ? 'active' : ''}`} onClick={() => setTab('runs')}>
          Scrape History ({runs.length})
        </button>
        <button
          className={`tab ${tab === 'profile' ? 'active' : ''}`}
          onClick={() => setTab('profile')}
        >
          ✨ Resume &amp; AI Match
        </button>
      </div>

      {tab === 'jobs' && (
        <>
          <div className="filters">
            <div className="filters-top">
              <div className="input-wrap grow">
                <input
                  type="text"
                  placeholder="Search by title, company, location, or tag..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
                {search && (
                  <button
                    type="button"
                    className="input-clear-btn"
                    onClick={() => {
                      setSearch('');
                      setPage(1);
                    }}
                    title="Clear search"
                    aria-label="Clear search"
                  >
                    ✕
                  </button>
                )}
              </div>
              <a
                href={`/api/jobs/export?source=${sourceFilter}&status=${statusFilter}&workMode=${workModeFilter}&maxYears=${maxYearsFilter}&search=${encodeURIComponent(
                  search
                )}&token=${encodeURIComponent(token)}`}
              >
                <button type="button" className="secondary">
                  ⬇ Export CSV
                </button>
              </a>
            </div>
            <div className="filters-selects">
              <select
                value={sourceFilter}
                onChange={(e) => {
                  setSourceFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Sources</option>
                <option value="remoteok">RemoteOK</option>
                <option value="remotive">Remotive</option>
                <option value="arbeitnow">Arbeitnow</option>
                <option value="custom-url">Custom URL</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Statuses</option>
                <option value="new">New</option>
                <option value="saved">Saved</option>
                <option value="applied">Applied</option>
                <option value="ignored">Ignored</option>
                <option value="hidden">Hidden ({stats.hidden ?? 0})</option>
              </select>
              <select
                value={workModeFilter}
                onChange={(e) => {
                  setWorkModeFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All Work Modes</option>
                <option value="remote">Remote</option>
                <option value="hybrid">Hybrid</option>
                <option value="onsite">On-site</option>
              </select>
              <select
                value={maxYearsFilter}
                onChange={(e) => {
                  setMaxYearsFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">Any Experience</option>
                <option value="1">0–1 yrs (Entry)</option>
                <option value="2">Up to 2 yrs</option>
                <option value="3">Up to 3 yrs</option>
                <option value="5">Up to 5 yrs</option>
              </select>
            </div>
          </div>

          <div className="job-list">
            {jobs.length === 0 ? (
              <div className="panel empty-state">
                <strong>No matching jobs found</strong>
                Try clearing your filters or enter a keyword above to scrape fresh listings.
              </div>
            ) : (
              jobs.map((job) => (
                <div className="job-card" key={job._id}>
                  <div className="job-left">
                    <div className="company-avatar">
                      {(job.company || '?').trim().charAt(0).toUpperCase()}
                    </div>
                    <div className="job-main">
                      <div className="job-title-row">
                        <a className="job-title" href={job.url} target="_blank" rel="noreferrer">
                          {job.title} ↗
                        </a>
                      </div>
                      <div className="job-meta">
                        <strong>{job.company}</strong>
                        <span className="meta-sep">•</span>
                        <span>{job.location}</span>
                        {job.workMode && job.workMode !== 'unspecified' && (
                          <span className={`badge mode-${job.workMode}`}>{job.workMode}</span>
                        )}
                        {job.experience && <span className="badge exp">{job.experience}</span>}
                        {job.salary && (
                          <>
                            <span className="meta-sep">•</span>
                            <span>{job.salary}</span>
                          </>
                        )}
                        <span className="badge source">{job.source}</span>
                      </div>
                      {job.tags?.length > 0 && (
                        <div className="tags">
                          {job.tags.map((t, idx) => (
                            <span className="tag" key={`t-${idx}`}>
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="job-actions">
                    <select
                      value={job.status}
                      onChange={(e) => handleStatusChange(job._id, e.target.value)}
                    >
                      <option value="new">New</option>
                      <option value="saved">Saved</option>
                      <option value="applied">Applied</option>
                      <option value="ignored">Ignored</option>
                    </select>
                    {job.hidden || statusFilter === 'hidden' ? (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => handleRestoreJob(job._id)}
                        title="Restore job to listings"
                      >
                        ↩ Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="danger"
                        onClick={() => handleDeleteJob(job._id)}
                        title="Hide job"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pagination">
            <span className="pagination-info">
              Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> (
              {pagination.totalFiltered} matching jobs)
            </span>
            <div className="pagination-controls">
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
              >
                <option value={10}>10 / page</option>
                <option value={20}>20 / page</option>
                <option value={50}>50 / page</option>
              </select>
              <button
                type="button"
                className="secondary"
                disabled={page <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                ← Prev
              </button>
              <button
                type="button"
                className="secondary"
                disabled={page >= pagination.totalPages}
                onClick={() => {
                  setPage((p) => Math.min(pagination.totalPages, p + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                Next →
              </button>
            </div>
          </div>
        </>
      )}

      {tab === 'watchlists' && (
        <div className="panel">
          <form className="scrape-form" onSubmit={handleAddWatchlist} style={{ marginBottom: 16 }}>
            <input
              className="grow"
              type="text"
              placeholder="Keyword to watch (e.g. mern, fullstack)"
              value={watchKeyword}
              onChange={(e) => setWatchKeyword(e.target.value)}
            />
            <input
              type="number"
              min="1"
              style={{ width: 110 }}
              value={watchHours}
              onChange={(e) => setWatchHours(e.target.value)}
            />
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>hours</span>
            <button type="submit">+ Add Watchlist</button>
          </form>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Keyword</th>
                  <th>Interval</th>
                  <th>Email Notify</th>
                  <th>Last Run</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {watchlists.map((w) => (
                  <tr key={w._id}>
                    <td>
                      <strong>{w.keyword}</strong>
                    </td>
                    <td>Every {w.intervalHours}h</td>
                    <td>{w.emailNotify ? 'Yes' : 'No'}</td>
                    <td>{w.lastRunAt ? new Date(w.lastRunAt).toLocaleString() : 'Never'}</td>
                    <td>
                      <button
                        type="button"
                        className="danger"
                        onClick={() => handleDeleteWatchlist(w._id)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
                {watchlists.length === 0 && (
                  <tr>
                    <td colSpan="5" className="empty-state">
                      No watchlists yet. Add one above or via Telegram `/watch react 12`.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'runs' && (
        <div className="panel">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Keyword</th>
                  <th>Triggered By</th>
                  <th>Sources</th>
                  <th>Found</th>
                  <th>New Saved</th>
                  <th>Status</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r._id}>
                    <td>
                      <strong>{r.keyword}</strong>
                    </td>
                    <td>{r.triggeredBy}</td>
                    <td>{(r.sources || []).join(', ')}</td>
                    <td>{r.totalFound}</td>
                    <td>{r.newAdded}</td>
                    <td>
                      <span
                        className={`badge ${
                          r.status === 'success'
                            ? 'mode-remote'
                            : r.status === 'partial'
                            ? 'mode-hybrid'
                            : 'source'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td>{new Date(r.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
                {runs.length === 0 && (
                  <tr>
                    <td colSpan="7" className="empty-state">
                      No scrape runs recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <div className="panel">
          <h3 style={{ marginTop: 0, marginBottom: 6 }}>Resume &amp; AI Match Profile</h3>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem', marginTop: 0, marginBottom: 18 }}>
            Save your skills and resume summary once. Every job is automatically scored (0–100%), missing
            skills are highlighted, and tailored cover letters / cold emails use this profile.
          </p>
          <form onSubmit={handleSaveProfile}>
            <div className="profile-grid">
              <div className="field">
                <label>Your Name</label>
                <input
                  type="text"
                  placeholder="e.g. Poorti"
                  value={profileForm.name}
                  onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Email (for signature)</label>
                <input
                  type="email"
                  className={profileEmailError ? 'input-invalid' : ''}
                  placeholder="you@example.com"
                  value={profileForm.email}
                  onChange={(e) => {
                    const val = e.target.value;
                    setProfileForm({ ...profileForm, email: val });
                    setProfileEmailError(getEmailError(val, false));
                  }}
                />
                {profileEmailError && <span className="field-error">{profileEmailError}</span>}
              </div>
              <div className="field">
                <label>Years of Experience</label>
                <input
                  type="number"
                  min="0"
                  max="40"
                  value={profileForm.yearsExperience}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, yearsExperience: Number(e.target.value) })
                  }
                />
              </div>
            </div>
            <div className="field" style={{ marginBottom: 14 }}>
              <label>Skills (comma-separated)</label>
              <input
                type="text"
                placeholder="e.g. React, Node.js, Express, MongoDB, JavaScript, TypeScript, Tailwind"
                value={profileForm.skills}
                onChange={(e) => setProfileForm({ ...profileForm, skills: e.target.value })}
              />
            </div>
            <div className="field" style={{ marginBottom: 16 }}>
              <label>Resume Summary / Highlights</label>
              <textarea
                placeholder="Briefly describe your experience, key projects, and what roles you are targeting..."
                value={profileForm.resumeSummary}
                onChange={(e) => setProfileForm({ ...profileForm, resumeSummary: e.target.value })}
              />
            </div>
            <button type="submit" disabled={savingProfile}>
              {savingProfile ? 'Checking Matches...' : '✨ Check Top 5 Matches'}
            </button>
          </form>

          {topMatches.length > 0 && (
            <div style={{ marginTop: 28 }}>
              <h3 style={{ marginBottom: 6 }}>Top {topMatches.length} Highly Matched Jobs</h3>
              <p style={{ color: 'var(--muted)', fontSize: '0.86rem', marginTop: 0, marginBottom: 16 }}>
                Ranked by skill &amp; experience match, with a tailored Cover Letter and Cold Email ready for each.
              </p>
              <div className="job-list">
                {topMatches.map((job, index) => (
                  <div className="job-card" key={job._id}>
                    <div className="job-left">
                      <div className="company-avatar">#{index + 1}</div>
                      <div className="job-main">
                        <div className="job-title-row">
                          <a className="job-title" href={job.url} target="_blank" rel="noreferrer">
                            {job.title} ↗
                          </a>
                          <span
                            className={`badge ${
                              job.matchScore >= 70
                                ? 'match-high'
                                : job.matchScore >= 40
                                ? 'match-mid'
                                : 'match-low'
                            }`}
                          >
                            🎯 {job.matchScore}% Match
                          </span>
                        </div>
                        <div className="job-meta">
                          <strong>{job.company}</strong>
                          <span className="meta-sep">•</span>
                          <span>{job.location}</span>
                          {job.workMode && job.workMode !== 'unspecified' && (
                            <span className={`badge mode-${job.workMode}`}>{job.workMode}</span>
                          )}
                          {job.experience && <span className="badge exp">{job.experience}</span>}
                          <span className="badge source">{job.source}</span>
                        </div>
                        {job.missingSkills?.length > 0 && (
                          <div className="tags">
                            {job.missingSkills.map((m, idx) => (
                              <span className="tag missing" key={idx}>
                                Missing: {m}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="job-actions">
                      <button
                        type="button"
                        className="secondary"
                        onClick={() =>
                          setDraftModal({
                            job,
                            type: 'cover_letter',
                            text: job.coverLetter || '',
                            loading: !job.coverLetter,
                            copied: false,
                          })
                        }
                      >
                        ✉️ Cover Letter
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() =>
                          setDraftModal({
                            job,
                            type: 'cold_email',
                            text: job.coldEmail || '',
                            loading: !job.coldEmail,
                            copied: false,
                          })
                        }
                      >
                        📧 Cold Email
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {draftModal && (
        <div className="modal-backdrop" onClick={() => setDraftModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>
                  {draftModal.type === 'cold_email' ? 'Cold Email Draft' : 'Cover Letter Draft'}
                </h3>
                <p>
                  {draftModal.job.title} at {draftModal.job.company}
                  {draftModal.usedAI ? ' • Generated with Gemini AI' : ''}
                </p>
              </div>
              <button type="button" className="danger" onClick={() => setDraftModal(null)}>
                ✕
              </button>
            </div>

            <div className="tabs" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={`tab ${draftModal.type === 'cover_letter' ? 'active' : ''}`}
                onClick={() => handleOpenDraft(draftModal.job, 'cover_letter')}
              >
                Cover Letter
              </button>
              <button
                type="button"
                className={`tab ${draftModal.type === 'cold_email' ? 'active' : ''}`}
                onClick={() => handleOpenDraft(draftModal.job, 'cold_email')}
              >
                Cold Email
              </button>
            </div>

            <textarea
              style={{ width: '100%', minHeight: 260 }}
              value={draftModal.loading ? 'Generating tailored draft...' : draftModal.text}
              onChange={(e) => setDraftModal({ ...draftModal, text: e.target.value })}
              readOnly={draftModal.loading}
            />

            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                disabled={draftModal.loading}
                onClick={() => handleOpenDraft(draftModal.job, draftModal.type)}
              >
                ↻ Regenerate
              </button>
              <button
                type="button"
                disabled={draftModal.loading}
                onClick={() => {
                  navigator.clipboard.writeText(draftModal.text);
                  setDraftModal((prev) => (prev ? { ...prev, copied: true } : null));
                }}
              >
                {draftModal.copied ? '✓ Copied!' : '📋 Copy Draft'}
              </button>
            </div>
          </div>
        </div>
      )}

      {accountModal && (
        <div className="modal-backdrop" onClick={() => setAccountModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <div>
                <h3>Account Profile</h3>
                <p>Update your name, email, or password</p>
              </div>
              <button type="button" className="danger" onClick={() => setAccountModal(false)}>
                ✕
              </button>
            </div>

            <form onSubmit={handleUpdateAccount}>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Full Name</label>
                <input
                  type="text"
                  required
                  value={accountForm.name}
                  onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
                />
              </div>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>Email</label>
                <input
                  type="email"
                  required
                  className={accountEmailError ? 'input-invalid' : ''}
                  value={accountForm.email}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAccountForm({ ...accountForm, email: val });
                    setAccountEmailError(getEmailError(val, true));
                  }}
                />
                {accountEmailError && <span className="field-error">{accountEmailError}</span>}
              </div>
              <div className="field" style={{ marginBottom: 18 }}>
                <label>New Password (optional)</label>
                <input
                  type="password"
                  minLength={6}
                  placeholder="Leave blank to keep current password"
                  value={accountForm.password}
                  onChange={(e) => setAccountForm({ ...accountForm, password: e.target.value })}
                />
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setAccountModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingAccount}>
                  {savingAccount ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
