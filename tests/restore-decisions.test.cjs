const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const { safeRestore, day } = require('../desktop/core.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
for (const type of ['news-accept', 'news-reject', 'staff', 'salary', 'overtime', 'approve']) {
  test(`恢复旧备份保留${type}终态与已生效投影，重放不再次应用`, async () => {
    fs.mkdirSync('work/restore-decisions', { recursive: true });
    const folder = fs.mkdtempSync(path.resolve('work/restore-decisions/db-'));
    let store = await Store.open(folder);
    try {
      let svc = new Service(store, {});
      svc.snapshot();
      let action = 'delivery.decide',
        args,
        check;
      if (type === 'salary') {
        const result = await svc.action('salary.plan', {
          wallets: { ...svc.s.org.wallets, boss: 7.5, pool: 9 },
          unallocated: 1,
        });
        args = { id: result.deliveryId, specVersion: 1, decision: 'accept' };
        check = () => assert.equal(svc.s.org.wallets.pool, 9);
      } else if (type === 'overtime' || type === 'approve') {
        const bot = migratedNewsBot(svc.s.settings);
        bot.revision = 'restore';
        svc.s.bots = [bot];
        if (type === 'overtime') {
          bot.status = 'active';
          bot.permissions = 'propose';
          const result = await svc.action('overtime.request', { botId: bot.id, amount: 0.2 });
          args = { id: result.deliveryId, specVersion: 1, decision: 'accept' };
          check = () => assert.equal(svc.s.org.wallets['bot:bot_news'], 0.2);
        } else {
          action = 'bot.approve';
          args = {
            id: bot.id,
            baseVersion: 1,
            revision: bot.revision,
            permissions: 'propose',
            salary: 3,
            takeover: true,
          };
          check = () => assert.equal(svc.s.org.wallets['bot:bot_news'], 3);
        }
      } else {
        const draft = migratedNewsBot(svc.s.settings);
        svc.s.deliveries = [
          {
            id: 'd',
            specVersion: 1,
            botId: '',
            day: day(),
            createdAt: new Date().toISOString(),
            status: 'pending',
            schema: type === 'staff' ? 'staff.draft.v1' : 'news.items.v1',
            payload:
              type === 'staff'
                ? { draft: { name: '恢复员工', kind: 'news', spec: draft.spec } }
                : {
                    items: [
                      {
                        title: '有效新闻',
                        url: 'https://example.test/restored',
                        evidence: '原文',
                        summary: '摘要',
                        publishedAt: new Date().toISOString(),
                      },
                    ],
                  },
          },
        ];
        args = { id: 'd', specVersion: 1, decision: type === 'news-reject' ? 'reject' : 'accept' };
        check = () =>
          type === 'staff'
            ? assert.equal(svc.s.bots.filter((b) => b.name === '恢复员工').length, 1)
            : assert.equal(svc.s.news.length, type === 'news-reject' ? 0 : 1);
      }
      const backup = structuredClone(svc.s);
      const result = await svc.action(action, args);
      check();
      const money = structuredClone(svc.s.org.wallets);
      const usage = store.reserve('仅隔离本地流水', 0.001);
      store.settle(usage, 0.001);
      const ledger = store.ledger();
      store.state = safeRestore(backup, { currentState: svc.s, dataRoot: store.folder });
      store.save();
      store.db.close();
      store = await Store.open(folder);
      svc = new Service(store, {});
      check();
      assert.deepEqual(store.ledger(), ledger);
      if (type === 'approve') {
        assert.deepEqual(svc.s.org.wallets, money);
        assert.equal(svc.s.bots[0].restoreNeedsApproval, true);
        assert.equal(svc.s.bots[0].status, 'paused');
      } else {
        const d = svc.s.deliveries.find((d) => d.id === args.id);
        assert.equal(d.status, args.decision === 'reject' ? 'rejected' : 'accepted');
        assert.deepEqual(await svc.action(action, args), result);
        check();
        await assert.rejects(
          svc.action(action, {
            ...args,
            decision: args.decision === 'reject' ? 'accept' : 'reject',
          }),
          /相反/,
        );
        if (['salary', 'overtime'].includes(type)) assert.deepEqual(svc.s.org.wallets, money);
      }
    } finally {
      store.db.close();
    }
  });
}
