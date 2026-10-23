const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const { MorningNews, morningWindow, morningCandidates } = require('../desktop/morning-news.cjs');
const { MorningRuntime } = require('../desktop/morning-runtime.cjs');
const {
  freshState,
  migrateState,
  validateSettings,
  SCHEMA_VERSION,
} = require('../desktop/core.cjs');
const { Service } = require('../desktop/service.cjs');
const { Store } = require('../desktop/store.cjs');
const { AI } = require('../desktop/ai.cjs');

const NOW = '2026-10-22T00:00:00Z';
function result(extra = {}) {
  return {
    title: '昨日已发布的新闻',
    url: 'https://example.test/story',
    date: '2026-10-21T12:00:00+08:00',
    site_name: '测试来源',
    content: '原始材料：某项产品发布了新功能。',
    ...extra,
  };
}
function fixture(overrides = {}) {
  const state = freshState();
  state.settings.morningNewsTopics = ['国内', '国际'];
  const events = [];
  let now = new Date(NOW);
  const store = { state, save() {}, view: () => ({ state }) };
  const calls = [];
  const ai = {
    getKey: () => 'sk-fixture',
    search: async (query) => {
      calls.push(query);
      return { results: [result()] };
    },
    json: async (_kind, prompt) => {
      const items = JSON.parse(prompt.split('候选：\n')[1]);
      return { items: items.map((x) => ({ id: x.id, summary: '依据原文整理的摘要。' })) };
    },
    ...overrides,
  };
  const service = new Service(store, ai, (event) => events.push(event));
  const workflow = new MorningNews(service, { now: () => now });
  service.morningNews = workflow;
  return {
    service,
    workflow,
    state,
    calls,
    events,
    clock: (value) => {
      now = new Date(value);
    },
  };
}

test('北京时间08点触发，上一日窗口正确覆盖跨年和闰日', () => {
  assert.equal(morningWindow(new Date('2026-10-21T23:59:59Z')).due, false);
  const window = morningWindow(new Date(NOW));
  assert.equal(window.due, true);
  assert.equal(window.today, '2026-10-22');
  assert.equal(window.date, '2026-10-21');
  assert.equal(window.start, Date.parse('2026-10-21T00:00:00+08:00'));
  assert.equal(window.end, Date.parse('2026-10-22T00:00:00+08:00'));
  assert.equal(morningWindow(new Date('2027-01-01T00:00:00Z')).date, '2026-12-31');
  assert.equal(morningWindow(new Date('2028-03-01T00:00:00Z')).date, '2028-02-29');
});

test('严格校验北京时间边界，排除日期不明、重复和屏蔽来源', () => {
  const settings = freshState().settings;
  settings.blockedDomains = ['blocked.test'];
  settings.blockedTopics = ['广告'];
  const candidates = morningCandidates(
    [
      result({ date: '2026-10-20T16:00:00Z' }),
      result({ title: '同链接', url: 'https://example.test/story?utm_source=search#ref' }),
      result({ title: '昨 日已发布的新闻', url: 'https://example.test/duplicate' }),
      result({ title: '旧闻', date: '2026-10-20T15:59:59Z' }),
      result({ title: '今闻', date: '2026-10-21T16:00:00Z' }),
      result({ title: '无日期', date: '' }),
      result({ title: '时区不明', date: '2026-10-21T10:00:00' }),
      result({ title: '只有日期', date: '2026-10-21' }),
      result({ title: '屏蔽来源', url: 'https://sub.blocked.test/story' }),
      result({ title: '广告文章', url: 'https://example.test/ad' }),
    ],
    morningWindow(new Date(NOW)),
    settings,
  );
  assert.equal(candidates.items.length, 1);
  assert.equal(candidates.undated, 3);
  assert.equal(candidates.outside, 2);
});

test('8点前不搜索，错过时间当天补跑，完成后不重复生成与通知', async () => {
  const f = fixture();
  f.clock('2026-10-21T23:59:59Z');
  await f.workflow.tick();
  assert.equal(f.calls.length, 0);
  f.clock('2026-10-22T02:00:00Z');
  await f.workflow.tick();
  assert.equal(f.state.newsMeta.morningReport.items.length, 1);
  assert(f.calls.every((q) => q.includes('before:2026-10-22') && q.includes('after:2026-10-20')));
  await f.workflow.tick();
  assert.equal(f.calls.length, 2);
  assert.equal(f.events.filter((e) => e.type === 'morning-ready').length, 1);
  await f.workflow.start();
  assert.equal(f.calls.length, 4);
  assert.equal(f.events.filter((e) => e.type === 'morning-ready').length, 1);
  f.clock('2026-10-23T00:00:00Z');
  await f.workflow.tick();
  assert.equal(f.state.newsMeta.morningReport.date, '2026-10-22');
  assert.equal(f.state.newsMeta.morningReport.items.length, 0);
});

test('搜索失败15分钟后重试，当天最多3次，旧晨报不被覆盖', async () => {
  const f = fixture({
    search: async () => {
      throw Error('网络不可用');
    },
  });
  f.state.newsMeta.morningReport = { day: '2026-10-21', date: '2026-10-20', items: [result()] };
  await f.workflow.tick();
  assert.equal(f.state.newsMeta.morningRun.attempts, 1);
  assert.equal(f.state.newsMeta.morningRun.status, 'failed');
  await f.workflow.tick();
  assert.equal(f.state.newsMeta.morningRun.attempts, 1);
  f.clock('2026-10-22T00:15:00Z');
  await f.workflow.tick();
  f.clock('2026-10-22T00:30:00Z');
  await f.workflow.tick();
  f.clock('2026-10-22T01:00:00Z');
  await f.workflow.tick();
  assert.equal(f.state.newsMeta.morningRun.attempts, 3);
  assert.equal(f.state.newsMeta.morningReport.date, '2026-10-20');
  assert.equal(f.events.filter((e) => e.type === 'morning-ready').length, 0);
});

test('单个主题失败保留其余搜索结果，来源与链接由程序关联', async () => {
  const f = fixture({
    search: async (query) => {
      if (query.startsWith('国内')) throw Error('某来源受限');
      return { results: [result()] };
    },
  });
  await f.workflow.start();
  const meta = f.state.newsMeta;
  assert.equal(meta.morningRun.status, 'partial');
  assert.equal(meta.morningReport.partial, true);
  assert.equal(meta.morningReport.items[0].source, '测试来源');
  assert.equal(meta.morningReport.items[0].url, 'https://example.test/story');
  assert.equal(meta.morningReport.items[0].evidence, result().content);
});

test('拒绝模型编造的ID，保留上次晨报且不发成功通知', async () => {
  const f = fixture({ json: async () => ({ items: [{ id: 'fabricated', summary: '假新闻' }] }) });
  f.state.newsMeta.morningReport = { day: '2026-10-21', items: [] };
  await f.workflow.start();
  assert.equal(f.state.newsMeta.morningRun.status, 'failed');
  assert.equal(f.state.newsMeta.morningReport.day, '2026-10-21');
  assert.equal(f.events.filter((e) => e.type === 'morning-ready').length, 0);
});

test('并发触发只运行一轮，取消后当天不会自动重新生成', async () => {
  const f = fixture({
    search: (_query, signal) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(Error('取消')), { once: true });
      }),
  });
  const first = f.workflow.start();
  assert.equal(f.workflow.start(), first);
  await f.service.action('run.cancel', { id: 'morning-news' });
  await first;
  assert.equal(f.state.newsMeta.morningRun.status, 'cancelled');
  assert.equal(f.service.controllers.size, 0);
  await f.workflow.tick();
  assert.equal(f.state.newsMeta.morningRun.attempts, 1);
});

test('禁用自动晨报不触发，未配置密钥会给出明确原因', async () => {
  const f = fixture({ getKey: () => '' });
  f.state.settings.morningNewsEnabled = false;
  await f.workflow.tick();
  assert.equal(f.state.newsMeta.morningRun, undefined);
  await f.service.action('morning.refresh');
  assert.match(f.state.newsMeta.morningRun.stage, /API Key/);
  assert.equal(f.calls.length, 0);
});

test('设置和晨报可随当前数据版本恢复，原晨报内容保留', () => {
  const original = freshState();
  delete original.settings.morningNewsEnabled;
  original.newsMeta.morningReport = { day: '2026-10-22', date: '2026-10-21', items: [result()] };
  const restored = migrateState(JSON.parse(JSON.stringify(original)));
  assert.equal(restored.schemaVersion, SCHEMA_VERSION);
  assert.equal(restored.settings.morningNewsEnabled, true);
  assert.deepEqual(restored.newsMeta.morningReport, original.newsMeta.morningReport);
  assert.deepEqual(Object.keys(restored).sort(), Object.keys(original).sort());
  const settings = validateSettings(
    { morningNewsCount: 99, morningNewsTopics: ['AI', 'AI', ''] },
    restored.settings,
  );
  assert.equal(settings.morningNewsCount, 20);
  assert.deepEqual(settings.morningNewsTopics, ['AI']);
});

test('晨报沿用真实费用账本，预算为零时不发出任何付费请求', async (t) => {
  const root = path.resolve('work/tests');
  await fs.mkdir(root, { recursive: true });
  const folder = await fs.mkdtemp(path.join(root, 'morning-budget-'));
  t.after(async () => {
    assert(path.resolve(folder).startsWith(root + path.sep));
    await fs.rm(folder, { recursive: true });
  });
  const store = await Store.open(folder);
  store.state.settings.monthlyBudget = 0;
  const ai = new AI(store, () => 'sk-fixture');
  t.mock.method(globalThis, 'fetch', async () => assert.fail('预算不足时不能访问API'));
  const service = new Service(store, ai);
  service.morningNews.now = () => new Date(NOW);
  await service.action('morning.refresh');
  assert.equal(store.state.newsMeta.morningRun.status, 'failed');
  assert.match(store.state.newsMeta.morningRun.stage, /预算不足/);
  assert.equal(store.usage().spent, 0);
  assert.equal(store.usage().reserved, 0);
  store.db.close();
});

function runtimeFixture() {
  const f = fixture();
  const sent = [];
  const win = new EventEmitter();
  Object.assign(win, {
    isDestroyed: () => false,
    isMinimized: () => false,
    show() {},
    focus() {},
    hide() {
      this.hidden = true;
    },
  });
  const app = { isPackaged: false, quit() {} };
  class Tray extends EventEmitter {
    setToolTip() {}
    setContextMenu() {}
    destroy() {}
  }
  class Notification extends EventEmitter {
    static isSupported() {
      return true;
    }
    show() {
      this.emit('show');
    }
  }
  const electron = {
    app,
    Tray,
    Menu: { buildFromTemplate: (x) => x },
    Notification,
    powerMonitor: new EventEmitter(),
  };
  const runtime = new MorningRuntime(electron, {
    getService: () => f.service,
    getWindow: () => win,
    storageBusy: () => true,
    send: (message) => sent.push(message),
  });
  return { ...f, runtime, electron, win, sent };
}

test('启用晨报关闭窗口留在托盘，退出停止定时，通知点击打开晨报', () => {
  const f = runtimeFixture();
  f.runtime.start();
  let prevented = false;
  f.win.emit('close', {
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(f.win.hidden, true);
  f.state.newsMeta.morningReport = { date: '2026-10-21' };
  f.runtime.push({ date: '2026-10-21', count: 1 });
  assert.equal(f.state.newsMeta.morningNotification, 'shown');
  f.runtime.notification.emit('click');
  assert.deepEqual(f.sent.at(-1), { type: 'navigate', page: 'morning' });
  f.runtime.stop();
  assert.equal(f.runtime.tray, null);
  assert.equal(f.electron.powerMonitor.listenerCount('resume'), 0);
});

test('系统通知失败如实记录，晨报仍保留在应用中', () => {
  const f = runtimeFixture();
  f.state.newsMeta.morningReport = { date: '2026-10-21', items: [result()] };
  f.runtime.push({ date: '2026-10-21', count: 1 });
  f.runtime.notification.emit('failed', {}, '系统拒绝通知');
  assert.match(f.state.newsMeta.morningNotification, /failed/);
  assert.equal(f.state.newsMeta.morningReport.items.length, 1);
});
