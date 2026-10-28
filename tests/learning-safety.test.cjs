const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const { freshState, safeRestore } = require('../desktop/core.cjs');
const learn = require('../desktop/learn.cjs');

test('备份拒绝跨平台危险教材路径、科目ID及课程路径组件', () => {
  for (const file of [
    '../../../outside.txt',
    '..\\..\\outside.txt',
    'C:\\outside.txt',
    '/outside.txt',
    '\\\\server\\share\\file',
    '\\\\?\\C:\\file',
    '源文件/x.txt:stream',
  ]) {
    const s = freshState(),
      subject = learn.newSubject({ name: '安全科目' });
    subject.materials.push({ file });
    s.subjects = [subject];
    assert.throws(() => safeRestore(s), /学习.*路径/);
  }
  for (const edit of [
    (s) => {
      s.id = '../../outside';
    },
    (s) => {
      s.lessons = [{ code: '../outside', date: '2026-10-28' }];
    },
  ]) {
    const s = freshState(),
      subject = learn.newSubject({ name: '安全' });
    edit(subject);
    s.subjects = [subject];
    assert.throws(() => safeRestore(s), /学习.*路径/);
  }
});
test('读取只允许受管教材，越界与junction明确拒绝；合法文件重开仍可读', async () => {
  fs.mkdirSync('work/learning-safety', { recursive: true });
  const base = fs.mkdtempSync(path.resolve('work/learning-safety/case-'));
  const store = await Store.open(path.join(base, 'data'));
  try {
    const svc = new Service(store, {});
    const { subjectId } = await svc.action('learn.subject.save', { name: '安全科目' });
    const subject = svc.requireLearn(subjectId),
      dir = svc.learnDir(subject);
    const outside = path.join(base, 'outside-sentinel.txt');
    fs.writeFileSync(outside, 'HARMLESS_OUTSIDE_FILE_SENTINEL');
    subject.materials.push({ name: '越界样例', file: path.relative(dir, outside) });
    await assert.rejects(svc.readMaterials(subject, 60000), /学习.*路径/);
    const external = path.join(base, 'external');
    fs.mkdirSync(external);
    fs.writeFileSync(path.join(external, 'sentinel.txt'), 'HARMLESS_OUTSIDE_FILE_SENTINEL');
    fs.symlinkSync(external, path.join(dir, '链接'), 'junction');
    subject.materials[0].file = '链接/sentinel.txt';
    await assert.rejects(svc.readMaterials(subject, 60000), /学习.*路径/);
    assert.throws(() => safeRestore(store.state, { dataRoot: store.folder }), /学习.*路径/);
    subject.materials = [];
    await svc.action('learn.material.add', { subjectId, text: '合法教材全文', name: '安全' });
    store.save();
    const reopened = await Store.open(store.folder);
    try {
      assert.match(
        await new Service(reopened, {}).readMaterials(reopened.state.subjects[0], 60000),
        /合法教材全文/,
      );
    } finally {
      reopened.db.close();
    }
    subject.lessons = [{ code: '../outside', date: '2026-10-28', files: {} }];
    await assert.rejects(svc.writeLessonFiles(subject, subject.lessons[0]), /学习.*路径/);
  } finally {
    store.db.close();
  }
});
test('备份只保留课程内容，不信任绝对文件投影，恢复后由受管路径重建', () => {
  const s = freshState(),
    subject = learn.newSubject({ name: '科目' });
  subject.lessons = [
    { code: 'D001', date: '2026-10-28', title: '课程', files: { htmlCompact: 'C:\\outside.html' } },
  ];
  subject.maps = [{ file: 'C:\\outside.svg' }];
  s.subjects = [subject];
  const restored = safeRestore(s);
  assert.deepEqual(restored.subjects[0].lessons[0].files, {});
  assert.equal(restored.subjects[0].maps[0].file, '');
  assert.equal(restored.subjects[0].lessons[0].title, '课程');
});
