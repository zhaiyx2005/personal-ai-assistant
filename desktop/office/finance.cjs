const { clean } = require('../core.cjs');
const { runOffice } = require('./runtime.cjs');
const { billingMonth } = require('./org.cjs');
const micros = (n) => Math.round(n * 1e6);
function validatePlan(service, p, model = false) {
  service.store.syncMonth?.();
  const org = service.s.org,
    allowed = new Set([...Object.keys(org.wallets), ...service.s.bots.map((b) => 'bot:' + b.id)]);
  if (
    !p ||
    !p.wallets ||
    Array.isArray(p.wallets) ||
    typeof p.wallets !== 'object' ||
    Object.keys(p.wallets).some((k) => !allowed.has(k))
  )
    throw Error('预算方案含未知钱包');
  const wallets = Object.fromEntries([...allowed].map((k) => [k, p.wallets[k] ?? 0]));
  if (
    [...Object.values(wallets), p.unallocated].some(
      (n) => typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 50,
    )
  )
    throw Error('预算方案金额无效');
  if (
    Object.values(wallets).reduce((sum, n) => sum + micros(n), micros(p.unallocated)) !==
    micros(org.budgetTotal)
  )
    throw Error('预算分配合计必须等于月总额（包含专员池和未分配）');
  if (
    model &&
    ['trainer', 'finance', 'secretary'].some((k) => micros(wallets[k]) !== micros(org.wallets[k]))
  )
    throw Error('财政员不能调整骨干钱包，请由本人手动提出方案');
  return {
    wallets,
    unallocated: p.unallocated,
    budgetTotal: org.budgetTotal,
    baseVersion: org.version,
    month: billingMonth(),
    rationale: clean(p.rationale, 2000),
  };
}
async function plan(service, p) {
  return runOffice(
    service,
    'finance',
    async (signal) => {
      const proposal = p.wallets
        ? p
        : await service.ai.json(
            '预算方案',
            `生成本月预算建议，不能提高总额、不能改trainer/finance/secretary钱包。返回JSON {wallets:{钱包键:number},unallocated:number,rationale:string}。合计须等于budgetTotal。当前${JSON.stringify(service.s.org)}，员工${JSON.stringify(service.s.bots.map((b) => ({ id: b.id, name: b.name, stats: b.stats })))}；用户偏好${clean(p.text, 2000)}`,
            { signal, maxTokens: 1800 },
          );
      return {
        schema: 'salary.plan.v1',
        title: '待确认月度预算方案',
        payload: validatePlan(service, proposal, !p.wallets),
      };
    },
    { perRun: 0.2 },
  );
}
function acceptPlan(service, d) {
  service.store.syncMonth?.();
  const p = d.payload,
    org = service.s.org;
  if (
    p.baseVersion !== org.version ||
    p.month !== billingMonth() ||
    p.budgetTotal !== org.budgetTotal
  )
    throw Error('预算或月份已变化，请重新生成方案');
  const valid = validatePlan(service, p);
  org.wallets = valid.wallets;
  org.unallocated = valid.unallocated;
  org.version++;
  for (const key of Object.keys(org.carryOver))
    org.carryOver[key] = Math.min(org.carryOver[key], org.wallets[key] || 0);
  for (const bot of service.s.bots) bot.salary = org.wallets['bot:' + bot.id] || 0;
  return { allocated: true, orgVersion: org.version };
}
async function overtime(service, p) {
  service.store.syncMonth?.();
  const bot = service.requireItem('bots', p.botId),
    month = billingMonth();
  if (!['active', 'probation'].includes(bot.status) || bot.restoreNeedsApproval)
    throw Error('只有已签权在编员工可以申请');
  if (typeof p.amount !== 'number' || !Number.isFinite(p.amount) || p.amount <= 0)
    throw Error('加班额度需大于0');
  const requests = service.s.deliveries.filter(
    (d) => d.schema === 'overtime.v1' && d.payload.month === month && d.payload.botId === bot.id,
  );
  if (requests.length >= 2) throw Error('同一员工每月最多申请2次加班额度');
  const reserve = service.s.org.wallets.reserve;
  if (reserve <= 0) throw Error('备用金耗尽，本月不再批准临时用钱');
  if (micros(p.amount) > Math.floor(micros(reserve) * 0.3))
    throw Error('单次加班额度不能超过当前备用金的30%');
  return runOffice(
    service,
    'finance',
    async () => ({
      schema: 'overtime.v1',
      title: `${bot.name} · 加班额度申请`,
      payload: {
        botId: bot.id,
        revision: bot.revision,
        specVersion: bot.spec.version,
        month,
        amount: micros(p.amount) / 1e6,
        reason: clean(p.reason, 2000),
        rationale: '符合单次额度上限；仍需本人批准，批准时再次核对备用金',
      },
    }),
    { perRun: 0 },
  );
}
function acceptOvertime(service, d) {
  service.store.syncMonth?.();
  const p = d.payload,
    bot = service.requireItem('bots', p.botId),
    reserve = service.s.org.wallets.reserve;
  if (reserve <= 0) throw Error('备用金耗尽，本月不再批准临时用钱');
  if (
    p.month !== billingMonth() ||
    bot.revision !== p.revision ||
    bot.spec.version !== p.specVersion ||
    !['active', 'probation'].includes(bot.status) ||
    bot.restoreNeedsApproval
  )
    throw Error('月份、员工状态或说明书已变化');
  if (
    typeof p.amount !== 'number' ||
    p.amount <= 0 ||
    !Number.isFinite(p.amount) ||
    micros(p.amount) > Math.floor(micros(reserve) * 0.3)
  )
    throw Error('批准时额度超过当前备用金的30%');
  const prior = service.s.deliveries.filter(
    (x) =>
      x.schema === 'overtime.v1' &&
      x.payload.botId === bot.id &&
      x.payload.month === p.month &&
      x.status === 'accepted',
  );
  if (prior.length >= 2) throw Error('本月已达到2次加班批准上限');
  const key = 'bot:' + bot.id;
  service.s.org.wallets.reserve = (micros(reserve) - micros(p.amount)) / 1e6;
  service.s.org.wallets[key] = (micros(service.s.org.wallets[key] || 0) + micros(p.amount)) / 1e6;
  bot.salary = service.s.org.wallets[key];
  service.s.org.version++;
  return { botId: bot.id, amount: p.amount };
}
module.exports = { validatePlan, plan, acceptPlan, overtime, acceptOvertime };
