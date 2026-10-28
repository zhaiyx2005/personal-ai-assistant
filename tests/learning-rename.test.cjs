const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const { copyDataDirectory, relocateLearningFiles } = require('../desktop/storage.cjs');
const learn = require('../desktop/learn.cjs');
async function fixture() {
  fs.mkdirSync('work/learning-rename', { recursive: true });
  const base = fs.mkdtempSync(path.resolve('work/learning-rename/db-'));
  const store = await Store.open(path.join(base, 'data')),
    svc = new Service(store, {});
  const { subjectId } = await svc.action('learn.subject.save', { name: 'Original subject' });
  await svc.action('learn.material.add', {
    subjectId,
    name: '完整教材',
    text: 'A'.repeat(2500) + 'FULL_MATERIAL_END_SENTINEL',
  });
  return { base, store, svc, subjectId };
}
test('科目多次改名、重开与搬迁后全文、课程、导图和PDF关联仍保留', async () => {
  const f = await fixture();
  let store = f.store,
    svc = f.svc;
  try {
    let subject = svc.requireLearn(f.subjectId),
      folder = subject.folder;
    const lesson = learn.normalizeLesson({
      title: '保留课程',
      units: [
        {
          title: '知识',
          concept: '内容',
          example: {
            question: '问题',
            steps: [
              { text: '步骤一', why: '依据一' },
              { text: '步骤二', why: '依据二' },
            ],
          },
        },
      ],
    });
    subject.lessons.push(lesson);
    await svc.writeLessonFiles(subject, lesson);
    lesson.files.pdfCompact = path.join(lesson.files.dir, '保留.pdf');
    fs.writeFileSync(lesson.files.pdfCompact, 'HARMLESS_PDF_FIXTURE');
    await svc.action('learn.map.generate', { subjectId: subject.id, lessonId: lesson.id });
    svc.changed();
    for (const name of ['Renamed subject', '再次改名']) {
      await svc.action('learn.subject.save', { id: subject.id, name });
      assert.equal(subject.folder, folder);
      assert.match(await svc.readMaterials(subject, 60000), /FULL_MATERIAL_END_SENTINEL/);
    }
    store.db.close();
    store = await Store.open(path.join(f.base, 'data'));
    svc = new Service(store, {});
    subject = svc.requireLearn(f.subjectId);
    assert.equal(subject.folder, folder);
    assert.match(await svc.readMaterials(subject, 60000), /FULL_MATERIAL_END_SENTINEL/);
    const movedPath = path.join(f.base, 'moved');
    fs.mkdirSync(movedPath);
    await copyDataDirectory(store.folder, movedPath);
    const moved = await Store.open(movedPath);
    try {
      relocateLearningFiles(moved.state, store.folder, movedPath);
      const next = new Service(moved, {});
      await next.action('learn.subject.save', { id: subject.id, name: '迁移后改名' });
      const kept = next.requireLearn(subject.id);
      assert.equal(kept.folder, folder);
      assert.match(await next.readMaterials(kept, 60000), /FULL_MATERIAL_END_SENTINEL/);
      const files = await next.action('learn.files', {
        subjectId: subject.id,
        lessonId: lesson.id,
      });
      assert.match(fs.readFileSync(files.htmlCompact, 'utf8'), /保留课程/);
      assert.equal(fs.readFileSync(files.pdfCompact, 'utf8'), 'HARMLESS_PDF_FIXTURE');
      assert(fs.existsSync(kept.maps[0].file));
    } finally {
      moved.db.close();
    }
  } finally {
    store.db.close();
  }
});
test('改名文件写入失败保留原元数据与原教材，不生成半个改名状态', async () => {
  const f = await fixture();
  try {
    const subject = f.svc.requireLearn(f.subjectId),
      before = structuredClone(subject);
    const file = path.join(f.svc.learnDir(subject), '源文件', '知识清单.md');
    fs.renameSync(file, file + '.saved');
    fs.mkdirSync(file);
    await assert.rejects(
      f.svc.action('learn.subject.save', { id: subject.id, name: '失败的新名字' }),
    );
    assert.deepEqual(subject, before);
    assert.match(await f.svc.readMaterials(subject, 60000), /FULL_MATERIAL_END_SENTINEL/);
    const reopened = await Store.open(f.store.folder);
    try {
      assert.equal(reopened.state.subjects[0].name, before.name);
    } finally {
      reopened.db.close();
    }
  } finally {
    f.store.db.close();
  }
});

test('兼容旧版已改名而失去全文的记录，只读取唯一旧文件且不覆盖', async () => {
  const f = await fixture();
  try {
    const subject = f.svc.requireLearn(f.subjectId),
      original = path.join(f.svc.learnDir(subject), subject.materials[0].file);
    subject.name = '旧版改过的名字';
    subject.folder = path.join('learning', `旧版新目录__${subject.id.slice(0, 8)}`);
    await f.svc.writeSubjectFiles(subject);
    f.svc.changed();
    const newFile = path.join(f.svc.learnDir(subject), subject.materials[0].file);
    assert(!fs.existsSync(newFile));
    assert.match(await f.svc.readMaterials(subject, 60000), /FULL_MATERIAL_END_SENTINEL/);
    assert(!fs.existsSync(newFile));
    assert.match(fs.readFileSync(original, 'utf8'), /FULL_MATERIAL_END_SENTINEL/);
  } finally {
    f.store.db.close();
  }
});
