const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { newTask, confirmTasks } = require('../desktop/core.cjs');
const { Service } = require('../desktop/service.cjs');
const { normalizeLesson } = require('../desktop/learn.cjs');
const {
  configuredDataDirectory,
  validateDestination,
  copyDataDirectory,
  saveDataDirectory,
  relocateLearningFiles,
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

test('迁移学习资料后，课程、教材与思维导图从新目录读取，重启仍保留路径', async (t) => {
  const root = sandbox(t);
  const source = path.join(root, '原始数据');
  const target = path.join(root, '新的中文数据目录');
  fs.mkdirSync(target);
  const old = await Store.open(source);
  const ai = { getKey: () => '', json: async () => assert.fail('迁移测试不调用 API') };
  const service = new Service(old, ai);
  const { subjectId } = await service.action('learn.subject.save', { name: 'Python 学习' });
  const subject = service.requireLearn(subjectId);
  await service.action('learn.material.add', {
    subjectId,
    name: '教材样例',
    text: '列表是有序的元素集合，索引从零开始。',
  });
  const lesson = normalizeLesson({
    title: '列表与索引',
    units: [
      {
        title: '读取元素',
        concept: '下标表示元素在序列中的位置。',
        example: {
          question: 'a = [3, 5]，a[0] 是多少？',
          steps: [
            { text: '定位下标 0。', why: '索引从零开始。' },
            { text: '读取第一个元素，结果为 3。', why: '下标 0 对应第一个元素。' },
          ],
        },
      },
    ],
  });
  subject.lessons.push(lesson);
  await service.writeLessonFiles(subject, lesson);
  lesson.files.pdfCompact = path.join(lesson.files.dir, '中文课程.pdf');
  fs.writeFileSync(lesson.files.pdfCompact, 'PDF-copy-fixture');
  const { file: oldMap } = await service.action('learn.map.generate', {
    subjectId,
    lessonId: lesson.id,
  });
  const oldFiles = { ...lesson.files };
  const oldMaterial = { ...subject.materials[0] };
  const oldFolder = subject.folder;
  old.save();

  await copyDataDirectory(source, target);
  const moved = await Store.open(target);
  relocateLearningFiles(moved.state, source, target);
  const next = new Service(moved, ai);
  const nextFiles = await next.action('learn.files', { subjectId, lessonId: lesson.id });
  for (const [key, file] of Object.entries(oldFiles)) {
    if (!file) continue;
    const expected = path.join(target, path.relative(source, file));
    assert.equal(nextFiles[key], expected);
    if (key !== 'dir') assert.deepEqual(fs.readFileSync(expected), fs.readFileSync(file));
  }
  const nextSubject = next.requireLearn(subjectId);
  assert.equal(nextSubject.maps[0].file, path.join(target, path.relative(source, oldMap)));
  assert.deepEqual(fs.readFileSync(nextSubject.maps[0].file), fs.readFileSync(oldMap));
  assert.deepEqual(nextSubject.materials[0], oldMaterial);
  assert.equal(nextSubject.folder, oldFolder);
  assert.match(await next.readMaterials(nextSubject, 1000), /索引从零开始/);

  await saveDataDirectory(source, target);
  moved.db.close();
  const reopened = await Store.open(configuredDataDirectory(source));
  assert.equal(reopened.state.subjects[0].maps[0].file, nextSubject.maps[0].file);
  assert.deepEqual(reopened.state.subjects[0].lessons[0].files, nextFiles);
  assert.equal(subject.maps[0].file, oldMap);
  assert.equal(fs.existsSync(oldFiles.htmlCompact), true);
  reopened.db.close();
  old.db.close();
});

test('迁移只更新原学习目录下的绝对路径，不重写相邻目录或相对记录', (t) => {
  const root = sandbox(t);
  const source = path.join(root, 'original');
  const target = path.join(root, 'new-location');
  const outside = path.join(source, 'learning-other', 'notes.md');
  const state = {
    subjects: [
      {
        lessons: [
          {
            files: {
              htmlCompact: path.join(source, 'learning', '课程', '紧凑.html'),
              external: outside,
              relative: '源文件/教材.txt',
              empty: '',
            },
          },
        ],
        maps: [
          { file: path.join(source, 'learning', '课程', '总结.svg') },
          { file: outside },
          { file: '源文件/总结.svg' },
        ],
      },
    ],
  };
  relocateLearningFiles(state, source, target);
  const subject = state.subjects[0];
  assert.equal(
    subject.lessons[0].files.htmlCompact,
    path.join(target, 'learning', '课程', '紧凑.html'),
  );
  assert.equal(subject.lessons[0].files.external, outside);
  assert.equal(subject.lessons[0].files.relative, '源文件/教材.txt');
  assert.equal(subject.lessons[0].files.empty, '');
  assert.equal(subject.maps[0].file, path.join(target, 'learning', '课程', '总结.svg'));
  assert.equal(subject.maps[1].file, outside);
  assert.equal(subject.maps[2].file, '源文件/总结.svg');
});
