const test = require('node:test');
const assert = require('node:assert/strict');
const { freshState } = require('../desktop/core.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
const { Gate } = require('../desktop/office/gate.cjs');
const { currentExecution, resolveExecution } = require('../desktop/office/context.cjs');
const { assertAction, effectOf } = require('../desktop/contracts.cjs');
function fixture() {
  const s = freshState();
  s.bots = ['a', 'b'].map((id) => ({
    ...migratedNewsBot(s.settings),
    id,
    status: 'active',
    permissions: 'propose',
    run: { id: 'r' + id, status: 'running', specVersion: 1 },
  }));
  s.org.wallets.pool -= 6;
  s.org.wallets['bot:a'] = 3;
  s.org.wallets['bot:b'] = 3;
  return { s, gate: new Gate({ s, store: { save() {} } }) };
}
test('员工交错await身份隔离，不能调用确认/业务写入或接管另一身份', async () => {
  const { s, gate } = fixture();
  await Promise.all(
    s.bots.map((b) =>
      gate.runAs(b.id, b.run, async () => {
        await new Promise((r) => setTimeout(r, b.id === 'a' ? 10 : 1));
        assert.equal(currentExecution().botId, b.id);
        assert.equal(resolveExecution(s).wallet, 'bot:' + b.id);
        assert.throws(() => gate.assertCan('task.confirm', effectOf('task.confirm')), /不允许/);
        assert.throws(() => assertAction('task.confirm', {}), /不允许/);
        assert.throws(() => gate.runAs('b', s.bots[1].run, () => {}), /身份/);
      }),
    ),
  );
});
test('只读员工不能付费，运行中暂停/改版本及延后回调均失效', async () => {
  const { s, gate } = fixture();
  const bot = s.bots[0];
  let later;
  await gate.runAs(bot.id, bot.run, async () => {
    later = () => gate.call('ai.search', () => assert.fail('过期请求'));
    bot.permissions = 'read';
    assert.throws(() => gate.assertCan('ai.search'), /不允许/);
    assert.doesNotThrow(() => gate.assertCan('state.read'));
    bot.status = 'paused';
    assert.throws(() => resolveExecution(s), /暂停/);
    bot.status = 'active';
    bot.spec.version = 2;
    assert.throws(() => gate.assertCan('state.read'), /版本/);
    bot.spec.version = 1;
  });
  // Bound AsyncLocalStorage callback keeps the original scope but lease has expired.
  assert.equal(currentExecution(), null);
  await assert.rejects(later(), /身份/);
});
test('运行结束后异步资源即使保留上下文也不能再次扣款', async () => {
  const { s, gate } = fixture();
  const bot = s.bots[0];
  let delayed;
  await gate.runAs(bot.id, bot.run, async () => {
    delayed = require('node:async_hooks').AsyncLocalStorage.bind(() => resolveExecution(s));
  });
  assert.throws(delayed, /作用域已结束/);
});
