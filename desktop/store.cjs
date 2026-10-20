const fs = require('node:fs');
const path = require('node:path');
const initSqlJs = require('sql.js');
const { freshState, migrateState, SCHEMA_VERSION, id, day } = require('./core.cjs');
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
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, Buffer.from(this.db.export()));
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
    fs.renameSync(tmp, this.file);
  }
  save() {
    this.db.run('INSERT OR REPLACE INTO state(id,body) VALUES(1,?)', [JSON.stringify(this.state)]);
    this.persist();
  }
  ledger() {
    const r = this.db.exec(
      'SELECT id,month,kind,status,reserved,cost,details,created FROM usage ORDER BY created DESC',
    );
    return r.length
      ? r[0].values.map((v) => Object.fromEntries(r[0].columns.map((k, i) => [k, v[i]])))
      : [];
  }
  usage(month = day().slice(0, 7)) {
    const rows = this.ledger().filter((x) => x.month === month);
    return {
      month,
      spent: rows.reduce((n, x) => n + (x.status === 'reserved' ? 0 : x.cost || 0), 0),
      reserved: rows.reduce((n, x) => n + (x.status === 'reserved' ? x.reserved : 0), 0),
      rows,
    };
  }
  reserve(kind, amount) {
    const usage = this.usage(),
      limit = this.state.settings.monthlyBudget;
    if (usage.spent + usage.reserved + amount > limit + 1e-9)
      throw Error(
        `本月预算不足：上限¥${limit.toFixed(2)}，已支出和预留¥${(usage.spent + usage.reserved).toFixed(3)}。本地功能仍可使用。`,
      );
    const key = id();
    this.db.run('INSERT INTO usage VALUES(?,?,?,?,?,?,?,?)', [
      key,
      usage.month,
      kind,
      'reserved',
      amount,
      0,
      '',
      new Date().toISOString(),
    ]);
    this.persist();
    return key;
  }
  settle(key, cost, details = '', unknown = false) {
    this.db.run('UPDATE usage SET status=?,cost=?,details=? WHERE id=?', [
      unknown ? 'unknown' : 'settled',
      cost,
      String(details).slice(0, 1000),
      key,
    ]);
    this.persist();
  }
  view() {
    return { state: this.state, usage: this.usage() };
  }
}
module.exports = { Store };
