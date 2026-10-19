const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { freshState } = require('../desktop/core.cjs');
const { rankCandidates } = require('../desktop/sources.cjs');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');

const now = Date.now();
const article = (id, title, { hoursAgo = 1, category = '专业', isVideo = false, url } = {}) => ({
  id,
  title,
  url: url || `https://fixture.test/${id}`,
  category,
  isVideo,
  preview: '',
  publishedAt: new Date(now - hoursAgo * 3600000).toISOString(),
  fetchedAt: new Date().toISOString(),
});

test('粗排把新的、与专业方向相关的排在前面，过旧的沉底', () => {
  const settings = freshState().settings;
  const ranked = rankCandidates(
    [
      article('old', '很旧的一篇', { hoursAgo: 400, category: '国内外' }),
      article('fresh', '昨天的专业文章', { hoursAgo: 20, category: '专业' }),
      article('mid', '三天前的新闻', { hoursAgo: 60, category: '国内外' }),
    ],
    settings,
    [],
    10,
  );
  assert.equal(ranked[0].id, 'fresh');
  assert.equal(ranked.at(-1).id, 'old');
});

test('屏蔽域名与关键词在打分前生效', () => {
  const settings = freshState().settings;
  settings.blockedDomains = ['bad.test'];
  settings.blockedTopics = ['广告'];
  const ranked = rankCandidates(
    [
      article('ok', '正常标题'),
      article('blocked', '来自屏蔽域名', { url: 'https://bad.test/x' }),
      { ...article('ad', '这是广告内容'), preview: '广告' },
    ],
    settings,
    [],
    10,
  );
  assert.deepEqual(
    ranked.map((x) => x.id),
    ['ok'],
  );
});

test('命中缺口关键词的条目会被提前', () => {
  const settings = freshState().settings;
  const ranked = rankCandidates(
    [
      article('noise', '游戏新作评测', { category: '游戏' }),
      article('hit', '上下文工程的三个实践', { category: '游戏' }),
      article('other', '另一条游戏新闻', { category: '游戏' }),
    ],
    settings,
    ['上下文工程'],
    10,
  );
  assert.equal(ranked[0].id, 'hit');
});

test('精排丢弃模型编造的 id，非法缺口清空，深读最多三条', async (t) => {
  const dir = await temp(t);
  const store = await Store.open(dir);
  store.state.gaps[0].level = 'none';
  const service = new Service(store, {
    getKey: () => 'sk-fixture',
    context: () => '{}',
    gapLines: () => ['- 上下文工程（没做过）'],
    json: async () => ({
      items: [
        { id: 'a', verdict: 'deep', gap: '上下文工程', delta: '换了做法', why: '补缺口' },
        { id: 'b', verdict: 'deep', gap: '这个缺口不存在', delta: '', why: '' },
        { id: 'c', verdict: 'deep', gap: '', delta: '', why: '' },
        { id: 'd', verdict: 'deep', gap: '', delta: '', why: '' },
        { id: 'e', verdict: 'skip', gap: '', delta: '', why: '' },
        { id: 'fabricated', verdict: 'deep', gap: '', delta: '', why: '' },
      ],
    }),
  });
  const candidates = ['a', 'b', 'c', 'd', 'e'].map((id) => article(id, id));
  const out = await service.triage(candidates, undefined);
  assert.deepEqual(
    out.map((x) => x.id),
    ['a', 'b', 'c', 'd', 'e'],
  );
  assert.equal(out.filter((x) => x.verdict === 'deep').length, 3);
  assert.equal(out.find((x) => x.id === 'a').gap, '上下文工程');
  assert.equal(out.find((x) => x.id === 'b').gap, '');
});

test('精排允许全部 skip，不强行留下条目', async (t) => {
  const dir = await temp(t);
  const store = await Store.open(dir);
  const service = new Service(store, {
    getKey: () => 'sk-fixture',
    context: () => '{}',
    gapLines: () => [],
    json: async () => ({
      items: ['a', 'b', 'c'].map((id) => ({
        id,
        verdict: 'skip',
        gap: '',
        delta: '',
        why: '没有新信息',
      })),
    }),
  });
  const candidates = ['a', 'b', 'c'].map((id) => article(id, id));
  const out = await service.triage(candidates, undefined);
  assert.equal(out.length, 3);
  assert.equal(out.filter((x) => x.verdict !== 'skip').length, 0);
});

test('没有密钥时更新走本地初筛，全部条目标为扫一眼并落盘为简报', async (t) => {
  const dir = await temp(t);
  const store = await Store.open(dir);
  store.state.sources = [{ id: 'one', name: '来源', enabled: true }];
  const service = new Service(store, { getKey: () => '' });
  service.discover = async () => [
    article('news1', '第一条'),
    article('news2', '第二条', { category: '求职' }),
  ];
  const run = service.startRefresh(true);
  for (let i = 0; i < 50 && run.status === 'running'; i += 1)
    await new Promise((r) => setTimeout(r, 10));
  assert.equal(run.status, 'partial');
  assert.match(run.message, /本地初筛/);
  assert.equal(run.deep, 0);
  assert.equal(store.state.briefs[0].triageBy, 'local');
  assert.ok(store.state.briefs[0].ids.length > 0);
  for (const id of store.state.briefs[0].ids) {
    assert.equal(store.state.contents.find((c) => c.id === id).verdict, 'skim');
  }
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
