const { JSDOM } = require('jsdom');
const { newsRegion } = require('./news-region.cjs');
const { Readability } = require('@mozilla/readability');
const Parser = require('rss-parser');
const dns = require('node:dns/promises');
const { id, clean, publicUrl, day, bounded } = require('./core.cjs');
const parser = new Parser();
function privateIp(a) {
  return a.includes(':')
    ? /^(::|fc|fd|fe80)/i.test(a)
    : /^(0\.|127\.|10\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
}
async function readUrl(raw, signal) {
  let url = publicUrl(raw);
  for (let step = 0; step < 5; step++) {
    const addresses = await dns.lookup(new URL(url).hostname, { all: true });
    if (addresses.some((x) => privateIp(x.address))) throw Error('不读取本地或内网地址');
    const response = await fetch(url, {
      redirect: 'manual',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
        : AbortSignal.timeout(20000),
      headers: {
        'User-Agent': 'PersonalAssistant/0.1 (+local personal reader)',
        Accept: 'text/html,application/rss+xml,application/xml,text/plain',
      },
    });
    if (response.status >= 300 && response.status < 400) {
      url = publicUrl(new URL(response.headers.get('location'), url).href);
      continue;
    }
    if (!response.ok) throw Error(`来源返回HTTP ${response.status}，可能需要登录或当前不可读取`);
    const type = response.headers.get('content-type') || '';
    if (!/text|xml|json|html/.test(type)) throw Error('当前链接不是可读取的正文或字幕');
    const reader = response.body.getReader();
    let length = 0;
    const chunks = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 3_000_000) throw Error('来源内容超过3MB读取限制');
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return { text: Buffer.concat(chunks).toString('utf8'), url, type };
  }
  throw Error('来源重定向次数过多');
}
function textFromHtml(html, url) {
  const doc = new JSDOM(html, { url });
  try {
    const article = new Readability(doc.window.document).parse();
    return {
      title: clean(article?.title || doc.window.document.title, 300),
      body: clean(article?.textContent || doc.window.document.body?.textContent, 50000),
    };
  } finally {
    doc.window.close();
  }
}
function cleanItemUrl(raw) {
  try {
    const url = publicUrl(raw);
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()])
      if (/^(utm_|spm|from|share_)/.test(k)) u.searchParams.delete(k);
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
}
function normalizeItem(x, source) {
  const url = cleanItemUrl(x.url || x.link);
  if (!url) return null;
  const title = clean(x.title, 300);
  if (!title) return null;
  const body = clean(x.content || x.body, 50000);
  return {
    id: id(),
    title,
    url,
    sourceId: source.id,
    source: source.name,
    category: source.category || '探索',
    publishedAt: x.date || x.isoDate || x.pubDate || null,
    fetchedAt: new Date().toISOString(),
    body,
    preview: clean(x.summary || x.snippet || x.contentSnippet, 600),
    basis: body ? '网页正文' : '仅元数据',
    isVideo:
      !!x.isVideo ||
      /bilibili.com\/video|douyin.com\/video|youtube.com\/watch|youtu.be\//.test(url),
    duration: x.duration || null,
    status: body ? 'read' : 'link',
    saved: false,
    hidden: false,
  };
}
async function discover(source, ai, hasKey, signal) {
  if (source.type === 'rss') {
    const page = await readUrl(source.url, signal);
    if (/<!DOCTYPE|<!ENTITY/i.test(page.text)) throw Error('订阅源包含不支持的实体声明');
    const feed = await parser.parseString(page.text);
    return feed.items
      .slice(0, 12)
      .map((x) =>
        normalizeItem(
          { ...x, content: x['content:encoded'] || x.content || x.contentSnippet },
          source,
        ),
      )
      .filter(Boolean)
      .map((x) => ({ ...x, body: textFromHtml(x.body, x.url).body, basis: 'RSS原文片段' }));
  }
  if (!hasKey) throw Error('待配置DeepSeek，搜索尚未运行');
  const since = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const result = await ai.search(
    `${source.query || source.name} ${source.domain ? 'site:' + source.domain : ''} after:${since}`.slice(
      0,
      128,
    ),
    signal,
  );
  return (result.results || []).map((x) => normalizeItem(x, source)).filter(Boolean);
}
async function discoverNews(source, signal) {
  const page = await readUrl(source.url, signal);
  if (/<!ENTITY/i.test(page.text)) throw Error('订阅源包含不支持的实体声明');
  const feed = await parser.parseString(page.text);
  const items = [];
  for (const x of (feed.items || []).slice(0, 30)) {
    const url = cleanItemUrl(x.link || x.guid);
    const title = clean(x.title, 200);
    if (!url || !title) continue;
    const at = x.isoDate || x.pubDate || '';
    items.push({
      id: id(),
      title,
      url,
      sourceId: source.id,
      source: source.name,
      region: newsRegion(source.region),
      publishedAt: Number.isFinite(Date.parse(at)) ? new Date(at).toISOString() : null,
      evidence: clean(
        x.contentSnippet || textFromHtml(x.content || x.description || '', url).body,
        2000,
      ),
      fetchedAt: new Date().toISOString(),
      day: day(),
    });
  }
  const dated = items.filter((x) => x.publishedAt);
  if (dated.length) {
    const newest = Math.max(...dated.map((x) => Date.parse(x.publishedAt)));
    const ageDays = (Date.now() - newest) / 86400000;
    if (ageDays > 7)
      throw Error(`该来源最新一条已是 ${Math.round(ageDays)} 天前，可能是已停更的订阅地址`);
  }
  return items.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
}
function filterPool(items, settings) {
  const unique = [];
  const seen = new Set();
  for (const item of items) {
    if (!item || seen.has(item.url) || seen.has(item.title) || item.hidden) continue;
    seen.add(item.url);
    seen.add(item.title);
    let host;
    try {
      host = new URL(item.url).hostname;
    } catch {
      continue;
    }
    if (
      settings.blockedDomains.some((d) => host === d || host.endsWith('.' + d)) ||
      settings.blockedTopics.some((t) => (item.title + ' ' + (item.preview || '')).includes(t))
    )
      continue;
    unique.push(item);
  }
  return unique;
}
function scoreItem(item, gapKeywords, now = Date.now()) {
  let score = 0;
  const at = Date.parse(item.publishedAt || item.fetchedAt || '');
  if (Number.isFinite(at)) {
    const hours = (now - at) / 3600000;
    if (hours <= 24) score += 30;
    else if (hours <= 72) score += 18;
    else if (hours <= 168) score += 6;
    else score -= 25;
  }
  if (['专业', '求职'].includes(item.category)) score += 10;
  if (item.isVideo) score -= 6;
  const text = `${item.title} ${item.preview || ''}`;
  if ((gapKeywords || []).some((k) => k && text.includes(k))) score += 12;
  return score;
}
function rankCandidates(items, settings, gapKeywords = [], limit = 30) {
  return filterPool(items, settings)
    .map((item) => ({ item, score: scoreItem(item, gapKeywords) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}
function chooseBrief(items, settings, gapKeywords = []) {
  const ranked = rankCandidates(items, settings, gapKeywords, 30);
  return selectBrief(
    ranked.map((x) => ({ ...x, verdict: 'skim' })),
    settings,
  );
}
function selectBrief(items, settings) {
  const limit = Math.round(bounded(settings.briefCount, 1, 30, 12));
  const videoLimit = Math.round(bounded(settings.videoCount, 2, 3, 3));
  const exploreTarget = Math.round(bounded(settings.exploreCount, 1, 2, 2));
  const candidates = items.filter((x) => ['deep', 'skim'].includes(x.verdict) && !x.hidden);
  const isExplore = (x) => !['专业', '求职'].includes(x.category);
  const selected = [];
  const ids = new Set();
  const add = (item) => {
    if (selected.length >= limit || ids.has(item.id)) return;
    if (item.isVideo && selected.filter((x) => x.isVideo).length >= videoLimit) return;
    selected.push({ ...item, explore: isExplore(item) });
    ids.add(item.id);
  };
  // A preference can promote an approved skim item, but cannot displace a deep item or revive skip.
  candidates.filter((x) => x.verdict === 'deep').forEach(add);
  for (const item of candidates.filter((x) => x.isVideo)) {
    if (selected.filter((x) => x.isVideo).length >= videoLimit) break;
    add(item);
  }
  for (const item of candidates.filter(isExplore)) {
    if (selected.filter(isExplore).length >= exploreTarget) break;
    add(item);
  }
  candidates.forEach(add);
  const order = new Map(items.map((x, i) => [x.id, i]));
  return selected.sort(
    (a, b) =>
      Number(b.verdict === 'deep') - Number(a.verdict === 'deep') ||
      order.get(a.id) - order.get(b.id),
  );
}
module.exports = {
  readUrl,
  textFromHtml,
  normalizeItem,
  discover,
  chooseBrief,
  selectBrief,
  privateIp,
  cleanItemUrl,
  discoverNews,
  filterPool,
  scoreItem,
  rankCandidates,
};
