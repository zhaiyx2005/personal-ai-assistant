const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { Service } = require('../desktop/service.cjs');
const { Store } = require('../desktop/store.cjs');
const { decide } = require('../desktop/office/deliveries.cjs');
const { freshState, day } = require('../desktop/core.cjs');

test('同日多次RSS刷新保留采纳新闻与交付关联，规范化URL去重并持久化', async () => {
  fs.mkdirSync('work/news-merge', { recursive: true });
  const folder = fs.mkdtempSync(path.resolve('work/news-merge/db-'));
  let store = await Store.open(folder);
  try {
    const svc = new Service(store, {});
    svc.s.runs = [{ id: 'run', botId: 'bot', specVersion: 1, status: 'complete' }];
    svc.s.deliveries = [
      {
        id: 'delivery',
        botId: 'bot',
        runId: 'run',
        specVersion: 1,
        schema: 'news.items.v1',
        status: 'pending',
        day: day(),
        createdAt: new Date().toISOString(),
        payload: {
          items: [
            {
              title: '本人已采纳',
              url: 'https://example.test/accepted',
              summary: '采纳摘要',
              evidence: '原始材料',
              source: '员工来源',
              publishedAt: new Date().toISOString(),
            },
          ],
        },
      },
    ];
    decide(svc, { id: 'delivery', specVersion: 1, decision: 'accept' });
    const accepted = structuredClone(svc.s.news[0]);
    svc.s.newsSources = [{ id: 'rss', name: '订阅', enabled: true }];
    let round = 0;
    svc.discoverNews = async () => [
      {
        id: 'duplicate',
        title: 'RSS不同标题',
        url: 'https://example.test/accepted?utm_source=rss',
        day: day(),
      },
      { id: `fresh-${++round}`, title: 'RSS更新', url: 'https://example.test/new', day: day() },
      {
        id: 'same-url',
        title: '另一个RSS标题',
        url: 'https://example.test/new#section',
        day: day(),
      },
    ];
    await svc.refreshNews(true);
    await svc.refreshNews(true);
    assert.deepEqual(
      svc.s.news.find((x) => x.deliveryId === 'delivery'),
      accepted,
    );
    assert.equal(svc.s.news.length, 2);
    assert.equal(svc.s.news.filter((x) => x.url.startsWith('https://example.test/new')).length, 1);
    store.db.close();
    store = await Store.open(folder);
    assert.deepEqual(
      store.state.news.find((x) => x.deliveryId === 'delivery'),
      accepted,
    );
    assert.equal(store.state.deliveries[0].status, 'accepted');
  } finally {
    store.db.close();
  }
});
test('RSS容量限制不裁掉已采纳的历史或当天新闻', async () => {
  const state = freshState();
  const svc = new Service({ state, save() {}, view: () => ({ state }) }, {});
  state.news = Array.from({ length: 245 }, (_, i) => ({
    id: `accepted-${i}`,
    deliveryId: `d-${i}`,
    title: `采纳${i}`,
    url: `https://example.test/accepted-${i}`,
    day: i % 2 ? day() : '2026-01-01',
  }));
  state.newsSources = [{ id: 'rss', enabled: true }];
  svc.discoverNews = async () => [
    { id: 'fresh', title: '新的RSS', url: 'https://example.test/fresh', day: day() },
  ];
  await svc.refreshNews(true);
  assert.equal(state.news.filter((x) => x.deliveryId).length, 245);
  assert(state.news.some((x) => x.id === 'fresh'));
});
