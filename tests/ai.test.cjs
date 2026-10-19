const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { AI } = require('../desktop/ai.cjs');
test('AI费用按实际token结算，搜索空结果不计费，网络结果未知保守计入', async (t) => {
  await fs.mkdir('work/tests', { recursive: true });
  const folder = await fs.mkdtemp(path.resolve('work/tests/ai-'));
  const original = global.fetch;
  t.after(async () => {
    global.fetch = original;
    assert(folder.startsWith(path.resolve('work/tests') + path.sep));
    await fs.rm(folder, { recursive: true, force: true });
  });
  const store = await Store.open(folder);
  const ai = new AI(store, () => 'sk-fixture-not-a-real-key');
  global.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'deepseek-flash');
    assert.equal(body.thinking.type, 'disabled');
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' } }],
        usage: { prompt_tokens: 100, completion_tokens: 50 },
      }),
      { status: 200 },
    );
  };
  assert.deepEqual(await ai.json('测试', '只返回JSON', { maxTokens: 100 }), { ok: true });
  assert.equal(Number(store.usage().spent.toFixed(6)), 0.0006);
  global.fetch = async () => new Response('{"results":[]}', { status: 200 });
  await ai.search('没有结果的测试');
  assert.equal(Number(store.usage().spent.toFixed(6)), 0.0006);
  global.fetch = async () => {
    throw Error('模拟中断');
  };
  await assert.rejects(() => ai.json('中断测试', '测试JSON', { maxTokens: 100 }), /模拟中断/);
  assert.equal(store.ledger()[0].status, 'unknown');
  assert(store.usage().spent > 0.03);
  assert.equal(store.usage().reserved, 0);
});
test('两个并发调用共享同一预算预留，不因并发绕过上限', async (t) => {
  await fs.mkdir('work/tests', { recursive: true });
  const folder = await fs.mkdtemp(path.resolve('work/tests/ai-concurrent-'));
  const original = global.fetch;
  t.after(async () => {
    global.fetch = original;
    assert(folder.startsWith(path.resolve('work/tests') + path.sep));
    await fs.rm(folder, { recursive: true, force: true });
  });
  const store = await Store.open(folder);
  store.state.settings.monthlyBudget = 0.04;
  const ai = new AI(store, () => 'sk-fixture-not-real');
  let requests = 0;
  global.fetch = async () => {
    requests++;
    await new Promise((r) => setTimeout(r, 50));
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' } }],
        usage: { prompt_tokens: 100, completion_tokens: 10 },
      }),
    );
  };
  const results = await Promise.allSettled([
    ai.json('并发1', '返回JSON', { maxTokens: 20 }),
    ai.json('并发2', '返回JSON', { maxTokens: 20 }),
  ]);
  assert.equal(requests, 1);
  assert.equal(results.filter((x) => x.status === 'rejected').length, 1);
  assert.match(results.find((x) => x.status === 'rejected').reason.message, /预算不足/);
});

test('输出被截断时明确报错并保留已计费用，不将不完整结果当作成功', async (t) => {
  await fs.mkdir('work/tests', { recursive: true });
  const folder = await fs.mkdtemp(path.resolve('work/tests/truncated-'));
  const original = global.fetch;
  t.after(async () => {
    global.fetch = original;
    await fs.rm(folder, { recursive: true, force: true });
  });
  const store = await Store.open(folder);
  const ai = new AI(store, () => 'sk-fixture-not-real');
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return new Response(
      JSON.stringify({
        choices: [{ finish_reason: 'length', message: { content: '{"summary":"未完成",' } }],
        usage: { prompt_tokens: 100, completion_tokens: 200 },
      }),
    );
  };
  await assert.rejects(() => ai.json('项目岗位改进', 'JSON测试'), /输出达到长度上限/);
  assert.equal(calls, 1);
  assert.equal(Number(store.usage().spent.toFixed(6)), 0.0018);
  assert.equal(store.usage().reserved, 0);
});
