const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const dns = require('node:dns/promises');
const { JSDOM } = require('jsdom');
const learn = require('../desktop/learn.cjs');
const { Store } = require('../desktop/store.cjs');
const { Service } = require('../desktop/service.cjs');
const { day } = require('../desktop/core.cjs');

function course() {
  return {
    title: '列表与索引',
    goal: '能独立根据索引读取元素',
    minutes: 30,
    units: [
      {
        title: '从零开始',
        concept: '列表保存有序的元素。',
        example: {
          question: 'a = [3, 5]，a[0] 等于多少？',
          steps: [
            { text: '找到下标 0。', why: '索引从零开始。' },
            { text: '读取第一个元素 3。', why: '第一个元素对应下标 0。' },
          ],
        },
        fill: { question: 'a[1] 对应第几个元素？', blank: '下标与次序的关系' },
        variants: [{ question: 'a = [7, 9]，a[1] 是多少？', changed: '更换数据和下标' }],
      },
    ],
    mixed: [{ question: 'b = [2, 4, 6]，读取最后一个元素。' }],
    answers: [{ ref: '填步1', body: '第二个元素。' }],
  };
}

async function fixture(t, ai) {
  const base = path.resolve('work/learn-tests');
  await fs.mkdir(base, { recursive: true });
  const folder = await fs.mkdtemp(path.join(base, 'learn-test-'));
  const store = await Store.open(folder);
  t.after(async () => {
    store.db.close();
    const resolved = await fs.realpath(folder);
    assert.equal(path.dirname(resolved), await fs.realpath(base));
    assert.ok(path.basename(resolved).startsWith('learn-test-'));
    await fs.rm(resolved, { recursive: true, force: true });
  });
  const service = new Service(store, ai);
  const { subjectId } = await service.action('learn.subject.save', { name: 'Python' });
  return { store, service, subjectId, subject: service.requireLearn(subjectId) };
}

test('学习任务拒绝空名称，限定模式、时间并以未学习状态开始', () => {
  assert.throws(() => learn.newSubject({ name: '  ' }), /名称/);
  const subject = learn.newSubject({
    name: ' Python ',
    dailyMinutes: 9999,
    examDate: '2026-02-31',
    mode: 'invalid',
  });
  assert.equal(subject.name, 'Python');
  assert.equal(subject.mode, 'exam');
  assert.equal(subject.dailyMinutes, 480);
  assert.equal(subject.examDate, '');
  assert.deepEqual(subject.lessons, []);
  assert.equal(learn.progress(subject).percent, 0);
});

test('知识清单重排编号，只引用前置知识，模型不能直接声明已掌握', () => {
  const knowledge = learn.normalizeKnowledge([
    { id: 'K88', topic: '列表', status: '已掌握', prereq: ['K02'] },
    { topic: '索引', prereq: ['k01', 'K02', 'K99'], priority: '高' },
    { topic: '' },
  ]);
  assert.deepEqual(
    knowledge.map((k) => k.id),
    ['K01', 'K02'],
  );
  assert.equal(knowledge[0].status, '未学');
  assert.deepEqual(knowledge[0].prereq, []);
  assert.deepEqual(knowledge[1].prereq, ['K01']);
});

test('逐日计划排除过去、非法日期与虚构知识点，保留有效安排并排序', () => {
  const subject = { knowledge: [{ id: 'K01' }], dailyMinutes: 45 };
  const plan = learn.normalizePlan(
    {
      days: [
        { date: '2026-10-22', task: '练习', knids: ['k01', 'K01', 'K99'] },
        { date: '2026-10-20', task: '阅读', knids: ['K01'] },
        { date: '2026-10-19', task: '过期', knids: ['K01'] },
        { date: '2026-02-31', task: '日期错误', knids: ['K01'] },
        { date: '2026-10-21', task: '虚构知识点', knids: ['K99'] },
      ],
    },
    subject,
    '2026-10-20',
  );
  assert.deepEqual(
    plan.days.map((d) => [d.day, d.date, d.knids]),
    [
      [1, '2026-10-20', ['K01']],
      [2, '2026-10-22', ['K01']],
    ],
  );
  assert.equal(plan.days[0].minutes, 45);
});

test('缺少例题、只有一步的课程均拒绝，完整课程有固定题号并保持待验证', () => {
  for (const raw of [
    {},
    { units: [{}] },
    { units: [{ title: '索引', example: { question: '读取元素', steps: [{ text: '直接读' }] } }] },
  ]) {
    assert.throws(() => learn.normalizeLesson(raw), /分步例题/);
  }
  const lesson = learn.normalizeLesson(course(), { index: 2, date: '2026-10-20', knids: ['K01'] });
  assert.equal(lesson.code, 'D002');
  assert.equal(lesson.status, '待验证');
  assert.equal(lesson.grade, null);
  assert.deepEqual(
    learn.lessonQuestions(lesson).map((q) => q.ref),
    ['填步1', '变式1-1', '混合1'],
  );
});

test('批改丢弃虚构与重复题号，明确列出模型遗漏的真实题目', () => {
  const lesson = learn.normalizeLesson(course());
  const grade = learn.normalizeGrade(
    {
      checks: [
        { ref: '填步1', verdict: '正确' },
        { ref: '填步1', verdict: '错误' },
        { ref: '虚构99', verdict: '正确' },
        { ref: '混合1', verdict: '胡乱状态', cause: '胡乱错因' },
      ],
    },
    lesson,
  );
  assert.deepEqual(
    grade.items.map((x) => x.ref),
    ['填步1', '混合1'],
  );
  assert.equal(grade.items[0].verdict, '正确');
  assert.equal(grade.items[1].verdict, '未作答');
  assert.equal(grade.items[1].cause, '未知');
  assert.deepEqual(grade.missing, ['变式1-1']);
});

test('掌握率以全部知识点为分母，待测和未提交课程不会冒充完成', () => {
  assert.equal(learn.progress({}).percent, 0);
  const progress = learn.progress({
    knowledge: ['已掌握', '待测', '待核', '未学'].map((status) => ({ status })),
    lessons: [{ status: '待验证' }, { status: '已完成' }],
    mistakes: [{ status: '待订正' }, { status: '已完成' }],
    days: [{}, {}, {}],
  });
  assert.deepEqual(progress, {
    knowledge: 4,
    mastered: 1,
    tested: 1,
    lessons: 2,
    finished: 1,
    mistakes: 2,
    open: 1,
    planDays: 3,
    percent: 25,
  });
});

test('空课程、单节点和超长中文标题的导图均为合法 SVG，内容不会注入标记', () => {
  for (const units of [
    [],
    [{ title: '列表' }],
    [{ title: '超长知识标题'.repeat(100), concept: '<script>alert(1)</script>&内容' }],
  ]) {
    const lesson = {
      code: 'D001',
      title: '测试<&>',
      date: '2026-10-20',
      minutes: 30,
      goal: '练习',
      knids: [],
      units,
    };
    const svg = learn.mapSvg({ name: 'Python <教材>' }, lesson);
    const dom = new JSDOM(svg, { contentType: 'image/svg+xml' });
    try {
      assert.equal(dom.window.document.documentElement.localName, 'svg');
      assert.equal(dom.window.document.querySelector('parsererror, script'), null);
      assert.equal(dom.window.document.documentElement.getAttribute('width'), '980');
      assert.ok(Number(dom.window.document.documentElement.getAttribute('height')) > 0);
      assert.doesNotMatch(svg, /NaN|undefined/);
      assert.match(svg, /Python &lt;教材&gt;/);
    } finally {
      dom.window.close();
    }
  }
});

test('打印源提供紧凑与宽松两版，中文正文保留且转义不可信文本', () => {
  const raw = course();
  raw.title = '<script>alert(1)</script>中文课程';
  const lesson = learn.normalizeLesson(raw);
  for (const variant of ['compact', 'loose']) {
    const html = learn.lessonToHtml(lesson, learn.newSubject({ name: '教材<&>' }), variant);
    const dom = new JSDOM(html);
    try {
      assert.equal(dom.window.document.querySelector('script'), null);
      assert.equal(dom.window.document.querySelector('h1').textContent, raw.title);
      assert.equal(dom.window.document.body.className, variant);
      assert.equal(!!dom.window.document.querySelector('.slot'), variant === 'loose');
      assert.match(dom.window.document.body.textContent, /理由：索引从零开始/);
    } finally {
      dom.window.close();
    }
  }
});

test('教材读取保留 HTTP 403、非文本类型和 40MB 超限的明确错误', async (t) => {
  t.mock.method(dns, 'lookup', async () => [{ address: '93.184.216.34', family: 4 }]);
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 403 }));
  await assert.rejects(learn.fetchText('https://textbook.example/intro'), /HTTP 403/);
  fetch.mock.mockImplementation(
    async () => new Response('binary', { headers: { 'content-type': 'image/png' } }),
  );
  await assert.rejects(learn.fetchText('https://textbook.example/intro'), /不是可读取的文本或 PDF/);
  fetch.mock.mockImplementation(async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'text/plain' }),
    arrayBuffer: async () => new ArrayBuffer(40_000_001),
  }));
  await assert.rejects(learn.fetchText('https://textbook.example/intro'), /超过 40MB/);
});

test('教材跳转每次核验 DNS，拒绝从公网跳到内网', async (t) => {
  t.mock.method(dns, 'lookup', async (host) => [
    { address: host === 'textbook.example' ? '93.184.216.34' : '10.0.0.1', family: 4 },
  ]);
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response('', { status: 302, headers: { location: 'https://internal.example/secret' } }),
  );
  await assert.rejects(learn.fetchText('https://textbook.example/intro'), /内网地址/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('学习计划、课程缓存、错题与复做的本地服务流程可持久化，不自动确认今日任务', async (t) => {
  const calls = [];
  const ai = {
    getKey: () => 'fixture-only',
    json: async (kind) => {
      calls.push(kind);
      if (kind === '学习方案')
        return {
          knowledge: [{ topic: '索引' }],
          days: [{ date: day(), task: '练习索引', knids: ['K01'], minutes: 30 }],
        };
      if (kind === '每日课程') return course();
      return {
        checks: learn.lessonQuestions(learn.normalizeLesson(course())).map((q) => ({
          ref: q.ref,
          verdict: q.ref === '变式1-1' ? '错误' : '正确',
          cause: '概念',
          wrongStep: '从 1 开始',
          correct: '从 0 开始',
          redo: '更换列表重做',
        })),
        mastery: [{ knid: 'K01', status: '待测' }],
      };
    },
  };
  const { store, service, subject, subjectId } = await fixture(t, ai);
  await service.action('learn.material.add', {
    subjectId,
    text: '索引从零开始。',
    name: '自编教材',
  });
  await service.action('learn.plan.generate', { subjectId });
  const lesson = await service.action('learn.lesson.generate', { subjectId });
  const again = await service.action('learn.lesson.generate', { subjectId });
  assert.equal(again.id, lesson.id);
  assert.deepEqual(calls, ['学习方案', '每日课程']);
  assert.equal(lesson.status, '待验证');
  await service.action('learn.lesson.submit', {
    subjectId,
    lessonId: lesson.id,
    text: '按题号填写的样例作答',
  });
  assert.equal(lesson.status, '待订正');
  assert.equal(subject.mistakes.length, 1);
  assert.equal(subject.mistakes[0].ref, '变式1-1');
  assert.equal(subject.knowledge[0].status, '待测');
  await service.action('learn.mistake.redo', {
    subjectId,
    id: subject.mistakes[0].id,
    result: '已掌握',
  });
  assert.equal(subject.mistakes[0].status, '已完成');
  assert.equal(store.state.assignments.length, 0);
  const reopened = await Store.open(store.folder);
  try {
    assert.equal(reopened.state.subjects[0].mistakes[0].redo[0].result, '已掌握');
  } finally {
    reopened.db.close();
  }
});

test('批改遗漏题目时课程仍待验证，不能把当前或未涉及知识点标为已掌握', async (t) => {
  const ai = {
    getKey: () => 'fixture-only',
    json: async () => ({
      checks: [{ ref: '填步1', verdict: '正确' }],
      mastery: [
        { knid: 'K01', status: '已掌握' },
        { knid: 'K02', status: '已掌握' },
      ],
    }),
  };
  const { service, subject, subjectId } = await fixture(t, ai);
  subject.knowledge = [
    { id: 'K01', topic: '索引', status: '未学' },
    { id: 'K02', topic: '函数', status: '未学' },
  ];
  const lesson = learn.normalizeLesson(course(), { knids: ['K01'] });
  subject.lessons.push(lesson);
  await service.writeLessonFiles(subject, lesson);
  await service.action('learn.lesson.submit', {
    subjectId,
    lessonId: lesson.id,
    text: '填步1：第二个元素',
  });
  assert.deepEqual(lesson.grade.missing, ['变式1-1', '混合1']);
  assert.equal(lesson.status, '待验证');
  assert.equal(subject.knowledge[0].status, '未学');
  assert.equal(subject.knowledge[1].status, '未学');
});

test('全部真实题目核对正确后才完成课程，掌握更新仅限本课知识点', async (t) => {
  const ai = {
    getKey: () => 'fixture-only',
    json: async () => ({
      checks: ['填步1', '变式1-1', '混合1'].map((ref) => ({ ref, verdict: '正确' })),
      mastery: [
        { knid: 'K01', status: '已掌握' },
        { knid: 'K02', status: '已掌握' },
      ],
    }),
  };
  const { service, subject, subjectId } = await fixture(t, ai);
  subject.knowledge = [
    { id: 'K01', topic: '索引', status: '待测' },
    { id: 'K02', topic: '函数', status: '未学' },
  ];
  const lesson = learn.normalizeLesson(course(), { knids: ['K01'] });
  subject.lessons.push(lesson);
  await service.writeLessonFiles(subject, lesson);
  await service.action('learn.lesson.submit', {
    subjectId,
    lessonId: lesson.id,
    text: '所有题目的样例作答',
  });
  assert.equal(lesson.status, '已完成');
  assert.equal(subject.knowledge[0].status, '已掌握');
  assert.equal(subject.knowledge[1].status, '未学');
  assert.equal(subject.mistakes.length, 0);
});
