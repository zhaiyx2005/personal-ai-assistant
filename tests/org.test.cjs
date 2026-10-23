const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { withExecution } = require('../desktop/office/context.cjs');
const { billingMonth } = require('../desktop/office/org.cjs');
async function fixture(t) {
  const base = path.resolve('work/org-tests');
  fs.mkdirSync(base, { recursive: true });
  const folder = fs.mkdtempSync(path.join(base, 'wallet-'));
  const store = await Store.open(folder);
  t.after(() => {
    store.db.close();
    const real = fs.realpathSync(folder);
    assert.equal(path.dirname(real), fs.realpathSync(base));
    fs.rmSync(real, { recursive: true, force: true });
  });
  store.state.bots = ['a', 'b'].map((id) => ({
    id,
    status: 'active',
    permissions: 'propose',
    spec: { budget: { perRun: 0.4 } },
    salary: 1,
  }));
  store.state.org.wallets.pool -= 2;
  store.state.org.wallets['bot:a'] = 1;
  store.state.org.wallets['bot:b'] = 1;
  return store;
}
const scope = (id, runId, fn) => withExecution({ actor: 'bot', botId: id, runId }, fn);
test('员工钱包隔离，单轮累计限制在外呼前阻止超支，另一员工仍可用', async (t) => {
  const s = await fixture(t);
  scope('a', 'ra', () => s.reserve('first', 0.3));
  assert.throws(() => scope('a', 'ra', () => s.reserve('second', 0.2)), /本轮预算/);
  const paid = scope('b', 'rb', () => s.reserve('other', 0.2));
  s.settle(paid, 0.1);
  assert.equal(s.usage(undefined, 'bot:a').reserved, 0.3);
  assert.equal(s.usage(undefined, 'bot:b').spent, 0.1);
});
test('月钱包超限不影响其他钱包，但所有钱包共同受全局总限约束', async (t) => {
  const s = await fixture(t);
  s.state.org.wallets['bot:a'] = 0.1;
  s.state.org.wallets.pool += 0.9;
  assert.throws(() => scope('a', 'a1', () => s.reserve('too much', 0.2)), /员工额度/);
  scope('b', 'b1', () => s.reserve('allowed', 0.2));
  s.state.settings.monthlyBudget = 0.25;
  assert.throws(() => s.reserve('global', 0.1), /预算不足/);
});
test('暂停、只读、恢复待确认及未知钱包均不得消费', async (t) => {
  const s = await fixture(t);
  for (const extra of [
    { status: 'paused' },
    { status: 'active', permissions: 'read' },
    { permissions: 'propose', restoreNeedsApproval: true },
  ]) {
    Object.assign(s.state.bots[0], extra);
    assert.throws(() => scope('a', 'r', () => s.reserve('blocked', 0.01)), /权限|暂停/);
  }
  assert.throws(() => s.reserve('unknown', 0.1, { wallet: 'missing' }), /钱包/);
  assert.equal(s.ledger().length, 0);
});
test('交错await不串员工身份和runId，调用方不能覆盖作用域的钱包', async (t) => {
  const s = await fixture(t);
  const keys = await Promise.all(
    ['a', 'b'].map((id) =>
      scope(id, 'run-' + id, async () => {
        await new Promise((r) => setTimeout(r, id === 'a' ? 15 : 5));
        assert.throws(() => s.reserve('forged', 0.01, { wallet: 'boss' }), /覆盖/);
        return s.reserve('scope-' + id, 0.1);
      }),
    ),
  );
  for (let i = 0; i < 2; i++) {
    const row = s.ledger().find((r) => r.id === keys[i]);
    const id = ['a', 'b'][i];
    assert.equal(row.bot_id, id);
    assert.equal(row.wallet, 'bot:' + id);
    assert.equal(row.run_id, 'run-' + id);
  }
});
test('结转包含在有效额度中且守恒，不叠加突破全局月总额，月切换幂等', async (t) => {
  const s = await fixture(t);
  s.state.org.month = '2026-09';
  s.state.org.carryOver = {};
  s.ensureMonth(new Date('2026-10-23T00:00:00Z'));
  const org = structuredClone(s.state.org);
  assert.equal(org.month, '2026-10');
  assert.ok(org.carryOver.boss > 0);
  assert.equal(
    Number((Object.values(org.wallets).reduce((a, b) => a + b, 0) + org.unallocated).toFixed(6)),
    22,
  );
  s.ensureMonth(new Date('2026-10-24T00:00:00Z'));
  assert.deepEqual(s.state.org, org);
  assert.equal(billingMonth(new Date('2026-10-31T16:00:00Z')), '2026-11');
});
test('预留落盘失败回滚行；结算落盘失败恢复预留；重试不重复扣费', async (t) => {
  const s = await fixture(t);
  const persist = s.persist.bind(s);
  s.persist = () => {
    throw Error('disk fixture');
  };
  assert.throws(() => s.reserve('failed', 0.1), /disk/);
  assert.equal(s.ledger().length, 0);
  s.persist = persist;
  const key = s.reserve('ok', 0.1);
  s.persist = () => {
    throw Error('disk fixture');
  };
  assert.throws(() => s.settle(key, 0.05), /disk/);
  assert.equal(s.ledger()[0].status, 'reserved');
  s.persist = persist;
  s.settle(key, 0.05);
  s.settle(key, 0.05);
  assert.equal(s.usage().spent, 0.05);
  assert.throws(() => s.settle(key, 0.06), /重复/);
});
test('降低总预算到0会停止新支出、分配仍守恒，不减少历史费用', async (t) => {
  const s = await fixture(t);
  const key = s.reserve('already', 0.1);
  s.settle(key, 0.05);
  s.setBudget(0);
  assert.equal(s.state.settings.monthlyBudget, 0);
  assert.equal(s.state.org.budgetTotal, 0);
  assert.equal(
    Object.values(s.state.org.wallets).reduce((a, b) => a + b, 0) + s.state.org.unallocated,
    0,
  );
  assert.equal(s.usage().spent, 0.05);
  assert.throws(() => s.reserve('blocked', 0.01), /预算不足/);
});
test('余额快照扣除在途及后续消费，并发不能各自用同一笔余额', async (t) => {
  const s = await fixture(t);
  s.state.org.realBalance = 0.15;
  s.state.org.realBalanceAt = new Date(Date.now() - 1000).toISOString();
  s.reserve('first', 0.1);
  assert.throws(() => s.reserve('second', 0.1), /账户余额/);
});
test('多次开库幂等补usage列，旧费用归boss且run列为空', async (t) => {
  const s = await fixture(t);
  const row = s.reserve('legacy', 0.1);
  s.settle(row, 0.05);
  s.db.run('ALTER TABLE usage DROP COLUMN run_id');
  s.db.run('ALTER TABLE usage DROP COLUMN bot_id');
  s.db.run('ALTER TABLE usage DROP COLUMN wallet');
  s.persist();
  const opened = await Store.open(s.folder);
  try {
    const old = opened.ledger()[0];
    assert.equal(old.wallet, 'boss');
    assert.equal(old.run_id, '');
    assert.equal(opened.usage().spent, 0.05);
  } finally {
    opened.db.close();
  }
});

test('Windows短暂EPERM最多重试两次，成功后文件可读取', async (t) => {
  const s = await fixture(t);
  const rename = fs.renameSync;
  let attempts = 0;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === s.file && ++attempts <= 2)
      throw Object.assign(Error('sharing fixture'), { code: 'EPERM' });
    return rename(from, to);
  });
  s.persist();
  assert.equal(attempts, 3);
  assert.ok(fs.readFileSync(s.file).length > 0);
});
test('持续替换失败明确报错且保留原数据库，临时文件清理', async (t) => {
  const s = await fixture(t);
  const before = fs.readFileSync(s.file),
    rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === s.file) throw Object.assign(Error('persistent sharing fixture'), { code: 'EPERM' });
    return rename(from, to);
  });
  assert.throws(() => s.persist(), /persistent sharing/);
  assert.deepEqual(fs.readFileSync(s.file), before);
  assert.equal(fs.readdirSync(s.folder).filter((n) => n.endsWith('.tmp')).length, 0);
});

test('多次跨月和小数调额保持微元守恒，无负零钱且可再次加载', async (t) => {
  const s = await fixture(t);
  for (const month of [1, 2, 3, 4, 5]) {
    s.ensureMonth(new Date(`2027-${String(month).padStart(2, '0')}-01T00:00:00Z`));
    for (const budget of [21.123456, 22, 10.1, 22]) {
      s.setBudget(budget);
      s.save();
      const org = s.state.org;
      assert.ok(Object.values(org.wallets).every((v) => v >= 0));
      assert.ok(org.unallocated >= 0);
      const sum =
        Object.values(org.wallets).reduce((a, b) => a + Math.round(b * 1e6), 0) +
        Math.round(org.unallocated * 1e6);
      assert.equal(sum, Math.round(budget * 1e6));
    }
  }
  const next = await Store.open(s.folder);
  next.db.close();
});
test('未知内部actor不得退回boss消费', async (t) => {
  const s = await fixture(t);
  assert.throws(
    () => withExecution({ actor: 'unregistered' }, () => s.reserve('bad', 0.1)),
    /未知执行身份/,
  );
  assert.equal(s.ledger().length, 0);
});
