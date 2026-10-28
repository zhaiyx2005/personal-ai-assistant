const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const { billingMonth, migratedNewsBot } = require('../desktop/office/org.cjs');
const { day } = require('../desktop/core.cjs');
async function fixture(t) {
  fs.mkdirSync('work/month-boundaries', { recursive: true });
  const store = await Store.open(fs.mkdtempSync(path.resolve('work/month-boundaries/db-')));
  t.after(() => store.db.close());
  const svc = new Service(store, {});
  store.state.org.month = '2000-01';
  store.state.settings.lastDay = day();
  store.save();
  return { store, svc };
}
function conserved(org) {
  assert.equal(
    Object.values(org.wallets).reduce(
      (n, x) => n + Math.round(x * 1e6),
      Math.round(org.unallocated * 1e6),
    ),
    Math.round(org.budgetTotal * 1e6),
  );
}
test('新月手动分配先对齐再批准，首笔预留与重开不改已确认额度', async (t) => {
  const { store, svc } = await fixture(t);
  const wallets = { ...svc.s.org.wallets, boss: 7.5, pool: 9 };
  const r = await svc.action('salary.plan', { wallets, unallocated: 1 });
  assert.equal(svc.s.org.month, billingMonth());
  const p = { id: r.deliveryId, specVersion: 1, decision: 'accept' };
  await svc.action('delivery.decide', p);
  const approved = structuredClone(svc.s.org);
  store.reserve('隔离预留不外呼', 0.001);
  assert.deepEqual(svc.s.org, approved);
  await svc.action('delivery.decide', p);
  assert.deepEqual(svc.s.org, approved);
  conserved(approved);
  const reopened = await Store.open(store.folder);
  try {
    assert.deepEqual(reopened.state.org, approved);
  } finally {
    reopened.db.close();
  }
});
test('新月快照、直接调总限及签权发薪统一对齐，不在首笔费用时二次结转', async (t) => {
  const { store, svc } = await fixture(t);
  svc.snapshot();
  assert.equal(svc.s.org.month, billingMonth());
  svc.s.org.month = '2000-01';
  store.setBudget(24);
  assert.equal(svc.s.org.month, billingMonth());
  const afterBudget = structuredClone(svc.s.org);
  store.reserve('总限后', 0.001);
  assert.deepEqual(svc.s.org, afterBudget);
  svc.s.org.month = '2000-01';
  svc.s.org.wallets = { trainer: 0, finance: 0, secretary: 0, boss: 2, pool: 22, reserve: 0 };
  svc.s.org.unallocated = 0;
  svc.s.org.carryOver = {};
  const bot = migratedNewsBot(svc.s.settings);
  bot.revision = 'month';
  svc.s.bots = [bot];
  await svc.action('bot.approve', {
    id: bot.id,
    baseVersion: 1,
    revision: bot.revision,
    permissions: 'propose',
    salary: 3,
    takeover: true,
  });
  assert.equal(svc.s.org.month, billingMonth());
  const approved = structuredClone(svc.s.org);
  store.reserve('签权后', 0.001);
  assert.deepEqual(svc.s.org, approved);
  conserved(approved);
});
test('账期落盘失败原地恢复org及钱包引用，重试只结转一次', async (t) => {
  const { store, svc } = await fixture(t),
    org = svc.s.org,
    wallets = org.wallets,
    before = structuredClone(org);
  const persist = store.persist.bind(store);
  let fail = true;
  store.persist = () => {
    if (fail) {
      fail = false;
      throw Error('MONTH_PERSIST');
    }
    persist();
  };
  assert.throws(() => svc.snapshot(), /MONTH_PERSIST/);
  assert.equal(svc.s.org, org);
  assert.equal(org.wallets, wallets);
  assert.deepEqual(org, before);
  svc.snapshot();
  assert.equal(org.month, billingMonth());
  const after = structuredClone(org);
  svc.snapshot();
  assert.deepEqual(org, after);
  conserved(org);
});

test('跨月交错快照和预留只结转一次，旧方案批准按版本拒绝', async (t) => {
  const { store, svc } = await fixture(t);
  svc.snapshot();
  const r = await svc.action('salary.plan', {
    wallets: { ...svc.s.org.wallets },
    unallocated: svc.s.org.unallocated,
  });
  const beforeVersion = svc.s.org.version;
  svc.s.org.month = '2000-01';
  await Promise.all([
    Promise.resolve().then(() => svc.snapshot()),
    Promise.resolve().then(() => store.reserve('交错预留', 0.001)),
  ]);
  assert.equal(svc.s.org.version, beforeVersion + 1);
  await assert.rejects(
    svc.action('delivery.decide', { id: r.deliveryId, specVersion: 1, decision: 'accept' }),
    /变化/,
  );
  assert.equal(svc.s.deliveries.find((d) => d.id === r.deliveryId).status, 'pending');
  conserved(svc.s.org);
});
