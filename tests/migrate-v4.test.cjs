const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { freshState, migrateState, SCHEMA_VERSION, safeRestore } = require('../desktop/core.cjs');
const { Store } = require('../desktop/store.cjs');
function legacy(budget = 10) {
  const state = freshState();
  state.schemaVersion = 3;
  state.settings.monthlyBudget = budget;
  for (const key of ['org', 'bots', 'deliveries', 'reviews', 'audit']) delete state[key];
  state.settings.morningNewsTopics = ['国内新闻', 'AI 与软件'];
  state.newsMeta.morningReport = {
    day: '2026-10-23',
    items: [{ id: 'old-news', title: '旧晨报' }],
  };
  state.subjects = [{ id: 'subject', lessons: [{ files: { htmlCompact: '中文课程.html' } }] }];
  return state;
}
test('v3迁移逐值保留旧0/6/10元预算，初始只有boss可消费且没有额外资金', () => {
  for (const budget of [0, 6, 10]) {
    const old = legacy(budget),
      next = migrateState(old);
    assert.equal(next.schemaVersion, 4);
    assert.equal(SCHEMA_VERSION, 4);
    assert.equal(next.settings.monthlyBudget, budget);
    assert.equal(next.org.budgetTotal, budget);
    assert.equal(next.org.wallets.boss, budget);
    assert.equal(next.org.unallocated, 0);
    assert.equal(
      Object.values(next.org.wallets).reduce((a, b) => a + b, 0),
      budget,
    );
    assert.equal(old.schemaVersion, 3);
    assert.equal(old.org, undefined);
  }
});
test('迁移的情报员是待签草案，保留08点及原来源，不改旧晨报/学习/自动设置', () => {
  const old = legacy(),
    next = migrateState(old),
    bot = next.bots[0];
  assert.equal(next.bots.length, 1);
  assert.equal(bot.id, 'bot_news');
  assert.equal(bot.status, 'draft');
  assert.equal(bot.permissions, null);
  assert.equal(bot.salary, 0);
  assert.equal(bot.spec.schedule.at, '08:00');
  assert.deepEqual(
    bot.spec.inputs.sources.map((s) => s.value),
    old.settings.morningNewsTopics,
  );
  assert.deepEqual(next.newsMeta, old.newsMeta);
  assert.deepEqual(next.subjects, old.subjects);
  assert.equal(next.settings.morningNewsEnabled, old.settings.morningNewsEnabled);
});
test('v4二次迁移不重建员工，不重置org、审批及既有记录', () => {
  const state = migrateState(legacy(6));
  state.bots[0].status = 'paused';
  state.org.wallets.boss = 5;
  state.org.wallets['bot:bot_news'] = 1;
  state.reviews.push({ id: 'review', token: 'confirmed' });
  assert.deepEqual(migrateState(migrateState(state)), state);
});
test('新库默认22元，钱包21元加未分配1元守恒，不伪造余额和员工', () => {
  const s = freshState();
  assert.equal(s.settings.monthlyBudget, 22);
  assert.equal(Object.values(s.org.wallets).reduce((a, b) => a + b, 0) + s.org.unallocated, 22);
  assert.equal(s.org.realBalance, null);
  assert.equal(s.org.month, '');
  assert.deepEqual(s.bots, []);
});
test('非法v4组织额度或集合拒绝加载，不能静默回默认预算', () => {
  const s = freshState();
  assert.throws(() => migrateState({ ...s, org: null }), /组织/);
  assert.throws(() => migrateState({ ...s, org: { ...s.org, unallocated: 10 } }), /守恒/);
  assert.throws(() => migrateState({ ...s, bots: {} }), /bots/);
  assert.throws(() => migrateState({ ...s, schemaVersion: 99 }), /版本/);
});
test('真实SQLite升级前保留v3字节备份，学习记录和费用保留，重开仍是同一草案', async (t) => {
  const base = path.resolve('work/migrate-v4-tests');
  fs.mkdirSync(base, { recursive: true });
  const folder = fs.mkdtempSync(path.join(base, 'v4-'));
  t.after(() => {
    const real = fs.realpathSync(folder);
    assert.equal(path.dirname(real), fs.realpathSync(base));
    fs.rmSync(real, { recursive: true, force: true });
  });
  let store = await Store.open(folder);
  const hold = store.reserve('old-cost', 0.2);
  store.settle(hold, 0.123, '旧用量');
  store.state = legacy(6);
  store.save();
  const before = fs.readFileSync(store.file);
  store.db.close();
  store = await Store.open(folder);
  const backups = fs
    .readdirSync(folder)
    .filter((name) => name.startsWith('before-migrate-v3-to-v4-'));
  assert.equal(backups.length, 1);
  assert.deepEqual(fs.readFileSync(path.join(folder, backups[0])), before);
  assert.equal(store.usage().spent, 0.123);
  assert.deepEqual(store.state.subjects, legacy(6).subjects);
  assert.equal(store.state.org.budgetTotal, 6);
  const bot = store.state.bots[0];
  store.db.close();
  store = await Store.open(folder);
  assert.deepEqual(store.state.bots, [bot]);
  store.db.close();
});

test('备份恢复保留自定义40元及bot:键，清除过期余额、不修改输入', () => {
  const state = migrateState(legacy());
  state.org.budgetTotal = 40;
  state.org.unallocated = 30;
  state.org.wallets.boss = 5;
  state.org.wallets['bot:bot_news'] = 5;
  state.org.realBalance = 100;
  state.org.realBalanceAt = '2026-10-23T00:00:00Z';
  const before = structuredClone(state);
  const restored = safeRestore(state, { now: new Date('2026-10-23T01:00:00Z') });
  assert.equal(restored.org.budgetTotal, 40);
  assert.equal(restored.org.wallets['bot:bot_news'], 5);
  assert.equal(restored.settings.monthlyBudget, 40);
  assert.equal(restored.org.realBalance, null);
  assert.equal(restored.org.realBalanceAt, '');
  assert.deepEqual(state, before);
});
test('跨月恢复不带入旧结转，沿用本机终态审批而非备份令牌', () => {
  const state = migrateState(legacy());
  state.org.month = '2026-09';
  state.org.carryOver.boss = 1;
  state.reviews = [{ token: 'old', result: { ok: true } }];
  const currentState = freshState();
  currentState.reviews = [{ token: 'local', result: { ok: true } }];
  const restored = safeRestore(state, { currentState, now: new Date('2026-10-31T17:00:00Z') });
  assert.equal(restored.org.month, '2026-11');
  assert.deepEqual(restored.org.carryOver, {});
  assert.deepEqual(restored.reviews, currentState.reviews);
  assert.notEqual(restored.reviews, currentState.reviews);
});
test('恢复中的运行被中断，员工暂停并要求重新确认，不会随导入自动扣费', () => {
  const state = migrateState(legacy());
  state.bots[0].status = 'active';
  state.bots[0].run = { status: 'running' };
  state.runs = [{ id: 'in-progress', status: 'running' }];
  state.newsMeta.morningRun = { status: 'running' };
  const restored = safeRestore(state);
  assert.equal(restored.bots[0].status, 'paused');
  assert.equal(restored.bots[0].restoreNeedsApproval, true);
  assert.equal(restored.bots[0].run.status, 'interrupted');
  assert.equal(restored.runs[0].status, 'interrupted');
  assert.equal(restored.newsMeta.morningRun.status, 'interrupted');
  assert.equal(state.bots[0].status, 'active');
});
test('备份业务恢复不回退真实SQLite中的本机费用账本', async (t) => {
  const base = path.resolve('work/migrate-v4-tests');
  fs.mkdirSync(base, { recursive: true });
  const folder = fs.mkdtempSync(path.join(base, 'restore-'));
  t.after(() => {
    const real = fs.realpathSync(folder);
    assert.equal(path.dirname(real), fs.realpathSync(base));
    fs.rmSync(real, { recursive: true, force: true });
  });
  const store = await Store.open(folder);
  const hold = store.reserve('local-paid', 0.2);
  store.settle(hold, 0.123);
  const ledger = store.ledger();
  store.state = safeRestore(legacy(6), { currentState: store.state });
  store.save();
  assert.deepEqual(store.ledger(), ledger);
  assert.equal(store.usage().spent, 0.123);
  store.db.close();
});
