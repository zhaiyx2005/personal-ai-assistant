const { AsyncLocalStorage } = require('node:async_hooks');
const storage = new AsyncLocalStorage();
const currentExecution = () => storage.getStore() || null;
function withExecution(context, fn) {
  return storage.run(Object.freeze({ ...context }), fn);
}
function resolveExecution(state, explicit = {}) {
  const scope = currentExecution();
  if (
    scope &&
    Object.keys(explicit).some((k) => ['actor', 'wallet', 'botId', 'runId', 'perRun'].includes(k))
  )
    throw Error('不能覆盖当前执行身份');
  const ctx = scope || explicit;
  ctx.assertLive?.();
  if (ctx.actor && !['boss', 'bot', 'trainer', 'finance', 'secretary'].includes(ctx.actor))
    throw Error('未知执行身份，不能回退为boss');
  if (ctx.runId && (!Number.isFinite(ctx.perRun) || ctx.perRun < 0 || ctx.perRun > 1) && !ctx.botId)
    throw Error('运行预算无效');
  const botId = ctx.botId || '';
  if (botId || ctx.actor === 'bot') {
    const bot = state.bots.find((b) => b.id === botId);
    if (
      !bot ||
      !['active', 'probation'].includes(bot.status) ||
      bot.restoreNeedsApproval ||
      bot.permissions !== 'propose'
    )
      throw Error('员工未获提议权限或已暂停');
    if (!ctx.runId || typeof ctx.runId !== 'string') throw Error('员工运行缺少runId');
    if (ctx.wallet && ctx.wallet !== `bot:${botId}`) throw Error('执行身份与钱包不一致');
    const live = bot.spec?.budget?.perRun;
    const limit = ctx.perRun === undefined ? live : Math.min(ctx.perRun, live);
    if (!Number.isFinite(limit) || limit < 0 || limit > 1) throw Error('员工单轮预算无效');
    return { actor: 'bot', wallet: `bot:${botId}`, botId, runId: ctx.runId, perRun: limit };
  }
  const wallet =
    ctx.wallet || (['trainer', 'finance', 'secretary'].includes(ctx.actor) ? ctx.actor : 'boss');
  if (!['boss', 'trainer', 'finance', 'secretary'].includes(wallet))
    throw Error('钱包未配置或不允许直接消费');
  return {
    actor: ctx.actor || 'boss',
    wallet,
    botId: '',
    runId: ctx.runId || '',
    perRun: ctx.perRun,
  };
}
module.exports = { currentExecution, withExecution, resolveExecution };
