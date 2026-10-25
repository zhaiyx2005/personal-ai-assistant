// Explicit Electron lifecycle smoke; uses a new database and no API key.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Store } = require('../desktop/store.cjs');
async function main() {
  const root = path.resolve(__dirname, '..'),
    base = path.join(root, 'work', 'background-checks');
  fs.mkdirSync(base, { recursive: true });
  const folder = fs.mkdtempSync(path.join(base, 'no-jobs-')),
    store = await Store.open(folder);
  store.state.settings.autoRefresh = false;
  store.state.settings.morningNewsEnabled = false;
  store.state.settings.morningNewsAutoStart = false;
  store.state.sources = [];
  store.state.newsSources = [];
  store.state.org.secretary.enabled = false;
  store.state.bots = [];
  store.save();
  store.db.close();
  const env = { ...process.env, ASSISTANT_DATA_DIR: folder };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ASSISTANT_DEV_URL;
  const executable = process.argv[2] ? path.resolve(process.argv[2]) : require('electron'),
    args = process.argv[2] ? [] : [root];
  const start = Date.now(),
    result = spawnSync(executable, [...args, '--background', '--disable-gpu'], {
      cwd: root,
      env,
      windowsHide: true,
      encoding: 'utf8',
      timeout: 20000,
    });
  const report = {
    folder,
    executable,
    status: result.status,
    error: result.error?.code || '',
    elapsedMs: Date.now() - start,
  };
  fs.writeFileSync(path.join(folder, 'stderr.log'), result.stderr || '');
  fs.writeFileSync(path.join(base, 'last-result.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  assert(!fs.existsSync(path.join(folder, 'api-key.bin')));
  const reopened = await Store.open(folder);
  assert.equal(reopened.state.bots.length, 0);
  assert.equal(reopened.ledger().length, 0);
  reopened.db.close();
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
