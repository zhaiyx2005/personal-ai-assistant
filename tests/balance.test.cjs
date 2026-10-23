const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { Store } = require('../desktop/store.cjs'),
  { Service } = require('../desktop/service.cjs'),
  { Ledger } = require('../desktop/office/ledger.cjs');
async function fixture(t, fetcher) {
  fs.mkdirSync('work/balance-tests', { recursive: true });
  const folder = fs.mkdtempSync(path.resolve('work/balance-tests/db-'));
  const store = await Store.open(folder);
  t.after(() => {
    store.db.close();
    fs.rmSync(folder, { recursive: true, force: true });
  });
  const svc = new Service(store, { getKey: () => 'sk-fixture' });
  return { store, svc, ledger: new Ledger(svc, { fetcher }) };
}
test('CNY结构、24小时缓存与并发单飞，未知余额不显示0', async (t) => {
  let calls = 0;
  const { svc, ledger } = await fixture(t, async () => {
    calls++;
    return new Response(
      JSON.stringify({
        is_available: true,
        balance_infos: [{ currency: 'CNY', total_balance: '12.34' }],
      }),
    );
  });
  await Promise.all([ledger.refresh(), ledger.refresh()]);
  assert.equal(calls, 1);
  assert.equal(svc.s.org.realBalance, 12.34);
  await ledger.refresh();
  assert.equal(calls, 1);
  for (const data of [
    { is_available: true, balance_infos: [] },
    { is_available: true, balance_infos: [{ currency: 'USD', total_balance: '1' }] },
    { is_available: true, balance_infos: [{ currency: 'CNY', total_balance: 'NaN' }] },
  ]) {
    ledger.invalidate();
    ledger.fetcher = async () => new Response(JSON.stringify(data));
    await ledger.refresh();
    assert.equal(svc.s.org.realBalance, null);
  }
  ledger.invalidate();
  ledger.fetcher = async () => {
    throw Error('断网');
  };
  await ledger.refresh();
  assert.equal(svc.s.org.realBalance, null);
  assert(svc.s.org.realBalanceError);
});
test('余额获取前在途费用结算后仍扣除，快照边界与org版本重开保留', async (t) => {
  const { store, svc, ledger } = await fixture(
    t,
    async () =>
      new Response(
        JSON.stringify({
          is_available: true,
          balance_infos: [{ currency: 'CNY', total_balance: '0.1' }],
        }),
      ),
  );
  const key = store.reserve('余额前在途', 0.08);
  store.db.run("UPDATE usage SET created='2020-01-01T00:00:00Z' WHERE id=?", [key]);
  await ledger.refresh();
  store.settle(key, 0.08);
  assert.throws(() => store.reserve('后续', 0.03), /账户余额/);
  svc.s.org.version = 7;
  store.save();
  const reopened = await Store.open(store.folder);
  assert.equal(reopened.state.org.version, 7);
  assert.deepEqual(reopened.state.org.balancePendingIds, [key]);
  reopened.db.close();
});
