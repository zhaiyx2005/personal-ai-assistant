const test = require('node:test');
const assert = require('node:assert/strict');
const { freshState } = require('../desktop/core.cjs');
const { Service } = require('../desktop/service.cjs');
const { BotController } = require('../desktop/bot/controller.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
const { runOffice } = require('../desktop/office/runtime.cjs');
function fixture() {
  let fail = false,
    durable;
  const state = freshState();
  const store = {
    state,
    save() {
      if (fail) {
        fail = false;
        throw Error('首次保存失败');
      }
      durable = structuredClone(this.state);
    },
    view: () => ({ state }),
    ledger: () => [],
  };
  const svc = new Service(store, {
    getKey: () => 'sk-fixture',
    search: async () => ({ results: [] }),
  });
  return {
    svc,
    fail: () => {
      fail = true;
    },
    durable: () => durable,
  };
}
function closed(svc, run) {
  assert.equal(run.status, 'failed');
  assert(run.finishedAt);
  assert.equal(svc.controllers.size, 0);
}
test('员工首次保存失败不采集且可原地重试，结束状态可靠保存', async () => {
  const f = fixture(),
    svc = f.svc;
  const bot = {
    ...migratedNewsBot(svc.s.settings),
    id: 'save-bot',
    status: 'active',
    permissions: 'propose',
  };
  svc.s.bots = [bot];
  svc.s.org.wallets['bot:save-bot'] = 3;
  svc.s.org.wallets.pool -= 3;
  let calls = 0;
  const kind = {
    collect() {
      calls++;
      return [];
    },
    filter: (x) => x,
    judge: (x) => x,
    verify: (x) => x,
    render: () => ({ title: '重试产出', payload: { items: [] } }),
  };
  const ctrl = new BotController(svc, bot, { kind });
  f.fail();
  await ctrl.start().catch(() => {});
  closed(svc, bot.run);
  assert.equal(ctrl.running, null);
  assert.equal(calls, 0);
  assert.equal(f.durable().bots[0].run.status, 'failed');
  assert.equal((await ctrl.start()).status, 'complete');
  assert.equal(calls, 1);
});
test('办公室首次保存失败不生成且清理控制器，之后可以重试', async () => {
  const f = fixture(),
    svc = f.svc;
  let calls = 0;
  const work = async () => {
    calls++;
    return { questions: ['请补充'] };
  };
  f.fail();
  await assert.rejects(runOffice(svc, 'trainer', work), /首次保存失败/);
  closed(svc, svc.s.runs[0]);
  assert.equal(calls, 0);
  assert.equal(f.durable().runs[0].status, 'failed');
  await runOffice(svc, 'trainer', work);
  assert.equal(calls, 1);
  assert.equal(svc.controllers.size, 0);
});
test('旧晨报首次保存失败清理运行句柄与状态，不阻止下一次启动', async () => {
  const f = fixture(),
    svc = f.svc;
  let calls = 0;
  svc.ai.search = async () => {
    calls++;
    return { results: [] };
  };
  f.fail();
  await svc.morningNews.start().catch(() => {});
  closed(svc, svc.s.newsMeta.morningRun);
  assert.equal(calls, 0);
  assert.equal(svc.morningNews.running, null);
  assert.equal(f.durable().newsMeta.morningRun.status, 'failed');
  await svc.morningNews.start();
  assert(calls > 0);
  assert.equal(svc.controllers.size, 0);
});
test('旧简报首次保存失败标记结束并可立即重试，不遗留running单例', async () => {
  const f = fixture(),
    svc = f.svc;
  let calls = 0;
  svc.ai.getKey = () => '';
  svc.s.sources = [{ id: 'offline', enabled: true }];
  svc.discover = async () => {
    calls++;
    return [];
  };
  f.fail();
  assert.throws(() => svc.startRefresh(true), /首次保存失败/);
  closed(svc, svc.s.runs[0]);
  assert.equal(calls, 0);
  assert.equal(f.durable().runs[0].status, 'failed');
  const run = svc.startRefresh(true);
  await new Promise(setImmediate);
  assert.equal(run.status, 'complete');
  assert.equal(calls, 1);
  assert.equal(svc.controllers.size, 0);
});

test('持续保存故障也释放四条启动路径的内存锁，并向调用者报告失败', async () => {
  for (const type of ['bot', 'office', 'morning', 'brief']) {
    const f = fixture(),
      svc = f.svc;
    svc.store.save = () => {
      throw Error('持续保存故障');
    };
    let invoke, run;
    if (type === 'bot') {
      const bot = {
        ...migratedNewsBot(svc.s.settings),
        id: 'persistent',
        status: 'active',
        permissions: 'propose',
      };
      svc.s.bots = [bot];
      svc.s.org.wallets['bot:persistent'] = 3;
      svc.s.org.wallets.pool -= 3;
      invoke = () => new BotController(svc, bot, { kind: {} }).start();
      run = () => bot.run;
    } else if (type === 'office') {
      invoke = () => runOffice(svc, 'trainer', () => assert.fail('不应开始生成'));
      run = () => svc.s.runs[0];
    } else if (type === 'morning') {
      invoke = () => svc.morningNews.start();
      run = () => svc.s.newsMeta.morningRun;
    } else {
      invoke = () => svc.startRefresh(true);
      run = () => svc.s.runs[0];
    }
    await assert.rejects(Promise.resolve().then(invoke), /持续保存故障/);
    closed(svc, run());
  }
});
