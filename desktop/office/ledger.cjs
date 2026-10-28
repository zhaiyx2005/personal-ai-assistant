const { freshBalance } = require('../bot/scheduler.cjs');
class Ledger {
  constructor(service, { now = () => new Date(), fetcher = (...args) => fetch(...args) } = {}) {
    Object.assign(this, { service, now, fetcher });
    this.pending = null;
  }
  invalidate() {
    Object.assign(this.service.s.org, {
      realBalance: null,
      realBalanceAt: '',
      realBalanceCheckedAt: '',
      realBalanceError: '余额待重新获取',
      balancePendingIds: [],
    });
    this.service.changed();
  }
  refresh({ force = false } = {}) {
    const org = this.service.s.org,
      now = Number(this.now());
    if (this.pending) return this.pending;
    if (!force && freshBalance(org, now) !== null)
      return Promise.resolve({ balance: org.realBalance, cached: true });
    const checked = Date.parse(org.realBalanceCheckedAt);
    if (!force && org.realBalanceError && now >= checked && now - checked < 60000)
      return Promise.resolve({ balance: null, error: org.realBalanceError, cached: true });
    this.pending = this.load().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }
  async load() {
    const org = this.service.s.org,
      started = this.now().toISOString(),
      key = this.service.ai.getKey();
    const pending = (this.service.store.ledger?.() || [])
      .filter((r) => r.status === 'reserved')
      .map((r) => r.id);
    try {
      if (!key) throw Error('未配置密钥');
      const response = await this.fetcher('https://api.deepseek.com/user/balance', {
        method: 'GET',
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw Error('余额接口不可用');
      const result = await response.json();
      const rows = result.balance_infos?.filter((x) => x.currency === 'CNY');
      const raw = rows?.[0]?.total_balance;
      if (
        typeof result.is_available !== 'boolean' ||
        rows?.length !== 1 ||
        typeof raw !== 'string' ||
        !/^\d+(?:\.\d+)?$/.test(raw) ||
        !Number.isFinite(Number(raw))
      )
        throw Error('余额结构无有效CNY');
      if (this.service.s.org !== org || this.service.ai.getKey() !== key)
        throw Error('账户或数据目录已改变');
      Object.assign(org, {
        realBalance: Number(raw),
        realBalanceAt: started,
        realBalanceCheckedAt: started,
        realBalanceError: '',
        balancePendingIds: pending,
      });
      this.service.changed();
      return { balance: org.realBalance, cached: false };
    } catch {
      if (this.service.s.org === org) {
        Object.assign(org, {
          realBalance: null,
          realBalanceAt: '',
          realBalanceCheckedAt: started,
          realBalanceError: '余额暂时无法获取，请检查密钥或网络后重试',
          balancePendingIds: [],
        });
        this.service.changed();
      }
      return { balance: null, error: '余额暂时无法获取' };
    }
  }
}
module.exports = { Ledger };
