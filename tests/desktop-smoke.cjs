// Run explicitly with Node; this file is not part of the unit-test glob.
// Optional first argument is a packaged executable to verify the shipped build.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const learn = require('../desktop/learn.cjs');
const { day, newTask, confirmTasks, safeRestore } = require('../desktop/core.cjs');
const { migratedNewsBot } = require('../desktop/office/org.cjs');
const { morningWindow } = require('../desktop/morning-news.cjs');

async function run() {
  const root = path.resolve(__dirname, '..');
  const base = path.join(root, 'work', 'desktop-checks');
  fs.mkdirSync(base, { recursive: true });
  const folder = fs.mkdtempSync(path.join(base, 'smoke-'));
  const store = await Store.open(folder);
  store.state.settings.autoRefresh = false;
  store.state.settings.lastDay = day();
  store.state.sources = [];
  store.state.newsSources = [];
  store.state.newsMeta.day = day();
  store.state.news = ['国内', '国际', undefined].map((region, index) => ({
    id: `region-${index}`,
    title: `分类验收${index}`,
    region,
    url: `https://fixture.test/region-${index}`,
    day: day(),
    source: '隔离分类样例',
  }));
  const window = morningWindow();
  store.state.newsMeta.morningReport = {
    day: window.today,
    date: window.date,
    createdAt: new Date().toISOString(),
    undated: 2,
    outside: 1,
    partial: false,
    items: [
      {
        id: 'morning-smoke',
        title: '晨报验收样例：北京时间日期核验',
        source: '隔离测试材料',
        url: 'https://fixture.test/morning',
        publishedAt: new Date(window.start + 12 * 3600000).toISOString(),
        summary:
          '这是隔离冒烟测试使用的界面样例，用于核对中文摘要、来源、发布时间和原文入口，不是真实新闻。',
        evidence: '验收材料：仅收录上一天北京时间00:00至24:00发布的条目，缺少日期的结果不收录。',
      },
    ],
  };
  const service = new Service(store, {
    getKey: () => '',
    json: async () => assert.fail('冒烟测试不调用付费 API'),
  });
  const tasks = [
    ['Agent 面试准备', 90, true, true],
    ['笔试练习', 60, true, true],
    ['完善 RAG 评测', 60, true, false],
    ['六级听力', 30, true, false],
    ['Python 练习', 30, true, false],
    ['力量训练', 30, true, false],
  ].map(([title, minutes, important, urgent]) => newTask({ title, minutes, important, urgent }));
  store.state.tasks.push(...tasks);
  confirmTasks(
    store.state,
    tasks.map((t) => t.id),
  );
  const { subjectId } = await service.action('learn.subject.save', {
    name: 'Python 基础（验收样例）',
    dailyMinutes: 30,
  });
  await service.action('learn.material.add', {
    subjectId,
    name: '自编中文教材',
    text: '列表保存有序元素，索引从零开始。练习：根据索引读取元素。',
  });
  const subject = service.requireLearn(subjectId);
  subject.knowledge = learn.normalizeKnowledge([
    {
      topic: '列表与索引',
      concept: '索引从零开始',
      task: '根据索引读取元素',
      verify: '独立完成三道练习',
    },
  ]);
  Object.assign(
    subject,
    learn.normalizePlan(
      {
        stages: [
          {
            name: '基础练习',
            from: day(),
            to: day(),
            goal: '理解零起点索引',
            exit: '独立读取列表元素',
          },
        ],
        days: [
          {
            date: day(),
            task: '学习索引并完成练习',
            knids: ['K01'],
            minutes: 30,
            output: '完成三道练习',
          },
        ],
      },
      subject,
    ),
  );
  const lesson = learn.normalizeLesson(
    {
      title: '列表与索引：从零开始',
      goal: '独立读取列表元素',
      minutes: 30,
      units: [
        {
          title: '列表与索引',
          concept: '列表保存有序元素。索引从零开始，最后一个元素也可以用负索引读取。',
          condition: '列表非空且下标在范围内',
          pitfall: '把第一个元素的下标误写为一',
          example: {
            question: 'a = [3, 5]，读取第一个元素。',
            steps: [
              { text: '确定第一个元素对应的下标为零。', why: 'Python 序列索引从零开始。' },
              { text: '计算 a[0]，结果为 3。', why: '下标零对应列表中的第一个元素。' },
            ],
            check: '结果应为列表中的第一个值',
            boundary: '空列表不能访问 a[0]',
          },
          fill: { question: 'a = [7, 9]，补全 a[___] 得到 9。', blank: '填写下标' },
          variants: [
            {
              question: 'b = [2, 4, 6]，读取最后一个元素。',
              changed: '列表长度改变',
              same: '仍按索引读取',
            },
          ],
        },
      ],
      mixed: [{ question: '写出读取列表第二个元素的表达式，并说明原因。' }],
      answers: [
        { ref: '填步1', body: '1。第二个元素对应下标一。' },
        { ref: '变式1-1', body: 'b[2] 或 b[-1]。' },
        { ref: '混合1', body: 'a[1]，因为索引从零开始。' },
      ],
      review: '位置与索引相差一；读取前确认列表非空与索引有效。',
    },
    { knids: ['K01'] },
  );
  subject.lessons.push(lesson);
  subject.mistakes.push(
    learn.mistakeFrom(
      {
        ref: '变式1-1',
        verdict: '错误',
        cause: '概念',
        wrongStep: '从一开始编号',
        correct: '从零开始',
        redo: '换一组列表读取第二项',
      },
      lesson,
      { question: lesson.units[0].variants[0].question },
    ),
  );
  await service.writeSubjectFiles(subject);
  await service.writeLessonFiles(subject, lesson);
  await service.action('learn.map.generate', { subjectId, lessonId: lesson.id });
  const draft = migratedNewsBot(store.state.settings);
  draft.name = '情报员（隔离验收）';
  draft.revision = 'smoke';
  store.state.bots = [draft];
  store.state.deliveries.push({
    id: 'delivery-smoke',
    schema: 'news.items.v1',
    botId: '',
    day: day(),
    specVersion: 1,
    status: 'pending',
    visibility: 'show',
    title: '隔离验收交付：来源核验样例',
    createdAt: new Date().toISOString(),
    payload: { items: store.state.newsMeta.morningReport.items },
  });
  store.state = safeRestore(store.state, { currentState: store.state, dataRoot: store.folder });
  store.save();
  store.db.close();
  const env = { ...process.env, ASSISTANT_DATA_DIR: folder };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ASSISTANT_DEV_URL;
  const executable = process.argv[2] ? path.resolve(process.argv[2]) : require('electron');
  const args = process.argv[2] ? [] : [root];
  const result = spawnSync(executable, [...args, '--smoke', '--learn-check', '--disable-gpu'], {
    cwd: root,
    env,
    windowsHide: true,
    encoding: 'utf8',
    timeout: 120000,
  });
  fs.writeFileSync(path.join(folder, 'stdout.log'), result.stdout || '');
  fs.writeFileSync(path.join(folder, 'stderr.log'), result.stderr || '');
  const report = {
    executable,
    folder,
    exitCode: result.status,
    signal: result.signal,
    error: result.error?.message || '',
  };
  fs.writeFileSync(path.join(base, 'last-result.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  const output = path.join(folder, 'smoke-results');
  for (const name of [
    'desktop-dark',
    'desktop-light',
    'page-settings',
    'page-gaps',
    'page-morning',
    'page-morning-settings',
    'page-brief',
    'page-learn-dark',
    'page-learn-light',
    'page-learn-lesson',
    'page-learn-knowledge',
    'page-learn-plan',
    'page-learn-mistakes',
    'page-learn-materials',
  ]) {
    assert.ok(fs.statSync(path.join(output, `${name}.png`)).size > 1000, name);
  }
  const files = JSON.parse(fs.readFileSync(path.join(output, 'learning-check.json'), 'utf8'));
  const { PDFParse } = require('pdf-parse');
  report.pdf = {};
  for (const key of ['pdfCompact', 'pdfLoose']) {
    assert.ok(files[key].startsWith(folder + path.sep));
    assert.ok(fs.statSync(files[key]).size > 1000);
    const parser = new PDFParse({ data: new Uint8Array(fs.readFileSync(files[key])) });
    try {
      const parsed = await parser.getText();
      const text = parsed.text.replace(/\s/g, '');
      for (const phrase of ['列表与索引', '索引从零开始', '答案与解析'])
        assert.ok(text.includes(phrase), `${key} 中文正文缺失：${phrase}`);
      assert.doesNotMatch(text, /\uFFFD|\u25A1/);
      report.pdf[key] = {
        pages: parsed.total,
        characters: text.length,
        bytes: fs.statSync(files[key]).size,
      };
    } finally {
      await parser.destroy();
    }
  }
  assert.equal(fs.existsSync(path.join(folder, 'api-key.bin')), false);
  report.passed = true;
  fs.writeFileSync(path.join(base, 'last-result.json'), JSON.stringify(report, null, 2));
  console.log('Desktop, five learning tabs, both themes and native PDF export passed.');
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
