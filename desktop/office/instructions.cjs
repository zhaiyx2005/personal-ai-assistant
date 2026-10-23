const registry = require('../../shared/office-registry.json');
const ERRORS = Object.freeze({
  E_NAME: '员工名字需 1–24 字',
  E_KIND: '暂不支持这类员工',
  E_DUTY_EMPTY: '至少要写一条职责',
  E_TIME: '时间格式应为 HH:mm，且需有效调度方式',
  E_DAYS: '每周任务需选择有效星期',
  E_SINCE: '回溯时长限 1–168 小时',
  E_SOURCE: '来源不存在、未启用或格式不正确',
  E_COUNT: '条数限 1–20，候选数限 1–60',
  E_SCHEMA: '输出格式无对应渲染器或员工类型不匹配',
  E_PERM: '员工权限只能申请只读或提议',
  E_BUDGET: '单轮上限不能超过月薪且最多1元，运行时须有已分配额度',
  E_BUDGET_TOTAL: '专员配额池不够分',
  E_VERSION: '说明书版本必须为正整数',
  E_PROBATION: '试岗天数需1–30，采纳率需0–1',
});
const finite = (value, min, max) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const integer = (value, min, max) => Number.isInteger(value) && finite(value, min, max);
function validate(spec, ctx = {}) {
  const errors = [];
  const add = (code, field) => errors.push({ code, field, message: ERRORS[code] });
  const s = spec && typeof spec === 'object' && !Array.isArray(spec) ? spec : {};
  const name = ctx.name;
  if (typeof name !== 'string' || !name.trim() || name.length > 24) add('E_NAME', 'name');
  const kind = registry.kinds[ctx.kind];
  if (!Object.hasOwn(registry.kinds, ctx.kind || '')) add('E_KIND', 'kind');
  if (!integer(s.version, 1, 1000000)) add('E_VERSION', 'version');
  if (
    !Array.isArray(s.duties) ||
    !s.duties.length ||
    s.duties.length > 20 ||
    s.duties.some((x) => !x || typeof x.text !== 'string' || !x.text.trim() || x.text.length > 2000)
  )
    add('E_DUTY_EMPTY', 'duties');
  const schedule = s.schedule || {};
  if (
    !['daily', 'weekly', 'manual'].includes(schedule.type) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.at || '') ||
    !integer(schedule.graceMinutes, 0, 1440)
  )
    add('E_TIME', 'schedule');
  if (
    schedule.type === 'weekly' &&
    (!Array.isArray(schedule.days) ||
      !schedule.days.length ||
      schedule.days.some((d) => !integer(d, 1, 7)))
  )
    add('E_DAYS', 'schedule.days');
  const inputs = s.inputs || {};
  if (!integer(inputs.sinceHours, 1, 168)) add('E_SINCE', 'inputs.sinceHours');
  if (
    !Array.isArray(inputs.sources) ||
    !inputs.sources.length ||
    inputs.sources.length > 6 ||
    inputs.sources.some(
      (x) =>
        !x ||
        !['search', 'rss'].includes(x.type) ||
        typeof x.value !== 'string' ||
        !x.value.trim() ||
        x.value.length > 128 ||
        (x.type === 'rss' &&
          !(ctx.state?.newsSources || []).some(
            (source) => source.id === x.value && source.enabled !== false,
          )),
    )
  )
    add('E_SOURCE', 'inputs.sources');
  if (!integer(s.judgment?.count, 1, 20) || !integer(inputs.maxCandidates, 1, 60))
    add('E_COUNT', 'judgment.count');
  if (
    !registry.schemas.includes(s.output?.schema) ||
    !kind?.schemas?.includes(s.output?.schema) ||
    s.output?.channel !== 'inbox'
  )
    add('E_SCHEMA', 'output.schema');
  if (!['read', 'propose'].includes(s.permissionsRequest)) add('E_PERM', 'permissionsRequest');
  const budget = s.budget || {};
  const phase = ctx.phase || 'draft';
  const salary = ctx.salary ?? ctx.state?.org?.wallets?.[`bot:${ctx.botId}`] ?? 0;
  if (
    !finite(budget.monthly, 0, 50) ||
    !finite(budget.perRun, 0, 1) ||
    budget.perRun > budget.monthly ||
    (phase !== 'draft' && budget.monthly > salary + 1e-6) ||
    (phase === 'run' && (!(budget.perRun > 0) || !(salary > 0)))
  )
    add('E_BUDGET', 'budget');
  if (phase === 'activate' && Number.isFinite(ctx.available) && salary > ctx.available + 1e-6)
    add('E_BUDGET_TOTAL', 'budget.monthly');
  if (
    s.probation &&
    (typeof s.probation.enabled !== 'boolean' ||
      !integer(s.probation.days, 1, 30) ||
      !finite(s.probation.minAcceptRate, 0, 1))
  )
    add('E_PROBATION', 'probation');
  return { ok: errors.length === 0, errors };
}
function compile(spec) {
  const s = structuredClone(spec);
  // Only editorial intent enters judgment; clock, funds, sources, schema remain code-owned.
  const prose = (value) =>
    String(value || '')
      .replace(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/g, '')
      .replace(/sinceHours|perRun/g, '');
  return {
    constraint: {
      due: s.schedule,
      sinceHours: s.inputs.sinceHours,
      limit: {
        candidates: s.inputs.maxCandidates,
        items: s.judgment.count,
        perRun: s.budget.perRun,
      },
      sources: s.inputs.sources,
      schema: s.output.schema,
      probation: s.probation,
    },
    judgment: {
      text: `职责：${s.duties.map((x) => prose(x.text)).join('；')}\n判断标准：${(s.judgment.criteria || []).map(prose).join('；')}\n排除：${(s.judgment.exclude || []).map(prose).join('；')}\n语气：${prose(s.judgment.tone)}`,
    },
  };
}
module.exports = { ERRORS, validate, compile, registry };
