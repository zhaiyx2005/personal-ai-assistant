const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ACTIONS, assertAction, fromRenderer, effectOf } = require('../desktop/contracts.cjs');
const { currentExecution, withExecution } = require('../desktop/office/context.cjs');
const { Service } = require('../desktop/service.cjs');
const { freshState } = require('../desktop/core.cjs');

test('所有实际service/desktop action动态精确登记，副作用可同时为花钱和写入', () => {
  const text = ['service.cjs', 'main.cjs']
    .map((name) => fs.readFileSync(path.join(__dirname, '../desktop', name), 'utf8'))
    .join('\n');
  const names = [
    ...new Set([...text.matchAll(/case\s+['"]([^'"]+)['"]\s*:/g)].map((m) => m[1])),
  ].sort();
  assert.deepEqual(Object.keys(ACTIONS).sort(), names);
  for (const entry of Object.values(ACTIONS)) {
    assert.equal(typeof entry.botAllow, 'boolean');
    assert.equal(entry.botAllow && entry.neverBot, false);
    for (const key of ['reads', 'writes', 'spends', 'native'])
      assert.equal(typeof entry.effects[key], 'boolean');
  }
  assert.equal(effectOf('content.analyze').spends, true);
  assert.equal(effectOf('content.analyze').writes, true);
});
test('未知操作、缺少ID和错误类型均拒绝，不默默降低校验', () => {
  for (const name of ['unknown', '__proto__', 'constructor'])
    assert.throws(() => assertAction(name, {}), /未知操作/);
  assert.throws(() => assertAction('learn.files', {}), /参数/);
  assert.throws(() => assertAction('content.analyze', { id: 8 }), /类型/);
  assert.throws(() => assertAction('brief.refresh', { force: 'yes' }), /类型/);
  assert.throws(() => assertAction('snapshot', null), /参数/);
  assert.doesNotThrow(() => assertAction('job.search', {}));
});
test('IPC不能注入actor/wallet，分发始终在独立boss作用域且不串回原员工', async () => {
  const expected = { mainFrame: {} };
  const event = { sender: expected, senderFrame: expected.mainFrame };
  await withExecution({ actor: 'bot', botId: 'a', runId: 'run' }, async () => {
    const result = await fromRenderer(
      event,
      expected,
      'job.search',
      { __actor: 'a', actor: 'bot', wallet: 'bot:a', query: 'Python' },
      async (name, p) => {
        await Promise.resolve();
        assert.equal(currentExecution().actor, 'boss');
        assert.deepEqual(p, { query: 'Python' });
        return name;
      },
    );
    assert.equal(result, 'job.search');
    assert.equal(currentExecution().actor, 'bot');
  });
});
test('拒绝错误sender与子frame，原生操作同样不向员工开放', () => {
  const expected = { mainFrame: {} };
  assert.throws(
    () =>
      fromRenderer(
        { sender: {}, senderFrame: expected.mainFrame },
        expected,
        'system.info',
        {},
        () => assert.fail('不应分发'),
      ),
    /来源/,
  );
  assert.throws(
    () =>
      fromRenderer({ sender: expected, senderFrame: {} }, expected, 'system.info', {}, () =>
        assert.fail('不应分发'),
      ),
    /来源/,
  );
  withExecution({ actor: 'bot', botId: 'a' }, () => {
    for (const name of [
      'storage.choose',
      'data.export',
      'task.confirm',
      'settings.save',
      'file.document',
      'content.import',
      'morning.refresh',
    ])
      assert.throws(() => assertAction(name, {}), /员工|参数/);
  });
});
test('现有Service业务通过校验壳仍可用，未知调用不会改变状态', async () => {
  const state = freshState();
  const store = { state, save: () => {}, view: () => ({ state }), setBudget: () => {} };
  const svc = new Service(store, {});
  await svc.action('task.add', { title: '保留已有业务', minutes: 20 });
  assert.equal(state.tasks.length, 1);
  assert.equal(state.tasks[0].title, '保留已有业务');
  await assert.rejects(svc.action('not.real', {}), /未知操作/);
  assert.equal(state.tasks.length, 1);
});
