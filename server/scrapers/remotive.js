const axios = require('axios');

/**
 * Scrapes job listings from Remotive's public API filtered by keyword.
 */
async function scrapeRemotive(keyword) {
  const { data } = await axios.get('https://remotive.com/api/remote-jobs', {
    params: { search: keyword, limit: 25 },
    timeout: 12000,
  });

  if (!data || !Array.isArray(data.jobs)) return [];

  return data.jobs.slice(0, 25).map((item) => ({
    title: item.title,
    company: item.company_name || 'Unknown',
    location: item.candidate_required_location || 'Remote',
    salary: item.salary || '',
    tags: Array.isArray(item.tags) ? item.tags.slice(0, 6) : [item.category].filter(Boolean),
    source: 'remotive',
    url: item.url,
    description: (item.description || '').replace(/<[^>]+>/g, ' ').slice(0, 500),
    keyword,
  }));
}

module.exports = scrapeRemotive;
