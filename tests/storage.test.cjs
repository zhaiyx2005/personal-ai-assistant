const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { newTask, confirmTasks } = require('../desktop/core.cjs');
const {
  configuredDataDirectory,
  validateDestination,
  copyDataDirectory,
  saveDataDirectory,
} = require('../desktop/storage.cjs');
function sandbox(t) {
  const base = path.resolve(__dirname, '../work/storage-tests');
  fs.mkdirSync(base, { recursive: true });
  const parent = fs.realpathSync(base);
  const root = fs.mkdtempSync(path.join(parent, 'assistant-storage-test-'));
  t.after(() => {
    const resolved = fs.realpathSync(root);
    assert.equal(path.dirname(resolved), parent);
    assert.ok(path.basename(resolved).startsWith('assistant-storage-test-'));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return root;
}

test('storage migration retains tasks, manual priority, ledger, encrypted key and models after reopening', async (t) => {
  const root = sandbox(t),
    source = path.join(root, 'original'),
    target = path.join(root, 'new-location');
  fs.mkdirSync(target);
  const old = await Store.open(source);
  const task = newTask({
    title: '迁移测试任务',
    minutes: 45,
    important: true,
    urgent: false,
    manualPriority: true,
  });
  old.state.tasks.push(task);
  confirmTasks(old.state, [task.id]);
  old.save();
  const entry = old.reserve('migration-test', 0.2);
  old.settle(entry, 0.123, '已计费用');
  fs.writeFileSync(path.join(source, 'api-key.bin'), Buffer.from([19, 12, 0, 255, 86]));
  fs.mkdirSync(path.join(source, 'models', 'sample'), { recursive: true });
  fs.writeFileSync(path.join(source, 'models', 'sample', 'model.onnx'), 'model-fixture');
  fs.mkdirSync(path.join(source, 'Cache'));
  fs.writeFileSync(path.join(source, 'Cache', 'cache-data'), 'browser cache stays in profile');
  fs.mkdirSync(path.join(source, 'temporary-media'));
  fs.writeFileSync(path.join(source, 'temporary-media', 'recording.webm'), 'temporary');
  const moved = await copyDataDirectory(source, target);
  assert.equal(moved.directory, fs.realpathSync(target));
  assert.deepEqual(
    fs.readFileSync(path.join(target, 'api-key.bin')),
    fs.readFileSync(path.join(source, 'api-key.bin')),
  );
  assert.equal(
    fs.readFileSync(path.join(target, 'models', 'sample', 'model.onnx'), 'utf8'),
    'model-fixture',
  );
  assert.equal(fs.existsSync(path.join(target, 'Cache')), false);
  assert.equal(fs.existsSync(path.join(target, 'temporary-media')), false);
  await saveDataDirectory(source, target);
  const reopened = await Store.open(configuredDataDirectory(source));
  assert.equal(reopened.state.tasks[0].title, task.title);
  assert.equal(reopened.state.tasks[0].manualPriority, true);
  assert.equal(reopened.state.assignments[0].taskId, task.id);
  assert.equal(reopened.usage().spent, 0.123);
  assert.equal(fs.existsSync(path.join(source, 'assistant.sqlite')), true);
  reopened.db.close();
  old.db.close();
});

test('storage migration refuses populated destinations without overwriting any records', async (t) => {
  const root = sandbox(t),
    source = path.join(root, 'original'),
    target = path.join(root, 'occupied');
  fs.mkdirSync(source);
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(source, 'assistant.sqlite'), 'source');
  fs.writeFileSync(path.join(target, 'assistant.sqlite'), 'existing');
  await assert.rejects(copyDataDirectory(source, target), /空文件夹/);
  assert.equal(fs.readFileSync(path.join(target, 'assistant.sqlite'), 'utf8'), 'existing');
  assert.equal(fs.readFileSync(path.join(source, 'assistant.sqlite'), 'utf8'), 'source');
  assert.equal(configuredDataDirectory(source), source);
});

test('storage migration refuses nested, identical and relative paths', async (t) => {
  const root = sandbox(t),
    source = path.join(root, 'source');
  fs.mkdirSync(source);
  fs.mkdirSync(path.join(source, 'nested'));
  await assert.rejects(validateDestination(source, source), /相同/);
  await assert.rejects(validateDestination(source, path.join(source, 'nested')), /内部/);
  await assert.rejects(validateDestination(source, root), /父目录/);
  await assert.rejects(validateDestination(source, 'relative-folder'), /绝对目录/);
});

test('unavailable relocated data is reported instead of silently opening a blank database', async (t) => {
  const root = sandbox(t),
    source = path.join(root, 'source');
  fs.mkdirSync(source);
  await saveDataDirectory(source, path.join(root, 'offline-drive'));
  assert.throws(() => configuredDataDirectory(source), /不可访问/);
  fs.writeFileSync(path.join(source, 'storage-location.json'), '{broken');
  assert.throws(() => configuredDataDirectory(source), /配置无法读取/);
});
