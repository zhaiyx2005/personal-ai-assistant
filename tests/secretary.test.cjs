const test = require('node:test'),
  assert = require('node:assert/strict');
const { freshState, newTask, confirmTasks } = require('../desktop/core.cjs');
const { Service } = require('../desktop/service.cjs');
const { daily, verify, conflicts, tick } = require('../desktop/office/secretary.cjs');
const now = new Date('2026-10-24T13:30:00Z');
function fixture() {
  const state = freshState();
  state.deliveries = Array.from({ length: 12 }, (_, i) => ({
    id: 'd' + i,
    day: '2026-10-24',
    schema: 'news.items.v1',
    status: 'pending',
    visibility: 'show',
  }));
  const svc = new Service(
    { state, save() {}, view: () => ({ state }) },
    {
      json: async () => ({
        headline: '今日交付',
        show: state.deliveries.slice(0, 8).map((x) => x.id),
        archive: state.deliveries.slice(8).map((x) => x.id),
      }),
    },
  );
  return { state, svc };
}
test('12份交付8展示4归档，集合覆盖无自包含，状态不被秘书采纳', async () => {
  const { state, svc } = fixture();
  const result = await daily(svc, now);
  const d = state.deliveries.find((x) => x.id === result.deliveryId);
  assert.equal(d.payload.show.length, 8);
  assert.equal(d.payload.archive.length, 4);
  assert(!d.payload.show.includes(d.id));
  assert(state.deliveries.every((x) => x.status === 'pending'));
  await tick(svc, now);
  assert.equal(state.deliveries.length, 13);
});
test('重复/假ID/遗漏整轮失败，生成期间人工操作变化不被覆盖', async () => {
  const { state, svc } = fixture();
  for (const value of [
    { show: ['fake'], archive: [] },
    { show: ['d1'], archive: ['d1'] },
    { show: [], archive: [] },
  ])
    assert.throws(() => verify({ headline: 'x', ...value }, state.deliveries));
  svc.ai.json = async () => ({ headline: 'x', show: ['fake'], archive: [] });
  await assert.rejects(daily(svc, now), /覆盖/);
  assert.equal(state.deliveries.length, 12);
  assert(state.deliveries.every((x) => x.visibility === 'show'));
  const f = fixture();
  f.svc.ai.json = async () => {
    f.state.deliveries[0].visibility = 'archive';
    return {
      headline: 'x',
      show: f.state.deliveries.slice(0, 8).map((x) => x.id),
      archive: f.state.deliveries.slice(8).map((x) => x.id),
    };
  };
  await assert.rejects(daily(f.svc, now), /变化/);
  assert.equal(f.svc.s.deliveries.length, 12);
  assert.equal(f.svc.s.deliveries[0].visibility, 'archive');
});
test('三类冲突均有代码证据，时间预算、不同截止日、连续零产出', () => {
  const s = freshState();
  const task = newTask({ title: '超长任务', minutes: 400 });
  s.tasks = [task];
  confirmTasks(s, [task.id], '2026-10-24');
  s.jobs = [
    { id: 'j1', company: '同一公司', title: '后端', deadline: '2026-10-25' },
    { id: 'j2', company: '同一公司', title: '后端', deadline: '2026-10-26' },
  ];
  s.bots = [{ id: 'b', name: '员工', status: 'active', createdAt: '2026-10-20T00:00:00Z' }];
  assert.deepEqual(
    conflicts(s, now).map((x) => x.type),
    ['time', 'deadline', 'idle'],
  );
});
