const fs = require('node:fs');
const path = require('node:path');
const initSqlJs = require('sql.js');
const { freshState, migrateState, SCHEMA_VERSION, id } = require('./core.cjs');
const { billingMonth } = require('./office/org.cjs');
const { resolveExecution } = require('./office/context.cjs');
const micros = (value) => Math.round(value * 1e6);
const total = (rows) =>
  rows.reduce(
    (sum, row) => sum + micros(row.status === 'reserved' ? row.reserved : row.cost || 0),
    0,
  );
class Store {
  static async open(folder) {
    fs.mkdirSync(folder, { recursive: true });
    const SQL = await initSqlJs();
    const file = path.join(folder, 'assistant.sqlite');
    let db, loadedFrom;
    for (const candidate of [file, file + '.bak']) {
      try {
        if (fs.existsSync(candidate)) {
          db = new SQL.Database(fs.readFileSync(candidate));
          db.exec('PRAGMA integrity_check');
          loadedFrom = candidate;
          break;
        }
      } catch {
        db = null;
      }
    }
    if (!db && fs.existsSync(file)) throw Error('本地数据库无法读取，请保留文件并从备份恢复。');
    db ||= new SQL.Database();
    db.run(
      'CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS usage (id TEXT PRIMARY KEY, month TEXT, kind TEXT, status TEXT, reserved REAL, cost REAL, details TEXT, created TEXT)',
    );
    const store = new Store();
    Object.assign(store, { db, file, folder });
    const rows = db.exec('SELECT body FROM state WHERE id=1');
    const previous = rows.length ? JSON.parse(rows[0].values[0][0]) : null;
    store.state = previous ? migrateState(previous) : freshState();
    if (previous && previous.schemaVersion < SCHEMA_VERSION)
      fs.copyFileSync(
        loadedFrom,
        path.join(
          folder,
          `before-migrate-v${previous.schemaVersion}-to-v${SCHEMA_VERSION}-${Date.now()}.sqlite`,
        ),
      );
    const columns = new Set(db.exec('PRAGMA table_info(usage)')[0].values.map((row) => row[1]));
    const additions = [
      ['wallet', "TEXT DEFAULT 'boss'"],
      ['bot_id', "TEXT DEFAULT ''"],
      ['run_id', "TEXT DEFAULT ''"],
    ];
    if (loadedFrom && additions.some(([name]) => !columns.has(name)))
      fs.copyFileSync(
        loadedFrom,
        path.join(folder, `before-migrate-usage-v4-${Date.now()}.sqlite`),
      );
    for (const [name, type] of additions)
      if (!columns.has(name)) db.run(`ALTER TABLE usage ADD COLUMN ${name} ${type}`);
    db.run("UPDATE usage SET status='unknown',cost=reserved WHERE status='reserved'");
    for (const r of store.state.runs)
      if (r.status === 'running') {
        r.status = 'interrupted';
        r.message = '上次关闭时更新中断，可重新尝试';
      }
    store.save();
    return store;
  }
  persist() {
    const tmp = this.file + '.' + id() + '.tmp';
    try {
      fs.writeFileSync(tmp, Buffer.from(this.db.export()));
      const now = Date.now();
      if (
        fs.existsSync(this.file) &&
        (this.lastBackupAt === undefined || now - this.lastBackupAt >= 600000)
      ) {
        const backup = this.file + '.' + id() + '.bak.tmp';
        try {
          fs.copyFileSync(this.file, backup);
          fs.renameSync(backup, this.file + '.bak');
        } finally {
          if (fs.existsSync(backup)) fs.unlinkSync(backup);
        }
        this.lastBackupAt = now;
      }
      for (let attempt = 0; ; attempt++) {
        try {
          fs.renameSync(tmp, this.file);
          break;
        } catch (error) {
          if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= 2) throw error;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * (attempt + 1));
        }
      }
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    }
  }

  save() {
    const before = this.db.exec('SELECT body FROM state WHERE id=1')[0]?.values[0]?.[0];
    this.db.run('INSERT OR REPLACE INTO state(id,body) VALUES(1,?)', [JSON.stringify(this.state)]);
    try {
      this.persist();
    } catch (error) {
      if (before === undefined) this.db.run('DELETE FROM state WHERE id=1');
      else this.db.run('UPDATE state SET body=? WHERE id=1', [before]);
      throw error;
    }
  }
  ledger() {
    const r = this.db.exec(
      'SELECT id,month,kind,status,reserved,cost,details,created,wallet,bot_id,run_id FROM usage ORDER BY created DESC',
    );
    return r.length
      ? r[0].values.map((v) => Object.fromEntries(r[0].columns.map((k, i) => [k, v[i]])))
      : [];
  }
  usage(month = billingMonth(), wallet) {
    const rows = this.ledger().filter(
      (row) => row.month === month && (!wallet || row.wallet === wallet),
    );
    return {
      month,
      spent: total(rows.filter((row) => row.status !== 'reserved')) / 1e6,
      reserved: total(rows.filter((row) => row.status === 'reserved')) / 1e6,
      rows,
    };
  }
  ensureMonth(now = new Date()) {
    const org = this.state.org,
      month = billingMonth(now);
    if (org.month === month) return;
    if (!org.month) {
      org.month = month;
      return;
    }
    const before = structuredClone(org);
    const previousMonth = org.month;
    const keys = Object.keys(org.wallets).filter((key) => !['pool', 'reserve'].includes(key));
    // All transfers use integer micro-yuan; carry is already part of effective quotas.
    for (const key of keys) {
      const carry = Math.min(micros(org.carryOver[key] || 0), micros(org.wallets[key]));
      org.wallets[key] = (micros(org.wallets[key]) - carry) / 1e6;
      org.wallets.pool = (micros(org.wallets.pool) + carry) / 1e6;
    }
    org.carryOver = {};
    for (const key of keys) {
      const base = micros(org.wallets[key]);
      const remaining = Math.max(
        0,
        micros(before.wallets[key] || 0) - total(this.usage(previousMonth, key).rows),
      );
      const carried = Math.min(base, remaining, micros(org.wallets.pool) + micros(org.unallocated));
      const fromUnallocated = Math.min(micros(org.unallocated), carried);
      org.unallocated = (micros(org.unallocated) - fromUnallocated) / 1e6;
      org.wallets.pool = (micros(org.wallets.pool) - carried + fromUnallocated) / 1e6;
      org.wallets[key] = (base + carried) / 1e6;
      if (carried > 0) org.carryOver[key] = carried / 1e6;
    }
    org.month = month;
    org.version++;
    org.realBalance = null;
    org.realBalanceAt = '';
    for (const bot of this.state.bots)
      if (`bot:${bot.id}` in org.wallets) bot.salary = org.wallets[`bot:${bot.id}`];
  }
  syncMonth(now = new Date()) {
    const org = this.state.org;
    if (org.month === billingMonth(now)) return false;
    const original = Object.getOwnPropertyDescriptors(org);
    const wallets = org.wallets,
      walletProps = Object.getOwnPropertyDescriptors(wallets);
    const salaries = this.state.bots.map((bot) => [
      bot,
      Object.getOwnPropertyDescriptor(bot, 'salary'),
    ]);
    try {
      this.ensureMonth(now);
      this.save();
      return true;
    } catch (error) {
      for (const key of Reflect.ownKeys(org)) if (!Object.hasOwn(original, key)) delete org[key];
      Object.defineProperties(org, original);
      for (const key of Reflect.ownKeys(wallets))
        if (!Object.hasOwn(walletProps, key)) delete wallets[key];
      Object.defineProperties(wallets, walletProps);
      for (const [bot, salary] of salaries) {
        if (salary) Object.defineProperty(bot, 'salary', salary);
        else delete bot.salary;
      }
      throw error;
    }
  }
  setBudget(value) {
    if (!Number.isFinite(value) || value < 0 || value > 50) throw Error('月预算须为0至50元');
    this.syncMonth();
    value = micros(value) / 1e6;
    const org = this.state.org;
    let reduction = Math.max(0, micros(org.budgetTotal) - micros(value));
    if (value >= org.budgetTotal)
      org.unallocated = (micros(org.unallocated) + micros(value) - micros(org.budgetTotal)) / 1e6;
    else {
      const keys = [
        'unallocated',
        'pool',
        'reserve',
        'boss',
        'trainer',
        'finance',
        'secretary',
        ...Object.keys(org.wallets)
          .filter((k) => k.startsWith('bot:'))
          .sort(),
      ];
      for (const key of keys) {
        const holder = key === 'unallocated' ? org : org.wallets;
        const taken = Math.min(micros(holder[key] || 0), reduction);
        holder[key] = (micros(holder[key] || 0) - taken) / 1e6;
        reduction -= taken;
      }
    }
    org.budgetTotal = value;
    org.version++;
    this.state.settings.monthlyBudget = value;
    for (const key of Object.keys(org.carryOver))
      org.carryOver[key] = Math.min(org.carryOver[key], org.wallets[key] || 0);
    for (const bot of this.state.bots)
      if (`bot:${bot.id}` in org.wallets) bot.salary = org.wallets[`bot:${bot.id}`];
  }
  reserve(kind, amount, options = {}) {
    if (!Number.isFinite(amount) || amount < 0) throw Error('预留金额无效');
    this.syncMonth();
    const ctx = resolveExecution(this.state, options);
    const org = this.state.org,
      quota = org.wallets[ctx.wallet];
    if (!Number.isFinite(quota)) throw Error('钱包未配置');
    const requested = Math.ceil(amount * 1e6);
    const all = this.usage(),
      wallet = this.usage(all.month, ctx.wallet);
    const limit = Math.min(org.budgetTotal, this.state.settings.monthlyBudget);
    if (total(all.rows) + requested > micros(limit))
      throw Error(`本月预算不足：上限¥${limit.toFixed(2)}。本地功能仍可使用。`);
    if (total(wallet.rows) + requested > micros(quota))
      throw Error(`本月该员工额度不足：上限¥${quota.toFixed(2)}。本地功能仍可使用。`);
    if (ctx.runId) {
      const runRows = this.ledger().filter((row) => row.run_id === ctx.runId);
      if (runRows.some((row) => row.wallet !== ctx.wallet || row.bot_id !== ctx.botId))
        throw Error('runId与执行身份不一致');
      if (
        !Number.isFinite(ctx.perRun) ||
        ctx.perRun < 0 ||
        total(runRows) + requested > micros(ctx.perRun)
      )
        throw Error('本轮预算不足，已停止');
    }
    const at = Date.parse(org.realBalanceAt);
    if (
      Number.isFinite(org.realBalance) &&
      Number.isFinite(at) &&
      Date.now() - at >= 0 &&
      Date.now() - at < 86400000
    ) {
      const since = this.ledger().filter(
        (row) =>
          row.status === 'reserved' ||
          (org.balancePendingIds || []).includes(row.id) ||
          Date.parse(row.created) >= at,
      );
      if (micros(org.realBalance) - total(since) < requested)
        throw Error('DeepSeek账户余额不足，请充值后再试');
    }
    const key = id();
    this.db.run(
      'INSERT INTO usage(id,month,kind,status,reserved,cost,details,created,wallet,bot_id,run_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      [
        key,
        all.month,
        kind,
        'reserved',
        requested / 1e6,
        0,
        options.priceSnapshot ? JSON.stringify({ price: options.priceSnapshot }) : '',
        new Date().toISOString(),
        ctx.wallet,
        ctx.botId,
        ctx.runId,
      ],
    );
    try {
      this.persist();
    } catch (error) {
      this.db.run('DELETE FROM usage WHERE id=?', [key]);
      throw error;
    }
    return key;
  }
  settle(key, cost, details = '', unknown = false) {
    if (!Number.isFinite(cost) || cost < 0) throw Error('结算金额无效');
    const previous = this.ledger().find((row) => row.id === key);
    if (!previous) throw Error('预留记录不存在');
    const nextStatus = unknown ? 'unknown' : 'settled';
    const rounded = micros(cost) / 1e6;
    if (previous.status !== 'reserved') {
      if (previous.cost === rounded && previous.status === nextStatus) return;
      throw Error('记录已结算，不能重复改写');
    }
    this.db.run('UPDATE usage SET status=?,cost=?,details=? WHERE id=?', [
      nextStatus,
      rounded,
      String(details).slice(0, 1000),
      key,
    ]);
    try {
      this.persist();
    } catch (error) {
      this.db.run('UPDATE usage SET status=?,cost=?,details=? WHERE id=?', [
        previous.status,
        previous.cost,
        previous.details,
        key,
      ]);
      throw error;
    }
  }
  view() {
    return { state: this.state, usage: this.usage() };
  }
}
module.exports = { Store };
