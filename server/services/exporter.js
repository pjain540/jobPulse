/**
 * Escapes a single CSV field.
 */
function csvEscape(value) {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

/**
 * Converts an array of job objects into a CSV string.
 */
function jobsToCsv(jobs) {
  const headers = [
    'Title',
    'Company',
    'Location',
    'WorkMode',
    'Experience',
    'Salary',
    'Source',
    'Status',
    'Tags',
    'URL',
    'ScrapedAt',
  ];
  const rows = jobs.map((job) =>
    [
      job.title,
      job.company,
      job.location,
      job.workMode || 'unspecified',
      job.experience || '',
      job.salary || '',
      job.source,
      job.status || 'new',
      Array.isArray(job.tags) ? job.tags.join('; ') : '',
      job.url,
      job.scrapedAt ? new Date(job.scrapedAt).toISOString() : '',
    ]
      .map(csvEscape)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

module.exports = { jobsToCsv };
