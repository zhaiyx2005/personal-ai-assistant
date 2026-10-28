const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const { decide } = require('../desktop/office/deliveries.cjs');

test('反复刷新只裁旧简报，交付和在途依据重开后仍可采纳', async () => {
  fs.mkdirSync('work/retention-tests', { recursive: true });
  const folder = fs.mkdtempSync(path.resolve('work/retention-tests/run-'));
  let store = await Store.open(folder);
  try {
    const svc = new Service(store, { getKey: () => '' });
    svc.s.sources = [];
    svc.s.runs = Array.from({ length: 65 }, (_, i) => ({
      id: `daily-${i}`,
      kind: 'daily',
      status: 'complete',
    }));
    svc.s.runs.push(
      { id: 'employee', botId: 'worker', specVersion: 1, status: 'complete' },
      { id: 'office', kind: 'trainer', status: 'complete' },
      { id: 'inflight', kind: 'daily', status: 'running' },
    );
    svc.s.briefs = [{ id: 'old-brief', runId: 'daily-64', ids: [] }];
    svc.s.deliveries = [
      {
        id: 'pending',
        runId: 'employee',
        botId: 'worker',
        specVersion: 1,
        schema: 'news.items.v1',
        status: 'pending',
        day: '2026-10-28',
        payload: {
          items: [
            {
              title: '已核验新闻',
              url: 'https://example.test/retained',
              source: '测试',
              publishedAt: '2026-10-27T03:00:00Z',
              evidence: '原始材料',
              summary: '摘要',
            },
          ],
        },
      },
    ];
    // A current daily job is reused; a referenced completed job must also survive pruning.
    assert.equal(svc.startRefresh(true).id, 'inflight');
    svc.s.runs.find((r) => r.id === 'inflight').kind = 'other-inflight';
    for (let n = 0; n < 3; n++) {
      svc.startRefresh(true);
      await new Promise(setImmediate);
    }
    for (const id of ['employee', 'office', 'inflight', 'daily-64'])
      assert(
        svc.s.runs.some((r) => r.id === id),
        id,
      );
    const referenced = new Set(svc.s.briefs.map((b) => b.runId));
    assert(svc.s.runs.filter((r) => r.kind === 'daily' && !referenced.has(r.id)).length <= 60);
    store.db.close();
    store = await Store.open(folder);
    const reopened = new Service(store, {});
    const result = decide(reopened, { id: 'pending', specVersion: 1, decision: 'accept' });
    assert.equal(result.added, 1);
    assert.equal(reopened.s.news[0].deliveryId, 'pending');
  } finally {
    store.db.close();
  }
});
