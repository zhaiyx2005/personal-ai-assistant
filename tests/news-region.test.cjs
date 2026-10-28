const test = require('node:test'),
  assert = require('node:assert/strict');
const dns = require('node:dns/promises');
const { freshState } = require('../desktop/core.cjs');
const { Service } = require('../desktop/service.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
const { morningWindow } = require('../desktop/morning-news.cjs');
const { decide } = require('../desktop/office/deliveries.cjs');

test('RSS可信地区贯穿采集到采纳；搜索不能伪造地区，模型不能改分类', async (t) => {
  const now = new Date(),
    window = morningWindow(now);
  const publishedAt = new Date(window.start + 3600000).toISOString();
  t.mock.method(dns, 'lookup', async () => [{ address: '93.184.216.34', family: 4 }]);
  t.mock.method(global, 'fetch', async (url) => {
    const name = new URL(url).pathname.slice(1);
    return new Response(
      `<rss version="2.0"><channel><title>测试RSS</title><item><title>新闻${name}</title><link>https://example.test/article-${name}</link><pubDate>${publishedAt}</pubDate><description>有依据的原始报道</description></item></channel></rss>`,
      { headers: { 'content-type': 'application/rss+xml' } },
    );
  });
  const state = freshState();
  state.newsSources = ['国内', '国际', '不可靠值'].map((region, i) => ({
    id: `rss-${i}`,
    name: `来源${i}`,
    url: `https://example.test/rss-${i}`,
    region,
    enabled: true,
  }));
  const bot = { ...migratedNewsBot(state.settings), status: 'active', permissions: 'propose' };
  bot.spec.inputs.sources = [
    ...state.newsSources.map((x) => ({ type: 'rss', value: x.id })),
    { type: 'search', value: '独立搜索' },
  ];
  state.bots = [bot];
  state.org.wallets.pool -= 3;
  state.org.wallets['bot:bot_news'] = 3;
  const svc = new Service(
    { state, save() {}, view: () => ({ state }) },
    {
      getKey: () => 'sk-fixture',
      search: async () => ({
        results: [
          {
            title: 'English .cn headline',
            url: 'https://example.cn/search',
            date: publishedAt,
            content: '搜索原文',
            region: '国际',
          },
        ],
      }),
      json: async (_kind, prompt) => ({
        items: JSON.parse(prompt.split('候选：\n')[1]).map((x) => ({
          id: x.id,
          summary: '只用证据的摘要',
          region: '国内',
        })),
      }),
    },
  );
  svc.botController(bot.id).now = () => now;
  const run = await svc.action('bot.run', { id: bot.id });
  assert.equal(run.status, 'complete', run.stage);
  const d = state.deliveries[0];
  assert.deepEqual(
    d.payload.items.map((x) => x.region),
    ['国内', '国际', '未分类', '未分类'],
  );
  assert.equal(d.payload.items[1].sourceId, 'rss-1');
  assert.equal(d.payload.items[1].source, '来源1');
  await svc.action('delivery.decide', { id: d.id, specVersion: d.specVersion, decision: 'accept' });
  for (const item of d.payload.items)
    assert.equal(state.news.find((n) => n.url === item.url).region, item.region);
});
test('旧交付缺失或非法地区时采纳为未分类，既有国内国际记录兼容', () => {
  const state = freshState();
  const svc = new Service({ state, save() {}, view: () => ({ state }) }, {});
  state.news = [
    { id: 'old-cn', region: '国内', url: 'https://example.test/old-cn' },
    { id: 'old-int', region: '国际', url: 'https://example.test/old-int' },
  ];
  state.deliveries = [
    {
      id: 'old',
      specVersion: 1,
      status: 'pending',
      day: '2026-10-28',
      schema: 'news.items.v1',
      payload: {
        items: [undefined, '别的值'].map((region, i) => ({
          title: `旧新闻${i}`,
          url: `https://example.test/old-${i}`,
          region,
          summary: '摘要',
          evidence: '材料',
          publishedAt: '2026-10-27T01:00:00Z',
        })),
      },
    },
  ];
  decide(svc, { id: 'old', specVersion: 1, decision: 'accept' });
  assert.equal(state.news.filter((x) => x.region === '未分类').length, 2);
  assert.equal(state.news.find((x) => x.id === 'old-cn').region, '国内');
  assert.equal(state.news.find((x) => x.id === 'old-int').region, '国际');
});
