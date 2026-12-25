const axios = require('axios');

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/**
 * Scrapes job listings from RemoteOK's public JSON feed filtered by keyword.
 */
async function scrapeRemoteOK(keyword) {
  const { data } = await axios.get('https://remoteok.com/api', {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    timeout: 12000,
  });

  if (!Array.isArray(data)) return [];

  const q = keyword.toLowerCase();
  const jobs = data
    .filter((item) => item && item.position && item.url)
    .filter((item) => {
      const hay = [
        item.position,
        item.company,
        item.location,
        ...(Array.isArray(item.tags) ? item.tags : []),
        item.description,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    })
    .slice(0, 25)
    .map((item) => ({
      title: item.position,
      company: item.company || 'Unknown',
      location: item.location || 'Remote',
      salary:
        item.salary_min && item.salary_max
          ? `$${item.salary_min} - $${item.salary_max}`
          : '',
      tags: Array.isArray(item.tags) ? item.tags.slice(0, 6) : [],
      source: 'remoteok',
      url: item.url.startsWith('http') ? item.url : `https://remoteok.com${item.url}`,
      description: (item.description || '').replace(/<[^>]+>/g, ' ').slice(0, 500),
      keyword,
    }));

  return jobs;
}

module.exports = scrapeRemoteOK;
