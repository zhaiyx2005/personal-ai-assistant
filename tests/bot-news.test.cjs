const test = require('node:test');
const assert = require('node:assert/strict');
const { freshState } = require('../desktop/core.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
const { Service } = require('../desktop/service.cjs');
function fixture(fake = false) {
  const state = freshState(),
    bot = { ...migratedNewsBot(state.settings), status: 'probation', permissions: 'propose' };
  state.bots = [bot];
  state.org.wallets.pool -= 3;
  state.org.wallets['bot:bot_news'] = 3;
  const svc = new Service(
    { state, save() {}, view: () => ({ state }) },
    {
      getKey: () => '',
      search: async () => ({
        results: [
          {
            title: '可核验新闻',
            url: 'https://example.test/news',
            date: '2026-10-21T12:00:00+08:00',
            content: '原始材料证据',
          },
        ],
      }),
      json: async (k, p) => ({
        items: [
          {
            id: fake ? 'fake' : JSON.parse(p.split('候选：\n')[1])[0].id,
            summary: '基于材料的摘要',
            title: '假标题',
            url: 'https://fake.test',
          },
        ],
      }),
    },
  );
  svc.botController(bot.id).now = () => new Date('2026-10-22T00:00:00Z');
  return { state, svc, bot };
}
test('情报产出等待本人决定，采纳重放幂等且相反决定拒绝', async () => {
  const { state, svc } = fixture();
  const run = await svc.action('bot.run', { id: 'bot_news' });
  assert.equal(run.status, 'complete');
  assert.equal(state.news.length, 0);
  const d = state.deliveries[0];
  assert.equal(d.payload.items[0].title, '可核验新闻');
  assert.equal(d.visibility, 'archive');
  const p = { id: d.id, specVersion: 1, decision: 'accept' };
  const first = await svc.action('delivery.decide', p);
  assert.equal(state.news.length, 1);
  assert.equal(state.reviews.length, 1);
  assert.deepEqual(await svc.action('delivery.decide', p), first);
  await assert.rejects(svc.action('delivery.decide', { ...p, decision: 'reject' }), /相反/);
  assert.equal(state.news.length, 1);
  await assert.rejects(svc.action('delivery.decide', { ...p, specVersion: 2 }), /版本/);
});
test('假id、重复id或缺证据整轮失败，不允许过滤后交付', async () => {
  const f = fixture(true);
  assert.equal((await f.svc.action('bot.run', { id: 'bot_news' })).status, 'failed');
  assert.equal(f.state.deliveries.length, 0);
  const kind = require('../desktop/bot/kinds/news.cjs');
  const ctx = { constraint: { limit: { items: 2 } } };
  for (const raw of [
    {
      items: [
        { id: 'a', summary: 'x' },
        { id: 'a', summary: 'x' },
      ],
    },
    { items: [{ id: 'b', summary: 'x' }] },
    { items: [{ id: 'a', summary: 'x' }] },
  ])
    assert.throws(() =>
      kind.verify(raw, { items: [{ id: 'a', evidence: '', url: 'https://example.test' }] }, ctx),
    );
});
