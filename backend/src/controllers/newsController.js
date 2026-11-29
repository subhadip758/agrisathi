const cheerio = require('cheerio');

const NEWS_CACHE = new Map(); // key -> { ts, items }
const CACHE_TTL_MS = 45 * 1000; // 45s fresh live window

const FEED_URLS = {
  en: [
    'https://news.google.com/rss/search?q=(agriculture+OR+farming+OR+farmer+OR+crop+OR+MSP+OR+ICAR)+India+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
    'https://news.google.com/rss/search?q=(krishi+OR+monsoon+OR+kharif+OR+rabi+OR+horticulture)+India+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
  ],
  hi: [
    'https://news.google.com/rss/search?q=(%E0%A4%95%E0%A5%83%E0%A4%B7%E0%A4%BF+OR+%E0%A4%95%E0%A4%BF%E0%A4%B8%E0%A4%BE%E0%A4%A8+OR+%E0%A4%AB%E0%A4%B8%E0%A4%B2+OR+MSP+OR+%E0%A4%AE%E0%A5%8C%E0%A4%B8%E0%A4%AE)+when:4d&hl=hi&gl=IN&ceid=IN:hi',
  ],
  bn: [
    'https://news.google.com/rss/search?q=(%E0%A6%95%E0%A7%83%E0%A6%B7%E0%A6%BF+OR+%E0%A6%95%E0%A7%83%E0%A6%B7%E0%A6%95+OR+%E0%A6%AB%E0%A6%B8%E0%A6%B2+OR+%E0%A6%A7%E0%A6%BE%E0%A6%A8+OR+%E0%A6%86%E0%A6%AC%E0%A6%B9%E0%A6%BE%E0%A6%93%E0%A7%9F%E0%A6%BE)+when:5d&hl=bn&gl=IN&ceid=IN:bn',
  ],
};

function inferTag(title) {
  const t = (title || '').toLowerCase();
  if (/\bmsp\b|price|mandi|export|import|দাম|মূল্য|बाज़ार|भाव/.test(t)) return 'Market';
  if (/rain|monsoon|weather|imd|cyclone|flood|drought|বৃষ্টি|আবহাওয়া|मौसम|बारिश/.test(t)) return 'Monsoon';
  if (/pm-?kisan|subsidy|scheme|yojana|cabinet|budget|loan|insurance|ভর্তুকি|প্রকল্প|योजना/.test(t)) return 'Subsidy';
  if (/pest|disease|blight|locust|fertilizer|seed|icar|ai|drone|রোগ|সার|कीट|बीज/.test(t)) return 'AgriTech';
  return 'Policy';
}

function formatRelativeTime(isoDate) {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

async function fetchRssItems(url) {
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 AgriSathi-NewsBot/1.0' },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) throw new Error(`RSS HTTP ${resp.status}`);
  const xml = await resp.text();
  const $ = cheerio.load(xml, { xmlMode: true });
  const items = [];
  $('item').each((_, el) => {
    const rawTitle = $(el).find('title').first().text().trim();
    const link = $(el).find('link').first().text().trim();
    const pubDateStr = $(el).find('pubDate').first().text().trim();
    const source = $(el).find('source').first().text().trim() || 'Google News';
    if (!rawTitle || !link) return;

    // Strip trailing " - Source Name" from Google News titles if duplicated
    const cleanTitle = rawTitle.replace(/\s+-\s+[^-]+$/, '').trim() || rawTitle;
    const pubMs = Date.parse(pubDateStr);
    const publishedAt = Number.isNaN(pubMs) ? new Date().toISOString() : new Date(pubMs).toISOString();

    items.push({
      id: `${Buffer.from(link).toString('base64').slice(0, 16)}-${pubMs || 0}`,
      title: cleanTitle,
      source,
      publishedAt,
      time: formatRelativeTime(publishedAt),
      tag: inferTag(cleanTitle),
      url: link,
    });
  });
  return items;
}

async function fetchLiveAgriNews(langParam = 'en', forceRefresh = false) {
  const lang = ['en', 'hi', 'bn'].includes(String(langParam).toLowerCase())
    ? String(langParam).toLowerCase()
    : 'en';

  const cached = NEWS_CACHE.get(lang);
  if (!forceRefresh && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return {
      lang,
      fetchedAt: new Date(cached.ts).toISOString(),
      articles: cached.items.map((item) => ({
        ...item,
        time: formatRelativeTime(item.publishedAt),
      })),
    };
  }

  const urls = FEED_URLS[lang] || FEED_URLS.en;
  const batches = await Promise.allSettled(urls.map(fetchRssItems));
  let combined = [];
  for (const b of batches) {
    if (b.status === 'fulfilled') combined.push(...b.value);
  }

  if (combined.length < 4 && lang !== 'en') {
    try {
      const extra = await fetchRssItems(FEED_URLS.en[0]);
      combined.push(...extra);
    } catch (_) {}
  }

  const seen = new Set();
  combined = combined
    .filter((item) => {
      const key = item.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
    .slice(0, 15);

  if (combined.length > 0) {
    NEWS_CACHE.set(lang, { ts: Date.now(), items: combined });
  }
  return {
    lang,
    fetchedAt: new Date().toISOString(),
    articles: combined,
  };
}

exports.fetchLiveAgriNews = fetchLiveAgriNews;

exports.getLiveAgriNews = async (req, res) => {
  try {
    const result = await fetchLiveAgriNews(req.query.lang || 'en', req.query.refresh === 'true');
    if (result.articles.length > 0) {
      return res.status(200).json({
        status: 'success',
        live: true,
        lang: result.lang,
        fetchedAt: result.fetchedAt,
        articles: result.articles,
      });
    }

    return res.status(503).json({
      status: 'error',
      live: false,
      message: 'No live news items returned from RSS feeds.',
      articles: [],
    });
  } catch (err) {
    return res.status(502).json({
      status: 'error',
      live: false,
      message: `Unable to fetch live news: ${err.message}`,
      articles: [],
    });
  }
};
