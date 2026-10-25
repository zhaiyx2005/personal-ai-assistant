const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const { AI } = require('../desktop/ai.cjs');
const { freshState } = require('../desktop/core.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
const { Scheduler } = require('../desktop/bot/scheduler.cjs');
const { currentExecution } = require('../desktop/office/context.cjs');
const { runOffice } = require('../desktop/office/runtime.cjs');
const dateAt = (now) => new Date(Number(now) + 8 * 3600000).toISOString().slice(0, 10);
test('模拟72小时：晨报接管、唤醒、15分钟重试、重启和秘书跨日只交付一次', async (t) => {
  const base = path.resolve('work/background-days');
  fs.mkdirSync(base, { recursive: true });
  const folder = fs.mkdtempSync(path.join(base, 'days-'));
  let store = await Store.open(folder);
  const original = global.fetch;
  t.after(() => {
    global.fetch = original;
    store.db.close();
  });
  const start = Date.parse('2026-10-26T00:00:00+08:00');
  let now = new Date(start),
    search = 0,
    news = 0,
    secretary = 0,
    restarted = false;
  global.fetch = async (url, init) => {
    if (url.includes('/search')) {
      search++;
      if (search === 1) return new Response('{}', { status: 503 });
      return new Response(
        JSON.stringify({
          results: [
            {
              title: `隔离样例${dateAt(now)}`,
              url: `https://example.test/${dateAt(now)}`,
              date: new Date(Date.parse(`${dateAt(now)}T00:00:00+08:00`) - 3600000).toISOString(),
              content: '有明确日期和来源的原始材料',
            },
          ],
        }),
      );
    }
    const prompt = JSON.parse(init.body).messages[1].content,
      items = JSON.parse(prompt.split('候选：')[1].trim());
    let result;
    if (currentExecution().actor === 'secretary') {
      secretary++;
      result = {
        headline: '当日交付',
        show: items.slice(0, 8).map((x) => x.id),
        archive: items.slice(8).map((x) => x.id),
      };
    } else {
      news++;
      result = { items: items.map((x) => ({ id: x.id, summary: '仅基于原始材料的摘要' })) };
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(result) } }],
        usage: { prompt_tokens: 100, completion_tokens: 50 },
      }),
    );
  };
  function makeService() {
    const service = new Service(
      store,
      new AI(store, () => 'sk-offline-fixture', { now: () => now }),
    );
    const originalController = service.botController.bind(service);
    service.botController = (id) => {
      const c = originalController(id);
      c.now = () => now;
      return c;
    };
    service.morningNews.tick = () => assert.fail('接管后不能运行旧晨报');
    return service;
  }
  let svc = makeService();
  const bot = migratedNewsBot(svc.s.settings);
  bot.revision = 'days';
  bot.spec.probation.enabled = false;
  bot.spec.inputs.sources = [{ type: 'search', value: '离线新闻' }];
  svc.s.bots = [bot];
  await svc.action('bot.approve', {
    id: bot.id,
    baseVersion: 1,
    revision: bot.revision,
    permissions: 'propose',
    salary: 3,
    takeover: true,
  });
  svc.s.org.secretary = { enabled: true, at: '21:30' };
  svc.changed();
  const scheduler = new Scheduler({ getService: () => svc, now: () => now });
  for (let index = 0; index < 3 * 24 * 120; index++) {
    now = new Date(start + index * 30000);
    await scheduler.tick();
    if (index % 97 === 0) await Promise.all([scheduler.tick(), scheduler.tick()]);
    if (!restarted && index === 30 * 120) {
      store.db.close();
      store = await Store.open(folder);
      svc = makeService();
      restarted = true;
    }
    const local = new Date(Number(now) + 8 * 3600000);
    if (local.getUTCHours() === 21 && local.getUTCMinutes() === 30 && local.getUTCSeconds() === 0) {
      const d = svc.s.deliveries.find(
        (x) => x.schema === 'sec.daily.v1' && x.payload.date === dateAt(now),
      );
      assert(d, '当日秘书应交付');
      assert.equal(d.day, dateAt(now), '秘书元数据与日报日期必须一致');
    }
  }
  assert(restarted);
  assert.equal(search, 4);
  assert.equal(news, 3);
  assert.equal(secretary, 3);
  assert.equal(svc.s.deliveries.filter((d) => d.schema === 'news.items.v1').length, 3);
  assert.equal(svc.s.deliveries.filter((d) => d.schema === 'sec.daily.v1').length, 3);
  assert.equal(svc.controllers.size, 0);
  assert.equal(store.usage().reserved, 0);
  assert(store.usage().spent < 0.1);
  const failed = svc.s.runs.find((r) => r.botId === bot.id && r.status === 'failed');
  const retry = svc.s.runs.find(
    (r) => r.botId === bot.id && r.day === failed.day && r.status === 'complete',
  );
  assert.equal(Date.parse(retry.startedAt) - Date.parse(failed.startedAt), 900000);
});
test('办公室跨月午夜交付归属启动日，费用覆盖同一run跨月流水', async () => {
  const state = freshState();
  let now = new Date('2026-10-31T23:59:55+08:00'),
    rows = [];
  const store = {
    state,
    save() {},
    view: () => ({ state }),
    ledger: () => rows,
    usage: (month) => ({ rows: rows.filter((x) => x.month === month) }),
  };
  const svc = new Service(store, {});
  const result = await runOffice(
    svc,
    'trainer',
    async (_signal, run) => {
      rows = [
        { run_id: run.id, month: '2026-10', status: 'settled', cost: 0.01 },
        { run_id: run.id, month: '2026-11', status: 'settled', cost: 0.02 },
      ];
      now = new Date('2026-11-01T00:00:04+08:00');
      return { schema: 'staff.draft.v1', title: '跨午夜样例', payload: {} };
    },
    { now: () => now },
  );
  const d = svc.s.deliveries.find((x) => x.id === result.deliveryId);
  assert.equal(d.day, '2026-10-31');
  assert.equal(d.createdAt, '2026-10-31T16:00:04.000Z');
  assert.equal(svc.s.runs[0].cost, 0.03);
  assert.equal(svc.s.runs[0].startedAt, '2026-10-31T15:59:55.000Z');
});
