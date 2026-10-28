const { retainedBudget, reconcile } = require('./office/restore.cjs');
const { validateSubject, materialPath } = require('./learning-paths.cjs');
const nodePath = require('node:path');
const { randomUUID } = require('node:crypto');
const {
  freshOrg,
  legacyOrg,
  mergeOrg,
  migratedNewsBot,
  billingMonth,
} = require('./office/org.cjs');
const id = () => randomUUID();
const day = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const bounded = (value, min, max, fallback) =>
  Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback;
const clean = (s, max = 10000) =>
  String(s ?? '')
    .slice(0, max)
    .trim();
const SCHEMA_VERSION = 4;
function freshState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    org: freshOrg(),
    bots: [],
    deliveries: [],
    reviews: [],
    audit: [],
    settings: {
      theme: 'dark',
      dailyMinutes: 360,
      monthlyBudget: 22,
      urgentDays: 3,
      briefCount: 12,
      videoCount: 3,
      exploreCount: 2,
      autoRefresh: true,
      morningNewsEnabled: true,
      morningNewsAutoStart: true,
      morningNewsCount: 8,
      morningNewsTopics: ['国内重要新闻', '国际重要新闻', 'AI与软件', '游戏行业'],
      model: 'deepseek-flash',
      inputPrice: 2,
      outputPrice: 8,
      toolPrice: 0.005,
      asrModel: 'onnx-community/whisper-base',
      asrMirror: 'https://huggingface.co',
      blockedTopics: [],
      blockedDomains: [],
      followedKeywords: ['AI Agent', '软件工程', '游戏开发'],
      lastDay: '',
    },
    profile: {
      name: '翟宇翔',
      intro:
        '郑州大学软件工程本科，2027届，正在秋招。优先AI应用与Agent开发，接受Python后端、Java方向，城市不限。',
      interests: 'AI与软件、国内外新闻、游戏资讯/评测攻略/开发/行业、英语、Python、健身',
      jobDirection: 'AI应用 / Agent开发，Python后端、Java',
      cities: '不限',
    },
    tasks: [],
    assignments: [],
    goals: [],
    plans: [],
    jobs: [],
    events: [],
    contents: [],
    briefs: [],
    resumes: [],
    projects: [],
    practices: [],
    weaknesses: [],
    subjects: [],
    gaps: [
      { id: 'context', topic: '上下文工程', level: 'unknown', note: '' },
      { id: 'rag', topic: 'RAG 检索与切分', level: 'unknown', note: '' },
      { id: 'eval', topic: 'RAG / Agent 效果评估', level: 'unknown', note: '' },
      { id: 'orchestration', topic: 'Agent 编排', level: 'unknown', note: '' },
      { id: 'tools', topic: '工具调用与 MCP', level: 'unknown', note: '' },
      { id: 'observability', topic: 'Agent 可观测性', level: 'unknown', note: '' },
      { id: 'cost', topic: '推理成本与延迟优化', level: 'unknown', note: '' },
      { id: 'finetune', topic: '微调与蒸馏', level: 'unknown', note: '' },
      { id: 'engineering', topic: '工程规范与测试', level: 'unknown', note: '' },
      { id: 'deploy', topic: '部署与运维', level: 'unknown', note: '' },
    ],
    runs: [],
    news: [],
    newsMeta: { day: '', updatedAt: '', errors: [] },
    newsSources: [
      {
        id: 'cn-china',
        name: '中国新闻网 · 国内',
        url: 'https://www.chinanews.com.cn/rss/china.xml',
        region: '国内',
        enabled: true,
      },
      {
        id: 'cn-scroll',
        name: '中国新闻网 · 滚动',
        url: 'https://www.chinanews.com.cn/rss/scroll-news.xml',
        region: '国内',
        enabled: true,
      },
      {
        id: 'cn-world',
        name: '中国新闻网 · 国际',
        url: 'https://www.chinanews.com.cn/rss/world.xml',
        region: '国际',
        enabled: true,
      },
      {
        id: 'npr-world',
        name: 'NPR World（英文）',
        url: 'https://feeds.npr.org/1004/rss.xml',
        region: '国际',
        enabled: true,
      },
    ],
    sources: [
      {
        id: 'bbc',
        name: 'BBC 国际新闻',
        type: 'rss',
        url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
        category: '国内外',
        enabled: true,
      },
      {
        id: 'sspai',
        name: '少数派',
        type: 'rss',
        url: 'https://sspai.com/feed',
        category: '专业',
        enabled: true,
      },
      {
        id: 'gcores',
        name: '机核',
        type: 'rss',
        url: 'https://www.gcores.com/rss',
        category: '游戏',
        enabled: true,
      },
      {
        id: 'general',
        name: '国内外要闻',
        type: 'search',
        query: '国内 国际 重要新闻',
        category: '国内外',
        enabled: true,
      },
      {
        id: 'tech',
        name: 'AI 与软件',
        type: 'search',
        query: 'AI Agent Python 软件工程 最新进展',
        category: '专业',
        enabled: true,
      },
      {
        id: 'game',
        name: '游戏动态',
        type: 'search',
        query: '游戏 新作 评测 攻略 开发 行业',
        category: '游戏',
        enabled: true,
      },
      {
        id: 'following',
        name: '关注的关键词',
        type: 'search',
        query: 'AI Agent 软件工程',
        category: '探索',
        enabled: true,
      },
      {
        id: 'bilibili',
        name: 'B站',
        type: 'platform',
        domain: 'bilibili.com',
        url: 'https://www.bilibili.com',
        query: 'AI Agent Python 软件开发 教程',
        category: '学习',
        enabled: true,
      },
      {
        id: 'xiaohongshu',
        name: '小红书',
        type: 'platform',
        domain: 'xiaohongshu.com',
        url: 'https://www.xiaohongshu.com',
        query: '六级 学习 健身',
        category: '学习',
        enabled: true,
      },
      {
        id: 'douyin',
        name: '抖音',
        type: 'platform',
        domain: 'douyin.com',
        url: 'https://www.douyin.com',
        query: '软件开发 AI 运动',
        category: '学习',
        enabled: true,
      },
      {
        id: 'zhihu',
        name: '知乎',
        type: 'platform',
        domain: 'zhihu.com',
        url: 'https://www.zhihu.com',
        query: 'AI应用开发 求职 面试',
        category: '求职',
        enabled: true,
      },
    ],
  };
}
function migrateState(data) {
  const object = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  if (
    !object(data) ||
    !Number.isInteger(data.schemaVersion) ||
    data.schemaVersion < 1 ||
    data.schemaVersion > SCHEMA_VERSION ||
    !object(data.settings) ||
    !Array.isArray(data.tasks)
  )
    throw Error('本地数据格式不正确或版本不受支持');
  const defaults = freshState();
  const state = { ...defaults, ...data, schemaVersion: SCHEMA_VERSION };
  for (const [key, value] of Object.entries(defaults)) {
    if (!Array.isArray(value)) continue;
    if (data[key] === undefined) state[key] = value;
    else if (!Array.isArray(data[key])) throw Error(`本地数据 ${key} 格式不正确`);
  }
  state.settings = { ...defaults.settings, ...data.settings };
  state.settings = validateSettings(state.settings, state.settings);
  state.profile = { ...defaults.profile, ...(object(data.profile) ? data.profile : {}) };
  state.newsMeta = { ...defaults.newsMeta, ...(object(data.newsMeta) ? data.newsMeta : {}) };
  if (data.schemaVersion < 4) {
    // Older releases allowed 0..10; never lift the user's previous limit.
    state.settings.monthlyBudget = bounded(data.settings.monthlyBudget, 0, 10, 10);
    state.org = legacyOrg(state.settings.monthlyBudget);
    state.bots = [migratedNewsBot(state.settings)];
    state.deliveries = [];
    state.reviews = [];
    state.audit = [];
  } else {
    state.org = mergeOrg(
      data.org,
      state.bots.map((bot) => bot.id),
    );
  }
  return state;
}
function newTask(input) {
  const title = clean(input.title, 160);
  if (!title) throw Error('请填写任务名称');
  return {
    id: id(),
    title,
    minutes: Math.round(bounded(input.minutes, 1, 1440, 30)),
    important: input.important !== false,
    urgent: !!input.urgent,
    manualPriority: !!input.manualPriority,
    goalId: clean(input.goalId, 80),
    reason: clean(input.reason, 2000),
    due: validDay(input.due) ? input.due : '',
    origin: clean(input.origin || '手动', 100),
    state: 'candidate',
    createdAt: new Date().toISOString(),
  };
}
function validDay(s) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s || '') &&
    !Number.isNaN(Date.parse(s)) &&
    new Date(`${s}T12:00:00`).getDate() === Number(s.slice(-2))
  );
}
function rollover(s, today = day()) {
  if (s.settings.lastDay === today) return false;
  for (const a of s.assignments)
    if (a.date < today && ['planned', 'active'].includes(a.status)) {
      a.status = 'unfinished';
      const t = s.tasks.find((x) => x.id === a.taskId);
      if (!t || t.state === 'cancelled') continue;
      t.state = 'candidate';
      t.carryFrom = a.date;
      t.reason = `${a.date}未完成，已重新评估，等待你确认。${t.reason || ''}`.slice(0, 2000);
      if (!t.manualPriority && validDay(t.due))
        t.urgent = (Date.parse(t.due) - Date.parse(today)) / 86400000 <= s.settings.urgentDays;
    }
  s.settings.lastDay = today;
  return true;
}
function confirmTasks(s, ids, today = day()) {
  if (!Array.isArray(ids)) throw Error('请选择任务');
  for (const taskId of [...new Set(ids)]) {
    const t = s.tasks.find((t) => t.id === taskId);
    if (!t || t.state === 'cancelled') continue;
    const existing = s.assignments.find((a) => a.taskId === taskId && a.date === today);
    if (existing) {
      if (existing.status === 'cancelled') {
        existing.status = 'planned';
        t.state = 'planned';
      }
      continue;
    }
    s.assignments.push({
      id: id(),
      taskId,
      date: today,
      status: 'planned',
      createdAt: new Date().toISOString(),
      actualMinutes: null,
      note: '',
    });
    t.state = 'planned';
  }
}
function todayTasks(s, today = day()) {
  return s.assignments
    .filter((a) => a.date === today)
    .flatMap((a) => {
      const t = s.tasks.find((t) => t.id === a.taskId);
      return t
        ? [
            {
              ...t,
              assignmentId: a.id,
              status: a.status,
              actualMinutes: a.actualMinutes,
              note: a.note,
            },
          ]
        : [];
    });
}
function capacity(s, today = day()) {
  const tasks = todayTasks(s, today).filter((t) => t.status !== 'cancelled');
  const minutes = tasks.reduce((n, t) => n + t.minutes, 0);
  return {
    minutes,
    budget: s.settings.dailyMinutes,
    remaining: s.settings.dailyMinutes - minutes,
    count: tasks.length,
    done: tasks.filter((t) => t.status === 'done').length,
  };
}
function videoPolicy(seconds, decision) {
  if (!Number.isFinite(seconds) || seconds <= 0)
    return { action: 'metadata', reason: '时长未知，需要先读取视频时长' };
  if (seconds <= 600) return { action: 'analyze', reason: '10分钟及以内，分析实际内容' };
  if (seconds > 1800) return { action: 'link', reason: '超过30分钟，仅推荐原链接' };
  return {
    action: decision === true ? 'analyze' : decision === false ? 'link' : 'decide',
    reason: '10至30分钟，结合标题、简介与可用评论评估',
  };
}
const ASR_MODELS = ['onnx-community/whisper-base', 'onnx-community/whisper-tiny'];
function validateSettings(input, current) {
  const out = { ...current };
  for (const k of ['theme', 'asrModel', 'asrMirror'])
    if (typeof input[k] === 'string') out[k] = clean(input[k], 300);
  out.theme = ['dark', 'light'].includes(out.theme) ? out.theme : 'dark';
  out.asrModel = ASR_MODELS.includes(out.asrModel) ? out.asrModel : ASR_MODELS[0];
  for (const [k, min, max] of [
    ['dailyMinutes', 30, 1440],
    ['monthlyBudget', 0, 50],
    ['urgentDays', 0, 30],
    ['briefCount', 1, 30],
    ['videoCount', 2, 3],
    ['exploreCount', 1, 2],
    ['morningNewsCount', 1, 20],
  ])
    if (k in input) {
      const value = bounded(input[k], min, max, current[k]);
      out[k] = ['briefCount', 'videoCount', 'exploreCount', 'morningNewsCount'].includes(k)
        ? Math.round(value)
        : value;
    }
  for (const k of ['autoRefresh', 'morningNewsEnabled', 'morningNewsAutoStart'])
    if (typeof input[k] === 'boolean') out[k] = input[k];
  for (const k of ['blockedTopics', 'blockedDomains', 'followedKeywords'])
    if (Array.isArray(input[k]))
      out[k] = input[k]
        .slice(0, 100)
        .map((x) => clean(x, 150))
        .filter(Boolean);
  if (Array.isArray(input.morningNewsTopics))
    out.morningNewsTopics = [
      ...new Set(input.morningNewsTopics.map((x) => clean(x, 50)).filter(Boolean)),
    ].slice(0, 6);
  return out;
}
function publicUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw Error('请输入有效的网页链接');
  }
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password)
    throw Error('只支持不带账号密码的HTTP/HTTPS网页');
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.includes(':') ||
    /^(0\.|127\.|10\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)
  )
    throw Error('不读取本地或内网链接');
  return u.href;
}
function safeRestore(data, { currentState, now = new Date(), dataRoot } = {}) {
  let migrated;
  try {
    migrated = migrateState(data);
  } catch {
    throw Error('备份格式不正确或版本不受支持');
  }
  const s = freshState();
  for (const k of Object.keys(s)) if (Array.isArray(s[k])) s[k] = migrated[k].slice(0, 20000);
  for (const t of s.tasks)
    if (
      !t.id ||
      !clean(t.title) ||
      !Number.isFinite(t.minutes) ||
      t.minutes < 1 ||
      t.minutes > 1440
    )
      throw Error('备份包含无效任务');
  s.subjects = structuredClone(s.subjects);
  for (const subject of s.subjects) {
    validateSubject(subject);
    if (dataRoot && subject.folder)
      for (const material of subject.materials || [])
        if (material.file)
          materialPath(dataRoot, nodePath.join(dataRoot, subject.folder), material.file);
    for (const lesson of subject.lessons || []) lesson.files = {};
    for (const map of subject.maps || []) map.file = '';
  }
  s.profile = migrated.profile;
  s.settings = validateSettings(migrated.settings, s.settings);
  s.settings.lastDay = '';
  s.bots = structuredClone(migrated.bots);
  s.runs = structuredClone(migrated.runs);
  s.newsMeta = structuredClone(migrated.newsMeta);
  reconcile(s, currentState, migrated);
  s.org = mergeOrg(
    retainedBudget(currentState, migrated) ? currentState.org : migrated.org,
    s.bots.map((bot) => bot.id),
  );
  const month = billingMonth(now);
  if (s.org.month !== month) {
    for (const [key, value] of Object.entries(s.org.carryOver)) {
      const carried = Math.min(Math.round(value * 1e6), Math.round(s.org.wallets[key] * 1e6));
      s.org.wallets[key] = (Math.round(s.org.wallets[key] * 1e6) - carried) / 1e6;
      s.org.wallets.pool = (Math.round(s.org.wallets.pool * 1e6) + carried) / 1e6;
    }
    s.org.carryOver = {};
  }
  s.org.month = month;
  s.org.secretary.enabled = false;
  s.org.realBalance = null;
  s.org.realBalanceAt = '';
  s.org.realBalanceCheckedAt = '';
  s.org.balancePendingIds = [];
  s.org.realBalanceError = '备份恢复后余额待重新获取';
  s.settings.monthlyBudget = s.org.budgetTotal;
  for (const bot of s.bots) {
    bot.salary = s.org.wallets[`bot:${bot.id}`] || 0;
    if (['active', 'probation'].includes(bot.status)) bot.status = 'paused';
    bot.restoreNeedsApproval = true;
    bot.revision = id();
    if (bot.run?.status === 'running') bot.run.status = 'interrupted';
  }
  for (const run of s.runs) if (run.status === 'running') run.status = 'interrupted';
  if (s.newsMeta.morningRun?.status === 'running') s.newsMeta.morningRun.status = 'interrupted';
  // Local terminal decisions remain authoritative, never replaced by imported tokens.
  if (currentState) {
    s.reviews = structuredClone(currentState.reviews || []);
    s.audit = structuredClone(currentState.audit || []);
  }
  return s;
}
// Calendar entries must be explicitly known: holiday/workday. Unknown dates use
// peak pricing conservatively, even on weekends that might be make-up workdays.
function priceAt(now = new Date(), settings = {}) {
  const local = new Date(Number(now) + 8 * 3600000);
  if (!Number.isFinite(Number(local))) throw Error('价格快照时间无效');
  const date = local.toISOString().slice(0, 10);
  const calendar = settings.pricingDays?.[date];
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const window = (minute >= 540 && minute < 720) || (minute >= 840 && minute < 1080);
  const known = calendar === 'holiday' || calendar === 'workday';
  const peak = !known || (calendar === 'workday' && window);
  const inputPeak =
    Number.isFinite(settings.inputPrice) && settings.inputPrice > 0 ? settings.inputPrice : 2;
  const outputPeak =
    Number.isFinite(settings.outputPrice) && settings.outputPrice > 0 ? settings.outputPrice : 8;
  return Object.freeze({
    version: 'deepseek-flash-2026-10-23',
    at: new Date(now).toISOString(),
    peak,
    calendar: known ? calendar : 'unknown-conservative',
    input: inputPeak / (peak ? 1 : 2),
    cache: (inputPeak * 0.02) / (peak ? 1 : 2),
    output: outputPeak / (peak ? 1 : 2),
    tool: 0.005,
  });
}
module.exports = {
  id,
  day,
  bounded,
  clean,
  freshState,
  migrateState,
  SCHEMA_VERSION,
  newTask,
  validDay,
  rollover,
  confirmTasks,
  todayTasks,
  capacity,
  videoPolicy,
  validateSettings,
  publicUrl,
  safeRestore,
  ASR_MODELS,
  priceAt,
};
