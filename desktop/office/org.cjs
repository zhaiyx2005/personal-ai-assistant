const WALLET_KEYS = ['trainer', 'finance', 'secretary', 'boss', 'pool', 'reserve'];
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const amount = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
function freshOrg() {
  return {
    budgetTotal: 22,
    month: '',
    wallets: { trainer: 0.5, finance: 0.2, secretary: 1.5, boss: 8.5, pool: 8, reserve: 2.3 },
    unallocated: 1,
    realBalance: null,
    realBalanceAt: '',
    realBalanceError: '',
    realBalanceCheckedAt: '',
    balancePendingIds: [],
    carryOver: {},
    feeRate: 0,
    version: 1,
    secretary: { enabled: false, at: '21:30' },
  };
}
function legacyOrg(budget) {
  const org = freshOrg();
  org.budgetTotal = budget;
  org.wallets = Object.fromEntries(WALLET_KEYS.map((key) => [key, key === 'boss' ? budget : 0]));
  org.unallocated = 0;
  return org;
}
function mergeOrg(raw, botIds = []) {
  if (!object(raw) || !amount(raw.budgetTotal) || raw.budgetTotal > 50 || !object(raw.wallets))
    throw Error('组织预算配置不正确');
  const allowed = new Set([...WALLET_KEYS, ...botIds.map((id) => `bot:${id}`)]);
  const wallets = Object.fromEntries(WALLET_KEYS.map((key) => [key, 0]));
  for (const [key, value] of Object.entries(raw.wallets)) {
    if (!allowed.has(key)) continue;
    if (!amount(value) || value > 50) throw Error('钱包额度不正确');
    wallets[key] = value;
  }
  const sum = Object.values(wallets).reduce((a, b) => a + b, 0);
  const unallocated = raw.unallocated === undefined ? raw.budgetTotal - sum : raw.unallocated;
  if (!amount(unallocated) || Math.abs(sum + unallocated - raw.budgetTotal) > 0.000001)
    throw Error('组织额度分配不守恒');
  const carryOver = {};
  for (const [key, value] of Object.entries(object(raw.carryOver) ? raw.carryOver : {})) {
    if (
      allowed.has(key) &&
      !['pool', 'reserve'].includes(key) &&
      amount(value) &&
      value <= wallets[key]
    )
      carryOver[key] = value;
  }
  return {
    ...freshOrg(),
    budgetTotal: raw.budgetTotal,
    secretary: {
      enabled: raw.secretary?.enabled === true,
      at: /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.secretary?.at || '') ? raw.secretary.at : '21:30',
    },
    version: Number.isSafeInteger(raw.version) && raw.version > 0 ? raw.version : 1,
    realBalanceCheckedAt:
      typeof raw.realBalanceCheckedAt === 'string' ? raw.realBalanceCheckedAt.slice(0, 40) : '',
    balancePendingIds: Array.isArray(raw.balancePendingIds)
      ? raw.balancePendingIds.filter((x) => typeof x === 'string' && x.length <= 100)
      : [],
    wallets,
    unallocated,
    carryOver,
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.month) ? raw.month : '',
    realBalance: amount(raw.realBalance) ? raw.realBalance : null,
    realBalanceAt: typeof raw.realBalanceAt === 'string' ? raw.realBalanceAt.slice(0, 40) : '',
    realBalanceError:
      typeof raw.realBalanceError === 'string' ? raw.realBalanceError.slice(0, 500) : '',
  };
}
function migratedNewsBot(settings) {
  const monthly = Math.min(3, settings.monthlyBudget);
  return {
    id: 'bot_news',
    name: '情报员',
    kind: 'news',
    mission: '整理昨日重要新闻，等待本人采纳',
    status: 'draft',
    permissions: null,
    salary: 0,
    spec: {
      version: 1,
      duties: [{ id: 'd1', text: '从有来源依据的昨日新闻中提炼重要变化' }],
      schedule: { type: 'daily', at: '08:00', days: [], graceMinutes: 240 },
      inputs: {
        sources: settings.morningNewsTopics.map((value) => ({ type: 'search', value })),
        sinceHours: 24,
        maxCandidates: 32,
      },
      judgment: {
        criteria: ['重要且有原始来源依据'],
        exclude: [],
        count: settings.morningNewsCount,
        tone: '具体、克制',
      },
      output: { schema: 'news.items.v1', channel: 'inbox' },
      budget: { monthly, perRun: Math.min(0.4, monthly) },
      probation: { enabled: true, days: 3, minAcceptRate: 0.6 },
      permissionsRequest: 'propose',
    },
    legacySource: 'morning-news',
    legacyEnabled: settings.morningNewsEnabled,
    createdAt: '',
    updatedAt: '',
    probation: { startedAt: '', days: 3, marks: [] },
    stats: { runs: 0, accepted: 0, rejected: 0, lastRunAt: '', lastStatus: '', spentMonth: 0 },
    run: null,
    archivedAt: '',
  };
}
const billingMonth = (now = new Date()) =>
  new Date(Number(now) + 8 * 3600000).toISOString().slice(0, 7);
module.exports = { WALLET_KEYS, freshOrg, legacyOrg, mergeOrg, migratedNewsBot, billingMonth };
