import { useState } from 'react';
import { useApp } from './App.jsx';
import { Button, PageHead, Field, Modal } from './ui.jsx';
const names = {
  boss: '本人',
  trainer: '培训员',
  finance: '财政员',
  secretary: '秘书',
  pool: '待分配专员池',
  reserve: '备用金',
};
const money = (value, digits = 2) => `¥${Number(value).toFixed(digits)}`;
function Allocation({ onClose }) {
  const { state, act, pending } = useApp();
  const [wallets, setWallets] = useState(() =>
      Object.fromEntries(
        [
          ...new Set([...Object.keys(state.org.wallets), ...state.bots.map((b) => 'bot:' + b.id)]),
        ].map((k) => [k, state.org.wallets[k] || 0]),
      ),
    ),
    [unallocated, setUnallocated] = useState(state.org.unallocated);
  const total = Object.values(wallets).reduce((sum, n) => sum + n, unallocated);
  return (
    <Modal title="提出钱包分配方案" onClose={onClose} wide>
      <form
        className="office-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act('salary.plan', {
            wallets,
            unallocated,
            rationale: '本人手动提出分配方案',
          });
          if (r) onClose();
        }}
      >
        <div className="office-fields">
          {Object.keys(wallets).map((k) => (
            <Field
              key={k}
              label={names[k] || state.bots.find((b) => 'bot:' + b.id === k)?.name || k}
            >
              <input
                type="number"
                min="0"
                max="50"
                step="0.01"
                value={wallets[k]}
                onChange={(e) => setWallets({ ...wallets, [k]: +e.target.value })}
              />
            </Field>
          ))}
          <Field label="未分配">
            <input
              type="number"
              min="0"
              max="50"
              step="0.01"
              value={unallocated}
              onChange={(e) => setUnallocated(+e.target.value)}
            />
          </Field>
        </div>
        <p>
          合计 ¥{total.toFixed(2)} / 月总限 ¥{state.org.budgetTotal.toFixed(2)}
        </p>
        <Button
          type="submit"
          primary
          busy={pending['salary.plan']}
          disabled={Math.abs(total - state.org.budgetTotal) > 0.000001}
        >
          生成待确认方案
        </Button>
        <p className="muted small">方案会进入收件箱，采纳后才划拨。手动提出方案不调用模型。</p>
      </form>
    </Modal>
  );
}
export function LedgerPage() {
  const { state, data, go, act, pending } = useApp();
  const [allocation, setAllocation] = useState(false);
  const [filter, setFilter] = useState('all'),
    [limit, setLimit] = useState(30);
  const org = state.org,
    usage = data.usage;
  const label = (key) =>
    key.startsWith('bot:')
      ? state.bots.find((b) => b.id === key.slice(4))?.name || key
      : names[key] || key;
  const at = Date.parse(org.realBalanceAt);
  const balance =
    typeof org.realBalance === 'number' &&
    Number.isFinite(at) &&
    Date.now() >= at &&
    Date.now() - at < 86400000 &&
    !org.realBalanceError
      ? org.realBalance
      : null;
  const amount = (r) => (r.status === 'reserved' ? r.reserved : r.cost);
  const rows = usage.rows.filter((r) => filter === 'all' || r.wallet === filter);
  const used = usage.spent + usage.reserved;
  return (
    <div className="office-page ledger-page">
      <PageHead title="账本" description={`${usage.month} · 全部钱包共同受月总额约束`}>
        <Button onClick={() => setAllocation(true)}>分配钱包</Button>
        <Button
          busy={pending['salary.plan']}
          disabled={!org.wallets.finance}
          onClick={() => act('salary.plan', { text: '按员工需要提出本月分配建议' })}
        >
          请财政员建议
        </Button>
        <Button onClick={() => go('settings', '模型与预算')}>调整月度上限</Button>
      </PageHead>
      {allocation && <Allocation onClose={() => setAllocation(false)} />}
      <div className="ledger-summary">
        <section className="ledger-answer">
          <span>本月可用额度</span>
          <strong className="num">{money(Math.max(0, org.budgetTotal - used), 6)}</strong>
          <small>总限 {money(org.budgetTotal)} · 结转已包含在钱包额度中</small>
        </section>
        <section>
          <span>本月保守费用</span>
          <strong className="num">{money(used, 6)}</strong>
          <small>
            已结算估算 {money(usage.spent, 6)} / 预留 {money(usage.reserved, 6)}
          </small>
        </section>
        <section>
          <span>DeepSeek账户余额</span>
          <Button
            busy={pending['balance.refresh']}
            onClick={() => act('balance.refresh', { force: true })}
          >
            查询余额
          </Button>
          <strong className={balance === null ? 'balance-unknown' : 'num'}>
            {balance === null ? '未知' : money(balance)}
          </strong>
          <small>
            {balance === null
              ? org.realBalanceError || '尚未获取账户余额'
              : new Date(at).toLocaleString('zh-CN')}
          </small>
          {balance !== null && balance < 10 && (
            <small className="office-warning">
              余额不足10元{balance < 3 ? '，定时员工已暂停运行' : ''}
            </small>
          )}
        </section>
      </div>
      <div className="ledger-grid">
        <section className="office-section">
          <header>
            <h2>钱包额度</h2>
            <span className="muted">额度 / 已用及预留</span>
          </header>
          <div className="wallet-list">
            {Object.entries(org.wallets).map(([key, quota]) => {
              const spent =
                usage.rows
                  .filter((r) => r.wallet === key)
                  .reduce((sum, r) => sum + Math.round(amount(r) * 1e6), 0) / 1e6;
              const overspent = spent > quota + 0.000001;
              return (
                <div key={key} className={`wallet-row ${overspent ? 'over-budget' : ''}`}>
                  <div>
                    <strong>{label(key)}</strong>
                    <span className="num">
                      {money(quota)} / {money(spent, 6)}
                    </span>
                  </div>
                  <div
                    className="wallet-track"
                    role="meter"
                    aria-label={`${label(key)}额度使用`}
                    aria-valuemin={0}
                    aria-valuemax={quota || 1}
                    aria-valuenow={Math.min(spent, quota || 1)}
                  >
                    <i
                      style={{ width: `${quota > 0 ? Math.min(100, (spent / quota) * 100) : 0}%` }}
                    />
                  </div>
                  <small>
                    {['pool', 'reserve'].includes(key)
                      ? '需本人确认划拨后使用'
                      : overspent
                        ? `已超出 ${money(spent - quota, 6)}`
                        : `剩余 ${money(quota - spent, 6)}`}
                    {org.carryOver[key] ? ` · 含结转 ${money(org.carryOver[key])}` : ''}
                  </small>
                </div>
              );
            })}
          </div>
          <p className="muted small">
            未分配 {money(org.unallocated)} · 所有钱包与未分配金额合计{' '}
            {money(Object.values(org.wallets).reduce((sum, n) => sum + n, org.unallocated))}
          </p>
        </section>
        <section className="office-section ledger-transactions">
          <header>
            <h2>本月流水</h2>
            <span>{rows.length} 笔</span>
          </header>
          <Field label="筛选钱包">
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setLimit(30);
              }}
            >
              <option value="all">全部钱包</option>
              {Object.keys(org.wallets).map((key) => (
                <option key={key} value={key}>
                  {label(key)}
                </option>
              ))}
            </select>
          </Field>
          <div className="office-table-wrap">
            <table className="office-table">
              <thead>
                <tr>
                  <th>调用与时间</th>
                  <th>钱包</th>
                  <th className="num">金额</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.kind}</strong>
                      <small>{new Date(r.created).toLocaleString('zh-CN')}</small>
                    </td>
                    <td>{label(r.wallet)}</td>
                    <td className="num">{money(amount(r), 6)}</td>
                    <td>
                      {r.status === 'reserved'
                        ? '预留中'
                        : r.status === 'unknown'
                          ? '结果未知'
                          : '用量估算'}
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={4}>本月还没有调用记录。产生费用后，会在这里保留流水。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {rows.length > limit && (
            <Button onClick={() => setLimit(limit + 30)}>
              查看更多（已显示 {limit} / {rows.length}）
            </Button>
          )}
          <p className="muted small">
            费用根据请求价格快照和接口用量估算；日历未知时按高峰价保守计算，与账户实扣可能有差异。
          </p>
        </section>
      </div>
    </div>
  );
}
