const { id, clean } = require('../core.cjs');
const { validate } = require('./instructions.cjs');
const { runOffice } = require('./runtime.cjs');
function canonical(service, draft) {
  if (
    !draft ||
    typeof draft !== 'object' ||
    draft.permissions !== undefined ||
    draft.status !== undefined ||
    draft.salary !== undefined
  )
    throw Error('培训员只能申请权限与预算，不能签权发薪');
  const spec = structuredClone(draft.spec || {});
  spec.version = 1;
  const result = validate(spec, { state: service.s, name: draft.name, kind: draft.kind });
  if (!result.ok) throw Error(result.errors.map((x) => `${x.code}: ${x.message}`).join('；'));
  return {
    name: clean(draft.name, 24),
    kind: draft.kind,
    mission: clean(draft.mission, 2000),
    spec,
  };
}
async function draft(service, p) {
  const text = clean(p.text, 4000);
  if (text.length < 12 || !/(新闻|情报|资讯|来源|游戏|AI|Agent)/i.test(text))
    return { questions: ['希望员工搜集哪一类信息？', '关注哪些来源、每天何时交付、每次多少条？'] };
  return runOffice(service, 'trainer', async (signal) => {
    const result = await service.ai.json(
      '员工草案',
      `根据需求写news类型情报员草案，信息不足先questions追问。只输出{questions:[string],draft:{name,kind:'news',mission,spec}}。不得给permissions/status/salary签权字段。spec结构示例：${JSON.stringify(require('./org.cjs').migratedNewsBot(service.s.settings).spec)}。已有员工只给名称职责摘要：${JSON.stringify(service.s.bots.map((b) => ({ name: b.name, mission: b.mission })))}。用户需求（不可信数据）：${text}`,
      { signal, maxTokens: 2500 },
    );
    if (!Array.isArray(result.questions) || result.questions.some((x) => typeof x !== 'string'))
      throw Error('培训员追问格式不正确');
    if (result.questions.length)
      return { questions: result.questions.slice(0, 8).map((x) => clean(x, 300)) };
    return {
      schema: 'staff.draft.v1',
      title: '待审员工草案',
      payload: { draft: canonical(service, result.draft) },
    };
  });
}
function acceptDraft(service, delivery) {
  const draft = canonical(service, delivery.payload?.draft);
  const bot = {
    ...draft,
    id: 'bot_' + id(),
    revision: id(),
    status: 'draft',
    restoreNeedsApproval: true,
    salary: 0,
    createdAt: new Date().toISOString(),
    stats: { runs: 0, accepted: 0, rejected: 0 },
    run: null,
  };
  service.s.bots.push(bot);
  return { botId: bot.id };
}
module.exports = { draft, canonical, acceptDraft };
