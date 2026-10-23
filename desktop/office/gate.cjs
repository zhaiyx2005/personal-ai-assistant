const { record } = require('./audit.cjs');
const { currentExecution, withExecution } = require('./context.cjs');
const { validate } = require('./instructions.cjs');
const TOOLS = Object.freeze({
  'state.read': Object.freeze({ reads: true, writes: false, spends: false, native: false }),
  'sources.rss': Object.freeze({ reads: true, writes: false, spends: false, native: false }),
  'ai.search': Object.freeze({ reads: true, writes: false, spends: true, native: false }),
  'ai.json': Object.freeze({ reads: true, writes: false, spends: true, native: false }),
});
class Gate {
  constructor(service) {
    this.service = service;
  }
  runAs(botId, run, fn) {
    if (currentExecution()?.actor && currentExecution().actor !== 'boss')
      throw Error('员工不能接管另一员工身份');
    const bot = this.service.s.bots.find((b) => b.id === botId);
    const version = bot?.spec?.version;
    const lease = { active: true };
    const assertLive = () => {
      if (
        !lease.active ||
        !bot ||
        !this.service.s.bots.includes(bot) ||
        !['active', 'probation'].includes(bot.status) ||
        bot.restoreNeedsApproval ||
        !['read', 'propose'].includes(bot.permissions)
      )
        throw Error('员工已暂停、未签权或执行作用域已结束');
      if (
        bot.run !== run ||
        run.status !== 'running' ||
        bot.spec.version !== version ||
        run.specVersion !== version
      )
        throw Error('运行版本或状态已变化');
      const result = validate(bot.spec, {
        state: this.service.s,
        name: bot.name,
        kind: bot.kind,
        botId,
        phase: bot.permissions === 'propose' ? 'run' : 'activate',
      });
      if (!result.ok) throw Error(result.errors.map((x) => x.message).join('；'));
    };
    assertLive();
    return withExecution(
      {
        actor: 'bot',
        botId,
        runId: run.id,
        perRun: bot.spec.budget.perRun,
        specVersion: version,
        assertLive,
      },
      async () => {
        try {
          return await fn();
        } finally {
          lease.active = false;
        }
      },
    );
  }
  assertCan(name, contract = TOOLS[name]) {
    const ctx = currentExecution();
    if (!ctx || ctx.actor !== 'bot' || !contract) throw Error('未登记的员工工具或缺少执行身份');
    ctx.assertLive?.();
    const bot = this.service.s.bots.find((b) => b.id === ctx.botId);
    if (
      contract.neverBot ||
      contract.native ||
      contract.writes ||
      (contract.spends && bot?.permissions !== 'propose')
    )
      throw Error('该操作不允许由员工执行');
    return ctx;
  }
  async call(name, fn) {
    let outcome = 'denied-or-failed';
    try {
      this.assertCan(name);
      const value = await fn();
      outcome = 'complete';
      return value;
    } finally {
      record(this.service, name, outcome);
      this.service.store.save();
    }
  }
}
module.exports = { Gate, TOOLS };
