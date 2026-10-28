const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const { safeRestore } = require('../desktop/core.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
async function fixture(t) {
  fs.mkdirSync('work/report-order', { recursive: true });
  const store = await Store.open(fs.mkdtempSync(path.resolve('work/report-order/db-')));
  t.after(() => store.db.close());
  const svc = new Service(store, {});
  const bot = migratedNewsBot(svc.s.settings);
  bot.takeoverAt = '2026-10-01T00:00:00Z';
  svc.s.bots = [bot];
  const seed = (id, date, version = 1, start = '2026-10-28T01:00:00Z', created = start) => {
    svc.s.runs.push({
      id,
      botId: bot.id,
      specVersion: version,
      status: 'complete',
      startedAt: start,
    });
    svc.s.deliveries.push({
      id,
      runId: id,
      botId: bot.id,
      specVersion: version,
      day: '2026-10-28',
      createdAt: created,
      status: 'pending',
      schema: 'news.items.v1',
      payload: {
        date,
        items: [
          {
            title: id,
            url: `https://example.test/${id}`,
            publishedAt: `${date}T00:00:00Z`,
            summary: '摘要',
            evidence: '材料',
          },
        ],
      },
    });
    return { id, specVersion: version, decision: 'accept' };
  };
  return { store, svc, seed };
}
test('乱序及重复采纳不倒退最新日期，恢复旧备份与重开仍保持最新', async (t) => {
  const { store, svc, seed } = await fixture(t);
  const newer = seed('newer', '2026-10-27'),
    older = seed('older', '2026-10-26');
  const backup = structuredClone(svc.s);
  await svc.action('delivery.decide', newer);
  const report = structuredClone(svc.s.newsMeta.morningReport);
  await svc.action('delivery.decide', newer);
  await svc.action('delivery.decide', older);
  assert.deepEqual(svc.s.newsMeta.morningReport, report);
  assert.equal(svc.s.news.length, 2);
  store.state = safeRestore(backup, { currentState: svc.s });
  store.save();
  const reopened = await Store.open(store.folder);
  try {
    assert.equal(reopened.state.newsMeta.morningReport.date, '2026-10-27');
    assert.equal(reopened.state.news.length, 2);
  } finally {
    reopened.db.close();
  }
});
test('同日优先说明书版本，其次运行开始时间，不以采纳/完成顺序倒退', async (t) => {
  const { svc, seed } = await fixture(t);
  const oldRun = seed('old-run', '2026-10-27', 2, '2026-10-28T01:00:00Z', '2026-10-28T03:00:00Z');
  const newRun = seed('new-run', '2026-10-27', 2, '2026-10-28T02:00:00Z', '2026-10-28T02:05:00Z');
  await svc.action('delivery.decide', newRun);
  await svc.action('delivery.decide', oldRun);
  assert.equal(svc.s.newsMeta.morningReport.deliveryId, 'new-run');
  const revision = seed('new-spec', '2026-10-27', 3, '2026-10-28T00:00:00Z');
  await svc.action('delivery.decide', revision);
  await svc.action('delivery.decide', newRun);
  assert.equal(svc.s.newsMeta.morningReport.deliveryId, 'new-spec');
  assert.equal(svc.s.news.length, 3);
});
test('恢复更早的兼容晨报也不覆盖本机较新阅读投影', async (t) => {
  const { svc } = await fixture(t),
    backup = structuredClone(svc.s);
  backup.newsMeta.morningReport = {
    date: '2026-10-26',
    createdAt: '2026-10-27T00:00:00Z',
    items: [],
  };
  svc.s.newsMeta.morningReport = {
    date: '2026-10-27',
    createdAt: '2026-10-28T00:00:00Z',
    items: [],
  };
  const restored = safeRestore(backup, { currentState: svc.s });
  assert.equal(restored.newsMeta.morningReport.date, '2026-10-27');
});
