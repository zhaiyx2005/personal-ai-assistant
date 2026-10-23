const test = require('node:test');
const assert = require('node:assert/strict');
const { freshState } = require('../desktop/core.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
const { Service } = require('../desktop/service.cjs');
const { BotController, STAGES } = require('../desktop/bot/controller.cjs');
const { taskWindow } = require('../desktop/bot/window.cjs');
function fixture(overrides = {}, options = {}) {
  const state = freshState(),
    bot = {
      ...migratedNewsBot(state.settings),
      id: 'a',
      status: 'probation',
      permissions: 'propose',
    };
  state.bots = [bot];
  state.org.wallets.pool -= 3;
  state.org.wallets['bot:a'] = 3;
  const svc = new Service({ state, save() {}, view: () => ({ state }) }, {});
  const called = [];
  const kind = Object.fromEntries(
    ['collect', 'filter', 'judge', 'verify', 'render'].map((name) => [
      name,
      async (value) => {
        called.push(name);
        return name === 'render' ? { title: '测试产出', payload: { items: [] } } : value;
      },
    ]),
  );
  const controller = new BotController(svc, bot, {
    kind: { ...kind, ...overrides },
    now: () => new Date('2026-10-22T00:00:00Z'),
    ...options,
  });
  return { state, bot, svc, controller, called };
}
test('六段执行、试岗归档、同轮并发与定时重放不重复交付', async () => {
  const { state, controller, called } = fixture();
  const [run, other] = await Promise.all([controller.start(), controller.start()]);
  assert.equal(run, other);
  assert.equal(run.status, 'complete');
  assert.deepEqual(
    run.steps.map((x) => x.stage),
    STAGES,
  );
  assert.deepEqual(called, ['collect', 'filter', 'judge', 'verify', 'render']);
  assert.equal(state.deliveries.length, 1);
  assert.equal(state.deliveries[0].visibility, 'archive');
  assert.equal(state.deliveries[0].status, 'pending');
  await controller.tick();
  assert.equal(state.deliveries.length, 1);
});
test('核验失败或中途改版本整轮失败，不交付', async () => {
  for (const mode of ['verify', 'version']) {
    const f = fixture(
      mode === 'verify'
        ? {
            verify: () => {
              throw Error('假id');
            },
          }
        : {},
    );
    if (mode === 'version')
      f.controller.kind.judge = async () => {
        f.bot.spec.version++;
        return {};
      };
    const run = await f.controller.start();
    assert.equal(run.status, 'failed');
    assert.equal(f.state.deliveries.length, 0);
  }
});
test('超时、取消均终止，重启中断员工不会保持running', async () => {
  const f = fixture({ collect: () => new Promise(() => {}) }, { timeoutMs: 15 });
  assert.equal((await f.controller.start()).status, 'timeout');
  assert.equal(f.state.deliveries.length, 0);
  const g = fixture({ collect: () => new Promise(() => {}) });
  const running = g.controller.start();
  g.controller.cancel();
  assert.equal((await running).status, 'cancelled');
  g.bot.run.status = 'running';
  new Service(g.svc.store, {});
  assert.equal(g.bot.run.status, 'interrupted');
});
test('时区窗口遵守每周、补跑时间和午夜边界', () => {
  const schedule = { type: 'weekly', at: '08:00', days: [4], graceMinutes: 60 };
  assert.equal(taskWindow(new Date('2026-10-22T00:00:00Z'), schedule).due, true);
  assert.equal(taskWindow(new Date('2026-10-22T02:00:00Z'), schedule).due, false);
  assert.equal(taskWindow(new Date('2026-10-23T00:00:00Z'), schedule).due, false);
});
