const { id, clean } = require('../core.cjs');
const { validate } = require('./instructions.cjs');
const { atomic } = require('./deliveries.cjs');
function requireBot(service, p) {
  const bot = service.requireItem('bots', p.id);
  if (p.baseVersion !== bot.spec.version || p.revision !== bot.revision)
    throw Error('员工说明书已变化，请重新查看后确认');
  return bot;
}
function save(service, p) {
  const old = p.id ? requireBot(service, p) : null;
  if (
    old &&
    ((old.status !== 'draft' && old.status !== 'paused') ||
      service.controllers.has(`bot:${old.id}`))
  )
    throw Error('请先暂停并等待本轮结束后修改说明书');
  const spec = structuredClone(p.spec || {});
  spec.version = old ? old.spec.version + 1 : 1;
  const name = clean(p.name, 100),
    kind = p.kind;
  const result = validate(spec, { state: service.s, name, kind });
  if (!result.ok) throw Error(result.errors.map((x) => `${x.code}: ${x.message}`).join('；'));
  return atomic(service, () => {
    const bot = {
      ...old,
      id: old?.id || 'bot_' + id(),
      name,
      kind,
      mission: clean(p.mission, 2000),
      spec,
      status: 'draft',
      revision: id(),
      restoreNeedsApproval: true,
      salary: old?.salary || 0,
      createdAt: old?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      stats: old?.stats || { runs: 0, accepted: 0, rejected: 0 },
      run: old?.run || null,
    };
    if (old) service.s.bots.splice(service.s.bots.indexOf(old), 1, bot);
    else service.s.bots.push(bot);
    return structuredClone(bot);
  });
}
function approve(service, p) {
  service.store.syncMonth?.();
  const bot = requireBot(service, p);
  if (!['read', 'propose'].includes(p.permissions))
    throw Error('E_PERM_WRITE_DISABLED: 本期只能授予只读或提议');
  if (typeof p.salary !== 'number' || !Number.isFinite(p.salary) || p.salary < 0 || p.salary > 50)
    throw Error('月薪金额无效');
  const previous = service.s.reviews.find((x) => x.token === `approve:${bot.id}:${bot.revision}`);
  if (previous) {
    if (
      previous.result.permissions !== p.permissions ||
      previous.result.salary !== p.salary ||
      previous.result.takeover !== !!p.takeover
    )
      throw Error('本版本签权结果已确定，不能改写');
    return structuredClone(previous.result);
  }
  if (!['draft', 'paused'].includes(bot.status)) throw Error('当前员工状态不能重复签权');
  if (
    service.controllers.has(`bot:${bot.id}`) ||
    (bot.legacySource === 'morning-news' && service.controllers.has('morning-news'))
  )
    throw Error('请等待当前晨报或员工运行结束后签权');
  if (bot.legacySource === 'morning-news' && p.permissions === 'propose' && !p.takeover)
    throw Error('需确认由该员工接管原晨报，避免双流水线重复运行');
  const key = `bot:${bot.id}`,
    old = service.s.org.wallets[key] || 0,
    available = (Math.round(service.s.org.wallets.pool * 1e6) + Math.round(old * 1e6)) / 1e6;
  const result = validate(bot.spec, {
    state: service.s,
    name: bot.name,
    kind: bot.kind,
    botId: bot.id,
    phase: 'activate',
    salary: p.salary,
    available,
  });
  if (!result.ok) throw Error(result.errors.map((x) => `${x.code}: ${x.message}`).join('；'));
  return atomic(service, () => {
    service.s.org.wallets.pool = (Math.round(available * 1e6) - Math.round(p.salary * 1e6)) / 1e6;
    service.s.org.wallets[key] = Math.round(p.salary * 1e6) / 1e6;
    service.s.org.carryOver[key] = Math.min(service.s.org.carryOver[key] || 0, p.salary);
    service.s.org.version++;
    bot.permissions = p.permissions;
    bot.salary = service.s.org.wallets[key];
    bot.approvedVersion = bot.spec.version;
    bot.approvedRevision = bot.revision;
    bot.restoreNeedsApproval = false;
    bot.status = bot.spec.probation?.enabled ? 'probation' : 'active';
    bot.probation = {
      startedAt: new Date().toISOString(),
      days: bot.spec.probation?.days || 3,
      marks: [],
    };
    if (bot.legacySource === 'morning-news' && p.takeover) {
      bot.takeoverAt = new Date().toISOString();
      bot.takeoverDay = service.s.newsMeta.morningReport?.day || '';
    }
    const result = {
      botId: bot.id,
      status: bot.status,
      permissions: bot.permissions,
      salary: bot.salary,
      takeover: !!p.takeover,
    };
    service.s.reviews.push({
      id: id(),
      targetId: `bot:${bot.id}`,
      targetVersion: bot.spec.version,
      token: `approve:${bot.id}:${bot.revision}`,
      decision: 'approve',
      result,
      createdAt: new Date().toISOString(),
    });
    return structuredClone(result);
  });
}
function trialAdvice(bot, state, now = new Date()) {
  const ids = new Set(
    state.deliveries
      .filter(
        (x) =>
          x.botId === bot.id &&
          x.specVersion === bot.spec.version &&
          Date.parse(x.createdAt) >= Date.parse(bot.probation?.startedAt),
      )
      .map((x) => x.id),
  );
  const reviews = state.reviews.filter(
    (x) => ids.has(x.targetId) && ['accept', 'reject'].includes(x.decision),
  );
  const accepted = reviews.filter((x) => x.decision === 'accept').length,
    samples = reviews.length,
    rate = samples ? accepted / samples : null;
  const elapsed = Number(now) - Date.parse(bot.probation?.startedAt),
    days = bot.spec.probation?.days || 3,
    min = bot.spec.probation?.minAcceptRate ?? 0.6;
  const ready = elapsed >= days * 86400000 && samples >= 3 && rate >= min;
  return {
    samples,
    accepted,
    rate,
    ready,
    message:
      samples < 3
        ? '样本不足，至少需要3份已评价产出'
        : elapsed < days * 86400000
          ? '试岗时间尚未结束'
          : ready
            ? '可考虑转正，由本人决定'
            : '采纳率未达到说明书标准，建议调整说明书',
  };
}
function transition(service, p, action) {
  const bot = requireBot(service, p);
  if (action === 'pause') {
    if (!['active', 'probation'].includes(bot.status)) throw Error('只有在编员工可以暂停');
    const result = atomic(service, () => {
      bot.resumeStatus = bot.status;
      bot.status = 'paused';
      bot.archivedAt = new Date().toISOString();
      return { botId: bot.id, status: bot.status };
    });
    service.controllers.get(`bot:${bot.id}`)?.abort('paused');
    return result;
  }
  if (action === 'resume') {
    if (
      bot.status !== 'paused' ||
      bot.restoreNeedsApproval ||
      bot.approvedVersion !== bot.spec.version ||
      bot.approvedRevision !== bot.revision
    )
      throw Error('需重新签权后才能复职');
    return atomic(service, () => {
      bot.status = bot.resumeStatus === 'probation' ? 'probation' : 'active';
      return { botId: bot.id, status: bot.status };
    });
  }
  if (action === 'promote') {
    if (bot.status !== 'probation' || !trialAdvice(bot, service.s).ready)
      throw Error('尚不满足转正条件');
    return atomic(service, () => {
      bot.status = 'active';
      return { botId: bot.id, status: 'active' };
    });
  }
  throw Error('未知状态转换');
}
module.exports = { save, approve, transition, trialAdvice };
