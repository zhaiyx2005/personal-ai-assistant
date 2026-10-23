const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs');
const { freshState } = require('../desktop/core.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
const { Service } = require('../desktop/service.cjs');
const { currentExecution } = require('../desktop/office/context.cjs');
function fixture(result) {
  const state = freshState();
  let calls = 0;
  const svc = new Service(
    { state, save() {}, view: () => ({ state }) },
    {
      json: async () => {
        calls++;
        assert.equal(currentExecution().actor, 'trainer');
        return result;
      },
    },
  );
  return { state, svc, calls: () => calls };
}
test('含糊需求只追问，明确草案通过校验后等待采纳与签权', async () => {
  const draft = {
    name: '游戏情报员',
    kind: 'news',
    mission: '整理游戏资讯',
    spec: migratedNewsBot(freshState().settings).spec,
  };
  const f = fixture({ questions: [], draft });
  assert((await f.svc.action('trainer.draft', { text: '我想要个能帮我的员工' })).questions.length);
  assert.equal(f.calls(), 0);
  const result = await f.svc.action('trainer.draft', {
    text: '每天08:00搜集国内外游戏新闻并提炼6条，有来源依据',
  });
  assert(result.deliveryId);
  assert.equal(f.state.bots.length, 0);
  const d = f.state.deliveries[0];
  await f.svc.action('delivery.decide', { id: d.id, specVersion: 1, decision: 'accept' });
  assert.equal(f.state.bots[0].status, 'draft');
  assert.equal(f.state.bots[0].permissions, undefined);
  assert.equal(f.state.org.wallets.pool, 8);
});
test('培训员不能签权，模型追问时不产出草案', async () => {
  const f = fixture({ questions: ['选择什么来源？'], draft: { permissions: 'write' } });
  await f.svc.action('trainer.draft', { text: '每天搜集国内外新闻整理重要情报' });
  assert.equal(f.state.deliveries.length, 0);
  f.svc.ai.json = async () => ({ questions: [], draft: { permissions: 'propose' } });
  await assert.rejects(
    f.svc.action('trainer.draft', { text: '每天搜集国内外新闻整理重要情报' }),
    /签权/,
  );
});
test('所有schema均注册前端渲染器，后端不加载JSX', () => {
  const registry = require('../shared/office-registry.json');
  const text = fs.readFileSync('src/renderers.jsx', 'utf8');
  const keys = [...text.matchAll(/['"]([a-z]+(?:\.[a-z]+)*\.v1)['"]\s*:/g)].map((x) => x[1]);
  assert.deepEqual(keys.sort(), [...registry.schemas].sort());
});
