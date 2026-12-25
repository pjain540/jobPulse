const axios = require('axios');

/**
 * Scrapes job listings from Arbeitnow's public job board API filtered by keyword.
 */
async function scrapeArbeitnow(keyword) {
  const { data } = await axios.get('https://www.arbeitnow.com/api/job-board-api', {
    timeout: 12000,
  });

  if (!data || !Array.isArray(data.data)) return [];

  const q = keyword.toLowerCase();
  return data.data
    .filter((item) => {
      const hay = [
        item.title,
        item.company_name,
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
      title: item.title,
      company: item.company_name || 'Unknown',
      location: item.location || (item.remote ? 'Remote' : 'On-site'),
      salary: '',
      tags: Array.isArray(item.tags) ? item.tags.slice(0, 6) : [],
      source: 'arbeitnow',
      url: item.url,
      description: (item.description || '').replace(/<[^>]+>/g, ' ').slice(0, 500),
      keyword,
    }));
}

module.exports = scrapeArbeitnow;
