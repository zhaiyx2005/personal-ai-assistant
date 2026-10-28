const { currentExecution, withExecution } = require('./office/context.cjs');
const ACTIONS = {
  'secretary.daily': {
    effects: { reads: true, writes: true, spends: true, native: false },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'secretary.configure': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: { enabled: 'boolean!', at: 'string!' },
  },

  'balance.refresh': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: { force: 'boolean' },
  },
  'salary.plan': {
    effects: { reads: true, writes: true, spends: true, native: false },
    botAllow: false,
    neverBot: true,
    params: { text: 'string', unallocated: 'number' },
  },
  'overtime.request': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: { botId: 'string!', amount: 'number!', reason: 'string' },
  },
  'overtime.approve': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: { id: 'string!', specVersion: 'number!' },
  },

  'delivery.archive': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: { id: 'string!', visibility: 'string!' },
  },
  'trainer.draft': {
    effects: { reads: true, writes: true, spends: true, native: false },
    botAllow: false,
    neverBot: true,
    params: { text: 'string!' },
  },
  'bot.save': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: { name: 'string!', kind: 'string!' },
  },
  'bot.approve': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: {
      id: 'string!',
      baseVersion: 'number!',
      revision: 'string!',
      permissions: 'string!',
      salary: 'number!',
      takeover: 'boolean',
    },
  },
  'bot.pause': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: { id: 'string!', baseVersion: 'number!', revision: 'string!' },
  },
  'bot.resume': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: { id: 'string!', baseVersion: 'number!', revision: 'string!' },
  },
  'bot.promote': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: { id: 'string!', baseVersion: 'number!', revision: 'string!' },
  },
  'bot.list': {
    effects: { reads: true, writes: false, spends: false, native: false },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'bot.run': {
    effects: { reads: true, writes: true, spends: true, native: false },
    botAllow: false,
    neverBot: true,
    params: { id: 'string!' },
  },
  'delivery.decide': {
    effects: { reads: true, writes: true, spends: false, native: false },
    botAllow: false,
    neverBot: true,
    params: { id: 'string!', specVersion: 'number!', decision: 'string!' },
  },

  'assignment.update': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'brief.refresh': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {
      force: 'boolean',
    },
  },
  'content.analyze': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {
      id: 'string!',
    },
  },
  'content.duration': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'content.feedback': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'content.import': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {
      url: 'string',
      text: 'string',
      source: 'string',
      category: 'string',
    },
  },
  'data.export': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'data.import': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'external.open': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'file.document': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'file.project': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'file.screenshot': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'file.textbook': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'gap.save': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'goal.chat': {
    effects: {
      reads: true,
      writes: false,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'goal.save': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'job.extract': {
    effects: {
      reads: true,
      writes: false,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {
      title: 'string',
      url: 'string',
      body: 'string',
    },
  },
  'job.match': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'job.save': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'job.search': {
    effects: {
      reads: true,
      writes: false,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {
      query: 'string',
    },
  },
  'key.save': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'key.test': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'learn.files': {
    effects: {
      reads: true,
      writes: false,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {
      subjectId: 'string!',
      lessonId: 'string!',
    },
  },
  'learn.knowledge.status': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'learn.lesson.generate': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'learn.lesson.submit': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'learn.map.generate': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'learn.material.add': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'learn.material.remove': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'learn.mistake.redo': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'learn.openFile': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'learn.openFolder': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'learn.pdf': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'learn.plan.generate': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'learn.subject.remove': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'learn.subject.save': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'learn.textbook.search': {
    effects: {
      reads: true,
      writes: false,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'media.install': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'media.transcribe': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'morning.refresh': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'news.read': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {
      id: 'string!',
    },
  },
  'news.refresh': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'notice.confirm': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'notice.parse': {
    effects: {
      reads: true,
      writes: false,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {
      text: 'string',
      image: 'string',
    },
  },
  'plan.confirm': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'plan.generate': {
    effects: {
      reads: true,
      writes: false,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'practice.answer': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'practice.review': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'practice.start': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'profile.save': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'project.analyze': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'resume.analyze': {
    effects: {
      reads: true,
      writes: true,
      spends: true,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'run.cancel': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {
      id: 'string!',
    },
  },
  'settings.save': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  snapshot: {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'source.capture': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'source.login': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'source.remove': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'source.save': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'source.toggle': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'storage.choose': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'storage.open': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'storage.relocate': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: true,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'suggestions.add': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'system.info': {
    effects: {
      reads: true,
      writes: false,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'task.add': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
  'task.confirm': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: true,
    params: {},
  },
  'task.update': {
    effects: {
      reads: true,
      writes: true,
      spends: false,
      native: false,
    },
    botAllow: false,
    neverBot: false,
    params: {},
  },
};
for (const entry of Object.values(ACTIONS)) {
  Object.freeze(entry.effects);
  Object.freeze(entry.params);
  Object.freeze(entry);
}
Object.freeze(ACTIONS);
function checkParams(contract, params) {
  if (!params || typeof params !== 'object' || Array.isArray(params))
    throw Error('操作参数必须为对象');
  for (const [key, shape] of Object.entries(contract.params)) {
    const value = params[key];
    const required = shape.endsWith('!'),
      type = shape.replace('!', '');
    if (value === undefined) {
      if (required) throw Error(`缺少参数：${key}`);
      continue;
    }
    if (
      (type === 'number' && !Number.isFinite(value)) ||
      (type !== 'number' && typeof value !== type) ||
      (required && type === 'string' && !value.trim())
    )
      throw Error(`参数类型不正确：${key}`);
  }
}
function assertAction(name, params = {}) {
  if (!Object.hasOwn(ACTIONS, name)) throw Error(`未知操作：${name}`);
  const contract = ACTIONS[name];
  checkParams(contract, params);
  const ctx = currentExecution();
  // Legacy actions stay boss-only until the minimal gate registers safe scoped tools.
  if (ctx && ctx.actor !== 'boss' && (contract.neverBot || !contract.botAllow))
    throw Error('该操作不允许由员工执行');
  return contract;
}
function sanitizeIpcPayload(payload = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    throw Error('操作参数必须为对象');
  const reserved = new Set(['__actor', '__wallet', '__context', 'actor', 'wallet', 'execution']);
  return Object.fromEntries(Object.entries(payload).filter(([key]) => !reserved.has(key)));
}
function fromRenderer(event, expected, name, payload, dispatch) {
  if (event.sender !== expected || event.senderFrame !== expected.mainFrame)
    throw Error('不可信的调用来源');
  const safe = sanitizeIpcPayload(payload);
  return withExecution({ actor: 'boss' }, () => {
    assertAction(name, safe);
    return dispatch(name, safe);
  });
}
const effectOf = (name) => ACTIONS[name]?.effects;
module.exports = { ACTIONS, checkParams, assertAction, sanitizeIpcPayload, fromRenderer, effectOf };
