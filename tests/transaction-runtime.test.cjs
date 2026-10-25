const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { freshState } = require('../desktop/core.cjs');
const { Service } = require('../desktop/service.cjs');
const { Store } = require('../desktop/store.cjs');
const { atomic } = require('../desktop/office/deliveries.cjs');
const { runOffice } = require('../desktop/office/runtime.cjs');
const { BotController } = require('../desktop/bot/controller.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
function fixture() {
  const state = freshState();
  const store = {
    state,
    save() {},
    view() {
      return { state: this.state };
    },
  };
  return new Service(store, {});
}
test('审批回滚恢复原始对象图、数组与别名，不丢在途引用', () => {
  const svc = fixture(),
    state = svc.s,
    wallets = state.org.wallets,
    org = state.org,
    events = state.events;
  const run = { id: 'r', status: 'running' },
    bot = { id: 'b', run };
  state.runs = [run];
  state.bots = [bot];
  assert.throws(
    () =>
      atomic(svc, () => {
        svc.s.org.wallets = { boss: 99 };
        svc.s.bots[0] = { id: 'b', run: { id: 'r', status: 'complete' } };
        delete run.status;
        run.extra = 'half';
        svc.s.events.push({ id: 'half' });
        throw Error('回滚');
      }),
    /回滚/,
  );
  assert.equal(svc.s, state);
  assert.equal(svc.s.org, org);
  assert.equal(svc.s.org.wallets, wallets);
  assert.equal(svc.s.events, events);
  assert.equal(svc.s.events.length, 0);
  assert.equal(svc.s.bots[0], bot);
  assert.equal(svc.s.bots[0].run, run);
  assert.equal(svc.s.runs[0], run);
  assert.equal(run.status, 'running');
  assert.equal(run.extra, undefined);
});
test('秘书发布失败后运行明确failed，不残留running或半份交付', async () => {
  const svc = fixture();
  svc.s.deliveries = [{ id: 'before', visibility: 'show' }];
  await assert.rejects(
    runOffice(svc, 'secretary', async () => ({
      schema: 'sec.daily.v1',
      title: '故障样例',
      payload: {},
      apply() {
        svc.s.deliveries.find((d) => d.id === 'before').visibility = 'archive';
        throw Error('发布失败');
      },
    })),
    /发布失败/,
  );
  assert.equal(svc.s.runs[0].status, 'failed');
  assert(svc.s.runs[0].finishedAt);
  assert.equal(svc.s.deliveries.length, 1);
  assert.equal(svc.s.deliveries[0].visibility, 'show');
  assert.equal(svc.controllers.size, 0);
});
test('无关审批失败不会中断正在await的另一个员工', async () => {
  const svc = fixture(),
    bot = { ...migratedNewsBot(svc.s.settings), id: 'b', status: 'active', permissions: 'propose' };
  svc.s.bots = [bot];
  svc.s.org.wallets['bot:b'] = 3;
  svc.s.org.wallets.pool -= 3;
  let release;
  const waiting = new Promise((resolve) => (release = resolve));
  const kind = {
    collect: () => waiting,
    filter: async () => ({ items: [] }),
    judge: async () => ({ items: [] }),
    verify: async () => ({ items: [] }),
    render: async () => ({ title: '保留在途产出', payload: { items: [] } }),
  };
  const controller = new BotController(svc, bot, { kind });
  const running = controller.start();
  await new Promise(setImmediate);
  assert.throws(
    () =>
      atomic(svc, () => {
        svc.s.profile.name = '半成品';
        throw Error('无关失败');
      }),
    /无关失败/,
  );
  release([]);
  assert.equal((await running).status, 'complete');
  assert.equal(svc.s.deliveries.length, 1);
  assert.equal(svc.controllers.size, 0);
});
test('通知失败不撤销已经持久化的业务决定，重开仍一致', async () => {
  const base = path.resolve('work/transaction-tests');
  fs.mkdirSync(base, { recursive: true });
  const folder = fs.mkdtempSync(path.join(base, 'notify-'));
  const store = await Store.open(folder),
    svc = new Service(store, {}, () => {
      throw Error('模拟界面关闭');
    });
  try {
    assert.doesNotThrow(() =>
      atomic(svc, () => {
        svc.s.profile.name = '已经持久化';
        svc.s.reviews.push({ id: 'committed' });
      }),
    );
    assert.equal(svc.s.profile.name, '已经持久化');
    store.db.close();
    const reopened = await Store.open(folder);
    assert.equal(reopened.state.profile.name, '已经持久化');
    assert.equal(reopened.state.reviews.length, 1);
    reopened.db.close();
  } finally {
    try {
      store.db.close();
    } catch {}
  }
});
