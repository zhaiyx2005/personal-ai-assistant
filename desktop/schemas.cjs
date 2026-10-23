const object = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const RULES = {
  秘书日报: { headline: 'string', show: 'strings', archive: 'strings' },
  预算方案: { wallets: 'object', unallocated: 'number', rationale: 'string' },
  员工草案: { questions: 'strings' },
  目标对话: { goal: 'object', questions: 'strings', explanation: 'string' },
  计划建议: { month: 'string', week: 'string', rationale: 'string', tasks: 'array' },
  每日任务建议: { tasks: 'array' },
  招聘岗位整理: { company: 'string', title: 'string' },
  岗位匹配: { summary: 'string', matches: 'array', gaps: 'strings', tasks: 'array' },
  招聘通知识别: { company: 'string', title: 'string', status: 'string', uncertainties: 'strings' },
  内容摘要: { summary: 'string', points: 'array', reason: 'string', uncertainties: 'strings' },
  视频知识点: { summary: 'string', points: 'array', reason: 'string', uncertainties: 'strings' },
  每日精选摘要: { items: 'array' },
  每日筛选: { items: 'array' },
  昨日新闻晨报: { items: 'array' },
  视频选择: { analyze: 'boolean', reason: 'string' },
  简历对照: { summary: 'string', changes: 'array', questions: 'strings', tasks: 'array' },
  项目岗位改进: { summary: 'string', strengths: 'strings', suggestions: 'array', tasks: 'array' },
  练习出题: { question: 'string', focus: 'string' },
  面试追问: { question: 'string', focus: 'string' },
  面试表现复盘: { summary: 'string', strengths: 'array', weaknesses: 'array', tasks: 'array' },
  学习方案: { knowledge: 'array', stages: 'array', days: 'array', assumptions: 'strings' },
  每日课程: { title: 'string', units: 'array', mixed: 'array', answers: 'array' },
  作业批改: { summary: 'string', checks: 'array', mastery: 'array', next: 'string' },
  教材检索: { candidates: 'array' },
};
const LIST_FIELDS = {
  points: ['text'],
  items: ['id'],
  checks: ['ref', 'verdict'],
  knowledge: ['topic'],
  stages: ['name', 'from', 'to'],
  days: ['date', 'task'],
  units: ['title'],
  answers: ['ref', 'body'],
  candidates: ['title'],
  mastery: ['knid', 'status'],
  changes: ['before', 'after', 'reason', 'evidence'],
  suggestions: ['path', 'problem', 'suggestion', 'evidence'],
  matches: ['requirement', 'evidence', 'status'],
  weaknesses: ['topic', 'evidence', 'suggestion'],
  tasks: ['title'],
};
function validateResult(kind, result) {
  if (!object(result)) throw Error('模型返回的JSON不是对象');
  for (const [field, type] of Object.entries(RULES[kind] || {})) {
    const value = result[field];
    const valid =
      type === 'array'
        ? Array.isArray(value)
        : type === 'strings'
          ? Array.isArray(value) && value.every((x) => typeof x === 'string')
          : type === 'object'
            ? object(value)
            : typeof value === type;
    if (!valid) throw Error(`模型返回字段 ${field} 格式不正确，本次用量已记录，可重试。`);
  }
  for (const [field, required] of Object.entries(LIST_FIELDS)) {
    if (!Array.isArray(result[field])) continue;
    for (const value of result[field]) {
      if (!object(value) || required.some((k) => typeof value[k] !== 'string'))
        throw Error(`模型返回的 ${field} 条目不完整，本次用量已记录，可重试。`);
    }
  }
  if (result.goal) {
    for (const key of ['title', 'current', 'outcome', 'deadline', 'monthly', 'weekly'])
      if (result.goal[key] !== undefined && typeof result.goal[key] !== 'string')
        throw Error(`目标字段 ${key} 格式不正确`);
  }
  return result;
}
module.exports = { validateResult };
