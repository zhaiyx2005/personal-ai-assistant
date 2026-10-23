const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { Store } = require('../desktop/store.cjs'),
  { Service } = require('../desktop/service.cjs'),
  { AI } = require('../desktop/ai.cjs'),
  { migratedNewsBot } = require('../desktop/office/org.cjs');
test('真实SQLite与AI封装的全链路：签权接管→待确认→采纳→钱包费用→重启幂等', async (t) => {
  fs.mkdirSync('work/office-e2e', { recursive: true });
  const folder = fs.mkdtempSync(path.resolve('work/office-e2e/db-'));
  const original = global.fetch;
  t.after(() => {
    global.fetch = original;
    fs.rmSync(folder, { recursive: true, force: true });
  });
  const store = await Store.open(folder),
    ai = new AI(store, () => 'sk-fixture'),
    svc = new Service(store, ai);
  const bot = migratedNewsBot(store.state.settings);
  bot.revision = 'e2e';
  store.state.bots = [bot];
  bot.spec.inputs.sources = [{ type: 'search', value: 'AI新闻' }];
  let requests = 0;
  global.fetch = async (url, init) => {
    requests++;
    if (url.includes('/search'))
      return new Response(
        JSON.stringify({
          results: [
            {
              title: '可核验的隔离样例',
              url: 'https://example.test/source',
              date: '2026-10-23T12:00:00+08:00',
              content: '这是模型可以引用的原始材料',
            },
          ],
        }),
      );
    const body = JSON.parse(init.body);
    const candidates = JSON.parse(body.messages[1].content.split('候选：\n')[1]);
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                items: [{ id: candidates[0].id, summary: '基于原始材料整理的摘要' }],
              }),
            },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 100 },
      }),
    );
  };
  await svc.action('bot.approve', {
    id: bot.id,
    baseVersion: 1,
    revision: bot.revision,
    permissions: 'propose',
    salary: 3,
    takeover: true,
  });
  svc.botController(bot.id).now = () => new Date('2026-10-24T00:00:00Z');
  const run = await svc.action('bot.run', { id: bot.id });
  assert.equal(run.status, 'complete');
  assert.equal(requests, 2);
  assert.equal(svc.s.news.length, 0);
  assert(store.usage(undefined, 'bot:' + bot.id).spent > 0);
  assert.equal(store.usage(undefined, 'boss').spent, 0);
  const d = svc.s.deliveries[0],
    p = { id: d.id, specVersion: 1, decision: 'accept' },
    result = await svc.action('delivery.decide', p);
  assert.equal(svc.s.newsMeta.morningReport.items.length, 1);
  assert.equal(svc.s.news.length, 1);
  store.db.close();
  const reopened = await Store.open(folder);
  const next = new Service(reopened, new AI(reopened, () => 'sk-fixture'));
  assert.deepEqual(await next.action('delivery.decide', p), result);
  assert.equal(next.s.news.length, 1);
  assert.equal(requests, 2);
  assert(next.s.audit.some((x) => x.action === 'delivery.decide'));
  reopened.db.close();
});
