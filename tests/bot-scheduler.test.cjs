const test = require('node:test');
const assert = require('node:assert/strict');
const { freshState } = require('../desktop/core.cjs');
const { Scheduler } = require('../desktop/bot/scheduler.cjs');
test('多个员工只调度签权且due者，草案/暂停/恢复待确认不执行', async () => {
  const s = freshState();
  s.settings.morningNewsEnabled = false;
  s.bots = [
    { id: 'a', status: 'active', permissions: 'propose' },
    { id: 'b', status: 'probation', permissions: 'propose' },
    { id: 'c', status: 'paused', permissions: 'propose' },
    { id: 'd', status: 'draft', permissions: 'propose' },
    { id: 'e', status: 'active', permissions: 'propose', restoreNeedsApproval: true },
  ];
  const called = [];
  const scheduler = new Scheduler({
    getService: () => ({ s, botController: (id) => ({ tick: async () => called.push(id) }) }),
  });
  await scheduler.tick();
  assert.deepEqual(called, ['a', 'b']);
});
test('接管标记禁止旧新晨报双跑，暂停接管员工也不会悄悄重启旧流水线', async () => {
  const s = freshState();
  s.settings.morningNewsEnabled = true;
  s.bots = [{ id: 'a', legacySource: 'morning-news', status: 'draft' }];
  let old = 0,
    next = 0;
  const scheduler = new Scheduler({
    getService: () => ({
      s,
      morningNews: { tick: async () => old++ },
      botController: () => ({ tick: async () => next++ }),
    }),
  });
  await scheduler.tick();
  assert.equal(old, 1);
  Object.assign(s.bots[0], { status: 'active', permissions: 'propose', takeoverAt: 'signed' });
  await scheduler.tick();
  assert.equal(old, 1);
  assert.equal(next, 1);
  s.bots[0].status = 'paused';
  await scheduler.tick();
  assert.equal(old, 1);
  assert.equal(next, 1);
});
test('新鲜低余额停止定时，未知/过期余额不冒充0，迁移时跳过', async () => {
  const s = freshState();
  let calls = 0;
  const now = new Date('2026-10-23T00:00:00Z');
  const scheduler = new Scheduler({
    now: () => now,
    getService: () => ({ s, morningNews: { tick: async () => calls++ } }),
  });
  Object.assign(s.org, { realBalance: 2, realBalanceAt: now.toISOString() });
  await scheduler.tick();
  assert.equal(calls, 0);
  s.org.realBalance = null;
  await scheduler.tick();
  assert.equal(calls, 1);
  Object.assign(s.org, { realBalance: 2, realBalanceAt: '2026-10-20T00:00:00Z' });
  await scheduler.tick();
  assert.equal(calls, 2);
  scheduler.storageBusy = () => true;
  await scheduler.tick();
  assert.equal(calls, 2);
});
