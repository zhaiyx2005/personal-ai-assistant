const test = require('node:test');
const assert = require('node:assert/strict');
const { freshState, safeRestore } = require('../desktop/core.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
const { Service } = require('../desktop/service.cjs');
const { trialAdvice } = require('../desktop/office/roster.cjs');
function fixture() {
  const state = freshState();
  const svc = new Service({ state, save() {}, view: () => ({ state }) }, {});
  return { state, svc };
}
async function draft(svc) {
  const b = migratedNewsBot(svc.s.settings);
  return svc.action('bot.save', { name: b.name, kind: b.kind, spec: b.spec });
}
const args = (b) => ({ id: b.id, baseVersion: b.spec.version, revision: b.revision });
test('签权与发薪需本人指定，不能write/超池，幂等不重复拨款', async () => {
  const { svc, state } = fixture(),
    bot = await draft(svc),
    p = { ...args(bot), permissions: 'propose', salary: 3 };
  await assert.rejects(svc.action('bot.approve', { ...p, permissions: 'write' }), /E_PERM/);
  await assert.rejects(svc.action('bot.approve', { ...p, salary: 9 }), /配额池/);
  const result = await svc.action('bot.approve', p);
  assert.equal(result.status, 'probation');
  assert.equal(state.org.wallets.pool, 5);
  assert.deepEqual(await svc.action('bot.approve', p), result);
  assert.equal(state.org.wallets.pool, 5);
  await svc.action('bot.pause', args(bot));
  await assert.rejects(svc.action('bot.run', { id: bot.id }), /暂停/);
  await svc.action('bot.resume', args(bot));
  assert.equal(state.bots[0].status, 'probation');
  await assert.rejects(svc.action('bot.promote', args(bot)), /转正/);
});
test('旧晨报必须明确接管，备份恢复重新签权不会复用旧授权token', async () => {
  const { svc, state } = fixture();
  state.bots = [migratedNewsBot(state.settings)];
  state.bots[0].revision = 'original';
  const bot = state.bots[0],
    p = { ...args(bot), permissions: 'propose', salary: 3 };
  await assert.rejects(svc.action('bot.approve', p), /接管/);
  await svc.action('bot.approve', { ...p, takeover: true });
  assert(bot.takeoverAt);
  svc.store.state = safeRestore(state, { currentState: state });
  new Service(svc.store, {});
  const restored = svc.s.bots[0];
  assert.notEqual(restored.revision, 'original');
  await assert.rejects(svc.action('bot.resume', args(restored)), /签权/);
  await assert.rejects(svc.action('bot.approve', { ...p, takeover: true }), /变化/);
  await svc.action('bot.approve', {
    ...args(restored),
    permissions: 'propose',
    salary: 3,
    takeover: true,
  });
  assert.equal(svc.s.org.wallets.pool, 5);
});
test('说明书改版需要暂停与baseVersion，试岗不足不自动转正', async () => {
  const { svc, state } = fixture(),
    bot = await draft(svc);
  await svc.action('bot.approve', { ...args(bot), permissions: 'propose', salary: 3 });
  await assert.rejects(
    svc.action('bot.save', { ...args(bot), name: bot.name, kind: bot.kind, spec: bot.spec }),
    /暂停/,
  );
  await svc.action('bot.pause', args(bot));
  const next = await svc.action('bot.save', {
    ...args(bot),
    name: bot.name,
    kind: bot.kind,
    spec: bot.spec,
  });
  assert.equal(next.spec.version, 2);
  assert.equal(next.status, 'draft');
  assert.equal(trialAdvice(next, state).ready, false);
  assert.equal(state.org.wallets['bot:' + bot.id], 3);
});
