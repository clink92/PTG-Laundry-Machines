const DEFAULT_PAGES = [
  '/',
  '/index.html',
  '/status.html',
  '/dashboard.html',
  '/qr-generator.html',
  '/print-qr-codes.html',
  '/feedback.html',
  '/flyer.html'
];

function normalizeBaseUrl(raw) {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/$/, '');
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

async function checkUrl(url) {
  const start = Date.now();
  try {
    const response = await fetch(url, { redirect: 'follow' });
    const durationMs = Date.now() - start;
    const ok = response.ok;
    return {
      url,
      ok,
      status: response.status,
      statusText: response.statusText,
      durationMs
    };
  } catch (error) {
    const durationMs = Date.now() - start;
    return {
      url,
      ok: false,
      status: 0,
      statusText: error?.message || 'Fetch failed',
      durationMs
    };
  }
}

function renderReport(results, baseUrl) {
  const timestamp = new Date().toISOString();
  const failures = results.filter(r => !r.ok);
  const summary = failures.length === 0
    ? '✅ All pages responded successfully.'
    : `❌ ${failures.length} page${failures.length === 1 ? '' : 's'} failed.`;

  const lines = [
    `# Daily site review`,
    ``,
    `**Base URL:** ${baseUrl}`,
    `**Run:** ${timestamp}`,
    ``,
    summary,
    ``,
    `## Results`,
    ``,
    `| Page | Status | Time |`,
    `| --- | --- | --- |`,
    ...results.map(r => {
      const statusLabel = r.ok ? `✅ ${r.status}` : `❌ ${r.status || 'ERR'}`;
      return `| ${r.url} | ${statusLabel} ${r.statusText || ''} | ${r.durationMs} ms |`;
    })
  ];

  return lines.join('\n');
}

async function main() {
  const baseUrl = normalizeBaseUrl(process.env.SITE_BASE_URL);
  if (!baseUrl) {
    console.error('SITE_BASE_URL is required.');
    process.exit(1);
  }

  const pages = (process.env.SITE_PAGES || '')
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);

  const targets = pages.length ? pages : DEFAULT_PAGES;
  const urls = targets.map(path => `${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`);

  const results = [];
  for (const url of urls) {
    // eslint-disable-next-line no-await-in-loop
    const result = await checkUrl(url);
    results.push(result);
  }

  const report = renderReport(results, baseUrl);
  console.log(report);
}

main().catch(error => {
  console.error('Daily review failed:', error);
  process.exit(1);
});
