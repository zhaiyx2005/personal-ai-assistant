const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { freshState, safeRestore } = require('../desktop/core.cjs');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const { billingMonth, migratedNewsBot } = require('../desktop/office/org.cjs');
function input(month, carry = 2.123456) {
  const s = freshState();
  s.org.month = month;
  s.org.wallets.boss = (8500000 + Math.round(carry * 1e6)) / 1e6;
  s.org.wallets.pool = (8000000 - Math.round(carry * 1e6)) / 1e6;
  s.org.carryOver.boss = carry;
  return s;
}
function conserved(org) {
  assert.equal(
    Object.values(org.wallets).reduce(
      (sum, v) => sum + Math.round(v * 1e6),
      Math.round(org.unallocated * 1e6),
    ),
    22000000,
  );
}
test('跨月恢复退回旧结转实际金额到专员池，而非只清除来源标签', () => {
  const state = input('2000-01'),
    before = structuredClone(state);
  const restored = safeRestore(state);
  assert.equal(restored.org.wallets.boss, 8.5);
  assert.equal(restored.org.wallets.pool, 8);
  assert.deepEqual(restored.org.carryOver, {});
  conserved(restored.org);
  assert.deepEqual(state, before);
});
test('同月恢复保留合法结转与微元金额', () => {
  const state = input(billingMonth(), 0.000001),
    restored = safeRestore(state);
  assert.deepEqual(restored.org.wallets, state.org.wallets);
  assert.deepEqual(restored.org.carryOver, state.org.carryOver);
  conserved(restored.org);
});
test('跨月恢复员工基础薪资并持久化，首笔预留不重新吸收旧结转', async () => {
  fs.mkdirSync('work/restore-carry', { recursive: true });
  const store = await Store.open(fs.mkdtempSync(path.resolve('work/restore-carry/db-')));
  try {
    const state = input('2000-01', 2),
      bot = migratedNewsBot(state.settings);
    state.bots = [bot];
    state.org.wallets.pool -= 3;
    state.org.wallets['bot:bot_news'] = 3;
    state.org.carryOver['bot:bot_news'] = 1;
    bot.salary = 3;
    store.state = safeRestore(state);
    assert.equal(store.state.org.wallets['bot:bot_news'], 2);
    assert.equal(store.state.bots[0].salary, 2);
    conserved(store.state.org);
    store.save();
    const before = structuredClone(store.state.org);
    store.reserve('恢复后隔离预留', 0.001);
    assert.deepEqual(store.state.org, before);
    const reopened = await Store.open(store.folder);
    try {
      new Service(reopened, {});
      assert.deepEqual(reopened.state.org, before);
    } finally {
      reopened.db.close();
    }
  } finally {
    store.db.close();
  }
});
