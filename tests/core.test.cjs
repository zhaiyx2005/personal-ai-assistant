const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {
  freshState,
  newTask,
  confirmTasks,
  capacity,
  rollover,
  videoPolicy,
  publicUrl,
  validateSettings,
  safeRestore,
} = require('../desktop/core.cjs');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const { scanProject } = require('../desktop/files.cjs');
test('取消更新仍保存已读取部分，同一时间只启动一轮更新', async (t) => {
  const dir = await temp(t);
  const store = await Store.open(dir);
  store.state.sources = [
    { id: 'one', name: '已读来源', enabled: true },
    { id: 'two', name: '等待来源', enabled: true },
  ];
  const svc = new Service(store, { getKey: () => '' });
  svc.discover = async (source, _ai, _hasKey, signal) =>
    source.id === 'one'
      ? [
          {
            id: 'article',
            title: '测试内容',
            url: 'https://fixture.test/article',
            source: '已读来源',
            category: '专业',
            fetchedAt: new Date().toISOString(),
            body: '测试正文',
          },
        ]
      : new Promise((resolve, reject) =>
          signal.addEventListener('abort', () => reject(Error('用户取消')), { once: true }),
        );
  const run = svc.startRefresh(true);
  assert.equal(svc.startRefresh(true).id, run.id);
  await new Promise((r) => setTimeout(r, 20));
  await svc.action('run.cancel', { id: run.id });
  for (let i = 0; i < 30 && run.status === 'running'; i++)
    await new Promise((r) => setTimeout(r, 10));
  assert.equal(run.status, 'cancelled');
  assert.equal(store.state.contents.length, 1);
  assert.equal(store.state.briefs[0].ids[0], 'article');
  assert.equal(svc.controllers.size, 0);
});
test('手动导入的30分钟以上字幕也只推荐链接，不误称已分析', async (t) => {
  const dir = await temp(t);
  const store = await Store.open(dir);
  let called = false;
  const svc = new Service(store, {
    json: async () => {
      called = true;
    },
  });
  store.state.contents.push({
    id: 'long',
    title: '长视频',
    url: 'https://fixture.test/video',
    isVideo: true,
    duration: 1801,
    body: '字幕',
  });
  await svc.action('content.analyze', { id: 'long' });
  assert.equal(called, false);
  assert.equal(store.state.contents[0].status, 'link');
  assert.equal(store.state.contents[0].summary, undefined);
});
test('任务必须确认、耗时相加正确、同日确认幂等，移出后可重新确认', () => {
  const s = freshState();
  s.tasks = [90, 60, 60, 30, 30, 30].map((minutes, i) => newTask({ title: `任务${i}`, minutes }));
  assert.equal(capacity(s, '2026-10-19').count, 0);
  confirmTasks(
    s,
    s.tasks.map((t) => t.id),
    '2026-10-19',
  );
  confirmTasks(s, [s.tasks[0].id], '2026-10-19');
  assert.deepEqual(capacity(s, '2026-10-19'), {
    minutes: 300,
    budget: 360,
    remaining: 60,
    count: 6,
    done: 0,
  });
  s.assignments[0].status = 'cancelled';
  confirmTasks(s, [s.tasks[0].id], '2026-10-19');
  assert.equal(s.assignments.length, 6);
  assert.equal(s.assignments[0].status, 'planned');
});
test('跨天只将未完成任务放回候选，手动象限不被覆盖', () => {
  const s = freshState();
  s.tasks = [
    newTask({
      title: '手动任务',
      minutes: 30,
      important: false,
      urgent: false,
      manualPriority: true,
      due: '2026-10-20',
    }),
    newTask({ title: '已完成', minutes: 20 }),
  ];
  confirmTasks(
    s,
    s.tasks.map((t) => t.id),
    '2026-10-19',
  );
  s.assignments[1].status = 'done';
  rollover(s, '2026-10-20');
  assert.equal(s.tasks[0].state, 'candidate');
  assert.equal(s.tasks[0].urgent, false);
  assert.equal(capacity(s, '2026-10-20').count, 0);
  assert.equal(s.assignments[1].status, 'done');
  rollover(s, '2026-10-20');
  assert.equal(s.assignments.length, 2);
});
test('视频时长10分钟与30分钟边界正确，未知时长不能冒充摘要', () => {
  assert.equal(videoPolicy(600).action, 'analyze');
  assert.equal(videoPolicy(601).action, 'decide');
  assert.equal(videoPolicy(1800, true).action, 'analyze');
  assert.equal(videoPolicy(1800, false).action, 'link');
  assert.equal(videoPolicy(1801).action, 'link');
  assert.equal(videoPolicy(null).action, 'metadata');
});
test('费用与数量设置受硬上限约束，网络链接不能指向内网或文件', () => {
  assert.equal(
    validateSettings({ monthlyBudget: 999, videoCount: 99, briefCount: 0 }, freshState().settings)
      .monthlyBudget,
    50,
  );
  for (const u of [
    'file:///C:/x',
    'javascript:alert(1)',
    'http://127.0.0.1',
    'http://192.168.1.1',
    'https://name:password@example.com',
    'http://2130706433',
  ])
    assert.throws(() => publicUrl(u));
  assert.equal(publicUrl('https://example.com/a'), 'https://example.com/a');
  assert.throws(() => safeRestore({ schemaVersion: 8 }));
});
async function temp(t) {
  await fs.mkdir('work/tests', { recursive: true });
  const dir = await fs.mkdtemp(path.resolve('work/tests/run-'));
  t.after(async () => {
    const actual = path.resolve(dir);
    assert(actual.startsWith(path.resolve('work/tests') + path.sep));
    await fs.rm(actual, { recursive: true, force: true });
  });
  return dir;
}
test('SQLite重开保留手动属性；并发预留不能突破预算；中断扣费保守计入', async (t) => {
  const dir = await temp(t);
  let store = await Store.open(dir);
  store.state.settings.monthlyBudget = 0.1;
  store.state.tasks.push(newTask({ title: '本地持久化', manualPriority: true, important: false }));
  store.save();
  const a = store.reserve('调用1', 0.06);
  assert.throws(() => store.reserve('调用2', 0.05), /预算不足/);
  store.settle(a, 0.03);
  const b = store.reserve('调用3', 0.05);
  store = await Store.open(dir);
  assert.equal(store.state.tasks[0].manualPriority, true);
  assert.equal(store.state.tasks[0].important, false);
  assert.equal(Number(store.usage().spent.toFixed(3)), 0.08);
  assert.equal(store.usage().reserved, 0);
  assert.equal(store.ledger().find((x) => x.id === b).status, 'unknown');
});
test('通知识别只返回草稿，确认才更新岗位并保留状态历史', async (t) => {
  const dir = await temp(t);
  const store = await Store.open(dir);
  const ai = {
    json: async () => ({ company: '测试公司', status: '面试', at: '2026-10-20T14:00' }),
  };
  const svc = new Service(store, ai);
  await svc.action('job.save', { company: '测试公司', title: 'Agent开发', status: '已投递' });
  const job = store.state.jobs[0];
  await svc.action('notice.parse', { text: '通知' });
  assert.equal(job.status, '已投递');
  assert.equal(store.state.events.length, 0);
  await svc.action('notice.confirm', { jobId: job.id, status: '面试', at: '2026-10-20T14:00' });
  assert.equal(job.status, '面试');
  assert.equal(job.history.length, 2);
  assert.equal(store.state.events.length, 1);
});
test('项目读取跳过依赖、凭据、目录外软链接，并对代码中的凭据作屏蔽', async (t) => {
  const dir = await temp(t);
  await fs.mkdir(path.join(dir, 'node_modules'));
  await fs.writeFile(path.join(dir, '.env'), 'API_KEY=not-real-secret');
  await fs.writeFile(path.join(dir, 'app.py'), 'api_key="not-real-secret"\nprint("hello")');
  await fs.writeFile(path.join(dir, 'node_modules', 'bad.js'), 'must not read');
  const result = await scanProject(dir);
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0].path, 'app.py');
  assert(!result.files[0].body.includes('not-real-secret'));
  assert(result.files[0].body.includes('1:'));
});
test('复盘缓存不会重复计费或重复累计薄弱点；分析建议不直接进入当天', async (t) => {
  const dir = await temp(t);
  const store = await Store.open(dir);
  let calls = 0;
  const svc = new Service(store, {
    json: async () => {
      calls++;
      return {
        summary: '练习总结',
        weaknesses: [{ topic: '评测', evidence: '回答片段' }],
        tasks: [{ title: '补齐评测', minutes: 30 }],
      };
    },
  });
  store.state.practices.push({ id: 'p', messages: [{ role: 'user', text: '回答' }] });
  await svc.action('practice.review', { id: 'p' });
  await svc.action('practice.review', { id: 'p' });
  assert.equal(calls, 1);
  assert.equal(store.state.weaknesses[0].count, 1);
  await svc.action('suggestions.add', { tasks: [{ title: '补齐评测', minutes: 30 }] });
  assert.equal(store.state.tasks.length, 1);
  assert.equal(store.state.assignments.length, 0);
});

test('项目建议不能引用不存在文件、越界或非整数行号', async (t) => {
  const dir = await temp(t);
  const store = await Store.open(dir);
  store.state.projects.push({
    id: 'p',
    files: [{ path: 'app.py', body: '1: def run():\n2:     return 1' }],
  });
  const svc = new Service(store, {
    context: () => '',
    json: async () => ({
      summary: '分析',
      strengths: [],
      tasks: [],
      suggestions: [
        { path: 'app.py', line: 2 },
        { path: 'app.py', line: 3 },
        { path: 'missing.py', line: 1 },
        { path: 'app.py', line: 1.5 },
        { path: 'app.py', line: 0 },
      ],
    }),
  });
  const result = await svc.action('project.analyze', { id: 'p' });
  assert.deepEqual(result.suggestions, [{ path: 'app.py', line: 2 }]);
});

test('固定UTC+8、已知节假日/工作日与未知日保守价格', () => {
  const { priceAt } = require('../desktop/core.cjs');
  const settings = { pricingDays: { '2026-10-24': 'holiday', '2026-10-21': 'workday' } };
  assert.equal(priceAt(new Date('2026-10-24T02:00:00Z'), settings).peak, false);
  assert.equal(priceAt(new Date('2026-10-21T02:00:00Z'), settings).peak, true);
  assert.equal(priceAt(new Date('2026-10-20T19:00:00Z'), settings).peak, false);
  assert.equal(priceAt(new Date('2026-10-21T04:00:00Z'), settings).peak, false);
  assert.equal(
    priceAt(new Date('2030-01-01T00:00:00Z'), settings).calendar,
    'unknown-conservative',
  );
  assert.equal(priceAt(new Date('2030-01-01T00:00:00Z'), settings).peak, true);
});
