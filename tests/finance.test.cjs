const test = require('node:test'),
  assert = require('node:assert/strict');
const { freshState } = require('../desktop/core.cjs');
const { Service } = require('../desktop/service.cjs');
function fixture() {
  const state = freshState(),
    svc = new Service({ state, save() {}, view: () => ({ state }) }, {});
  return { state, svc };
}
test('预算方案守恒、需采纳、版本过期拒绝，重复采纳不重复划拨', async () => {
  const { state, svc } = fixture();
  const wallets = { ...state.org.wallets, boss: 7.5, pool: 9 };
  await assert.rejects(svc.action('salary.plan', { wallets, unallocated: 2 }), /合计/);
  const r = await svc.action('salary.plan', { wallets, unallocated: 1 });
  assert.equal(state.org.wallets.pool, 8);
  const p = { id: r.deliveryId, specVersion: 1, decision: 'accept' };
  await svc.action('delivery.decide', p);
  assert.equal(state.org.wallets.pool, 9);
  await svc.action('delivery.decide', p);
  assert.equal(state.org.wallets.pool, 9);
  const next = await svc.action('salary.plan', { wallets, unallocated: 1 });
  state.org.version++;
  await assert.rejects(svc.action('delivery.decide', { ...p, id: next.deliveryId }), /变化/);
});
test('加班批准时复核备用金，重放不转账，月内最多2次', async () => {
  const { state, svc } = fixture();
  state.bots = [
    { id: 'a', name: '员工', revision: 'r', spec: { version: 1 }, status: 'active', salary: 0 },
  ];
  const request = () =>
    svc.action('overtime.request', { botId: 'a', amount: 0.2, reason: '补充核验' });
  const a = await request(),
    p = { id: a.deliveryId, specVersion: 1 };
  await svc.action('overtime.approve', p);
  const reserve = state.org.wallets.reserve;
  await svc.action('overtime.approve', p);
  assert.equal(state.org.wallets.reserve, reserve);
  assert.equal(state.org.wallets['bot:a'], 0.2);
  const b = await request();
  state.org.wallets.reserve = 0;
  await assert.rejects(
    svc.action('overtime.approve', { id: b.deliveryId, specVersion: 1 }),
    /本月不再批准/,
  );
  await assert.rejects(request(), /最多申请/);
});
