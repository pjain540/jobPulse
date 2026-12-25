const axios = require('axios');
const cheerio = require('cheerio');

/**
 * Fallback HTML scraper using Cheerio for a direct job-board URL.
 */
async function scrapeGenericUrl(targetUrl, keyword = 'custom-url') {
  const { data: html } = await axios.get(targetUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    },
    timeout: 12000,
  });

  const $ = cheerio.load(html);
  const base = new URL(targetUrl);
  const seen = new Set();
  const jobs = [];

  $('a[href]').each((_, el) => {
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    const href = $(el).attr('href');
    if (!href || text.length < 8 || text.length > 140) return;

    const looksLikeJob =
      /job|career|position|role|hiring|apply|engineer|developer|designer|manager|analyst/i.test(
        `${text} ${href}`
      );
    if (!looksLikeJob) return;

    let fullUrl;
    try {
      fullUrl = new URL(href, base).toString();
    } catch {
      return;
    }

    if (seen.has(fullUrl)) return;
    seen.add(fullUrl);

    jobs.push({
      title: text,
      company: base.hostname.replace(/^www\./, ''),
      location: 'See listing',
      salary: '',
      tags: ['custom-url'],
      source: 'custom-url',
      url: fullUrl,
      description: `Scraped from ${targetUrl}`,
      keyword,
    });
  });

  return jobs.slice(0, 25);
}

module.exports = scrapeGenericUrl;
