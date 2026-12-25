/**
 * Extracts work mode (remote, hybrid, onsite) and experience info from job text.
 */
function parseJobAttributes({ title = '', location = '', description = '', tags = [] }) {
  const combined = `${title} ${location} ${(tags || []).join(' ')} ${description}`.toLowerCase();

  let workMode = 'unspecified';
  if (/\bhybrid\b/.test(combined)) {
    workMode = 'hybrid';
  } else if (/\bon-?site\b|\bin-?office\b|\bin person\b/.test(combined)) {
    workMode = 'onsite';
  } else if (/\bremote\b|\bwork from home\b|\bwfh\b|\banywhere\b/.test(combined)) {
    workMode = 'remote';
  }

  let minYears = null;
  let experience = '';

  const yearMatch = combined.match(/(\d{1,2})\s*\+?\s*(?:to|-|–)?\s*\d{0,2}\s*(?:years?|yrs?)\b/);
  if (yearMatch) {
    const yrs = Number(yearMatch[1]);
    if (!Number.isNaN(yrs) && yrs <= 20) {
      minYears = yrs;
      experience = `${yrs}+ yrs`;
    }
  } else if (/\b(intern|entry[- ]level|junior|jr\.?|fresher|graduate)\b/.test(combined)) {
    minYears = 0;
    experience = 'Entry / 0-1 yrs';
  } else if (/\b(mid[- ]level|intermediate)\b/.test(combined)) {
    minYears = 2;
    experience = 'Mid / 2-4 yrs';
  } else if (/\b(senior|sr\.?|lead|principal|staff)\b/.test(combined)) {
    minYears = 5;
    experience = 'Senior / 5+ yrs';
  }

  return { workMode, minYears, experience };
}

/**
 * Parses optional filters like "remote", "hybrid", "onsite", and "2yrs" / "2 years"
 * from a Telegram query string, returning the clean search keyword and filters.
 */
function parseSearchQuery(rawQuery) {
  let text = (rawQuery || '').trim();
  let workMode = 'all';
  let maxYears = null;

  if (/\bremote\b/i.test(text)) {
    workMode = 'remote';
    text = text.replace(/\bremote\b/gi, '');
  } else if (/\bhybrid\b/i.test(text)) {
    workMode = 'hybrid';
    text = text.replace(/\bhybrid\b/gi, '');
  } else if (/\bon-?site\b/i.test(text)) {
    workMode = 'onsite';
    text = text.replace(/\bon-?site\b/gi, '');
  }

  const expMatch = text.match(/\b(\d{1,2})\s*(?:\+?\s*)?(?:years?|yrs?)\b/i);
  if (expMatch) {
    maxYears = Number(expMatch[1]);
    text = text.replace(expMatch[0], '');
  }

  const cleanKeyword = text.replace(/\s+/g, ' ').trim();
  return {
    keyword: cleanKeyword || rawQuery.trim(),
    workMode,
    maxYears,
  };
}

module.exports = { parseJobAttributes, parseSearchQuery };
