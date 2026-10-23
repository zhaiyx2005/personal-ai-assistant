const test = require('node:test');
const assert = require('node:assert/strict');
const { freshState } = require('../desktop/core.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
const { ERRORS, validate, compile } = require('../desktop/office/instructions.cjs');
const fixture = () => {
  const state = freshState();
  const bot = migratedNewsBot(state.settings);
  return { state, bot };
};
test('说明书每条错误码均有拒绝样例，原型名称不能冒充kind', () => {
  const cases = {
    E_NAME: (s, c) => (c.name = ''),
    E_KIND: (s, c) => (c.kind = 'constructor'),
    E_VERSION: (s) => (s.version = 0),
    E_DUTY_EMPTY: (s) => (s.duties = []),
    E_TIME: (s) => (s.schedule.at = '25:00'),
    E_DAYS: (s) => {
      s.schedule.type = 'weekly';
      s.schedule.days = [];
    },
    E_SINCE: (s) => (s.inputs.sinceHours = 720),
    E_SOURCE: (s) => (s.inputs.sources = [{ type: 'rss', value: 'missing' }]),
    E_COUNT: (s) => (s.judgment.count = 21),
    E_SCHEMA: (s) => (s.output.schema = 'staff.draft.v1'),
    E_PERM: (s) => (s.permissionsRequest = 'write'),
    E_BUDGET: (s) => (s.budget.perRun = 2),
    E_BUDGET_TOTAL: (s, c) => {
      c.phase = 'activate';
      c.salary = 3;
      c.available = 0;
    },
    E_PROBATION: (s) => (s.probation.days = 0),
  };
  assert.deepEqual(Object.keys(cases).sort(), Object.keys(ERRORS).sort());
  for (const [code, mutate] of Object.entries(cases)) {
    const { state, bot } = fixture();
    const ctx = { state, name: bot.name, kind: bot.kind };
    mutate(bot.spec, ctx);
    assert(
      validate(bot.spec, ctx).errors.some((x) => x.code === code),
      code,
    );
  }
});
test('草案不用提前发薪，激活与运行检查实际额度；编译隔离结构约束', () => {
  const { state, bot } = fixture();
  const ctx = { state, name: bot.name, kind: bot.kind, botId: bot.id };
  assert.equal(validate(bot.spec, ctx).ok, true);
  assert.equal(validate(bot.spec, { ...ctx, phase: 'run' }).ok, false);
  assert.equal(validate(bot.spec, { ...ctx, phase: 'activate', salary: 3, available: 8 }).ok, true);
  bot.spec.schedule.at = '07:00';
  const out = compile(bot.spec);
  for (const value of ['07:00', 'sinceHours', 'perRun', 'news.items.v1'])
    assert(!out.judgment.text.includes(value));
  assert.equal(out.constraint.due.at, '07:00');
});
