const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { freshState } = require('../desktop/core.cjs');
const { Service } = require('../desktop/service.cjs');
const { Store } = require('../desktop/store.cjs');
const { atomic } = require('../desktop/office/deliveries.cjs');
const { withExecution } = require('../desktop/office/context.cjs');
test('治理动作失败与员工越权留痕，不保存正文或密钥，不自动删除历史', async () => {
  const state = freshState();
  state.audit = Array.from({ length: 2001 }, (_, i) => ({ id: String(i) }));
  const svc = new Service({ state, save() {}, view: () => ({ state }) }, {});
  await assert.rejects(
    withExecution({ actor: 'bot', botId: 'a' }, () =>
      svc.action('task.confirm', { ids: [], body: 'secret-body', key: 'sk-do-not-record' }),
    ),
    /不允许/,
  );
  assert.equal(state.audit.length, 2002);
  const entry = state.audit.at(-1);
  assert.equal(entry.action, 'task.confirm');
  assert.equal(entry.outcome, 'denied-or-failed');
  assert(!JSON.stringify(state.audit).includes('sk-do-not-record'));
});
test('业务决定和审计同次持久化，失败恢复SQL状态，后续费用保存不夹带半成品', async (t) => {
  fs.mkdirSync('work/audit-tests', { recursive: true });
  const folder = fs.mkdtempSync(path.resolve('work/audit-tests/state-'));
  const store = await Store.open(folder);
  t.after(() => {
    store.db.close();
    fs.rmSync(folder, { recursive: true, force: true });
  });
  const svc = new Service(store, {}),
    persist = store.persist.bind(store);
  store.persist = () => {
    throw Error('模拟落盘失败');
  };
  assert.throws(
    () =>
      atomic(svc, () => {
        svc.s.reviews.push({ id: 'half' });
        svc.s.profile.name = '半成品';
      }),
    /失败/,
  );
  assert.equal(svc.s.reviews.length, 0);
  store.persist = persist;
  const key = store.reserve('后续费用', 0.001);
  store.settle(key, 0.001);
  const reopened = await Store.open(folder);
  assert.equal(reopened.state.reviews.length, 0);
  assert.notEqual(reopened.state.profile.name, '半成品');
  reopened.db.close();
  atomic(svc, () => {
    svc.s.reviews.push({ id: 'complete' });
  });
  assert.equal(svc.s.audit.at(-1).outcome, 'applied');
});
