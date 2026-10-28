const { validateSubject, learningPath } = require('./learning-paths.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const dns = require('node:dns/promises');
const { id, clean, bounded, validDay, day, publicUrl } = require('./core.cjs');
const { privateIp, textFromHtml } = require('./sources.cjs');

const MODES = ['exam', 'goal'];
const LEVELS = ['zero', 'review'];
const PRIORITY = ['高', '中', '低'];
const KN_STATUS = ['未学', '待核', '待测', '已掌握'];
const CAUSES = ['概念', '方法', '计算', '审题', '记忆', '时间管理', '未知'];
const VERDICTS = ['正确', '部分正确', '错误', '未作答'];

const knId = (n) => `K${String(n).padStart(2, '0')}`;
const lessonCode = (n) => `D${String(n).padStart(3, '0')}`;

function newSubject(p = {}) {
  const name = clean(p.name, 120);
  if (!name) throw Error('请填写科目或考试名称');
  return {
    id: id(),
    name,
    mode: MODES.includes(p.mode) ? p.mode : 'exam',
    level: LEVELS.includes(p.level) ? p.level : 'zero',
    examDate: validDay(p.examDate) ? p.examDate : '',
    goal: clean(p.goal, 2000),
    dailyMinutes: Math.round(bounded(p.dailyMinutes, 20, 480, 90)),
    notes: clean(p.notes, 4000),
    createdAt: new Date().toISOString(),
    folder: '',
    materials: [],
    knowledge: [],
    stages: [],
    days: [],
    assumptions: [],
    lessons: [],
    mistakes: [],
    maps: [],
    planAt: '',
  };
}

// 知识点编号由代码重排，模型给的编号一律不信。
function normalizeKnowledge(raw) {
  const list = [];
  for (const x of Array.isArray(raw) ? raw.slice(0, 40) : []) {
    const topic = clean(x?.topic, 200);
    if (!topic) continue;
    list.push({
      id: knId(list.length + 1),
      topic,
      concept: clean(x.concept, 900),
      condition: clean(x.condition, 700),
      task: clean(x.task, 700),
      prereq: [],
      source: clean(x.source || '范围待核', 300),
      priority: PRIORITY.includes(x.priority) ? x.priority : '中',
      status: KN_STATUS.includes(x.status) && x.status !== '已掌握' ? x.status : '未学',
      verify: clean(x.verify, 400),
      _prereq: Array.isArray(x.prereq) ? x.prereq.slice(0, 6) : [],
    });
  }
  const index = new Map(list.map((x, i) => [x.id, i]));
  list.forEach((item, i) => {
    item.prereq = item._prereq
      .map((t) => clean(t, 6).toUpperCase())
      .filter((t) => index.has(t) && index.get(t) < i);
    delete item._prereq;
  });
  return list;
}

function normalizePlan(raw, subject, today = day()) {
  const knowledge = Array.isArray(subject.knowledge) ? subject.knowledge : [];
  const known = new Set(knowledge.map((k) => k.id));
  const stages = [];
  for (const s of Array.isArray(raw?.stages) ? raw.stages.slice(0, 5) : []) {
    const name = clean(s?.name, 80);
    if (!name) continue;
    stages.push({
      name,
      from: validDay(s?.from) ? s.from : '',
      to: validDay(s?.to) ? s.to : '',
      goal: clean(s?.goal, 600),
      exit: clean(s?.exit, 500),
    });
  }
  const days = [];
  for (const d of Array.isArray(raw?.days) ? raw.days.slice(0, 21) : []) {
    const date = validDay(d?.date) ? d.date : '';
    const task = clean(d?.task, 700);
    if (!date || date < today || !task) continue;
    const knids = (Array.isArray(d.knids) ? d.knids : [])
      .map((t) => clean(t, 6).toUpperCase())
      .filter((t) => known.has(t));
    if (!knids.length) continue;
    days.push({
      day: 0,
      date,
      knids: [...new Set(knids)].slice(0, 8),
      task,
      practice: clean(d.practice, 500),
      minutes: Math.round(bounded(d.minutes, 10, 480, subject.dailyMinutes || 90)),
      output: clean(d.output, 300),
    });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  days.forEach((d, i) => (d.day = i + 1));
  return {
    stages,
    days,
    assumptions: (Array.isArray(raw?.assumptions) ? raw.assumptions : [])
      .slice(0, 8)
      .map((t) => clean(t, 300))
      .filter(Boolean),
  };
}

// 课程必须带"分步且有理由"的例题，否则退回重生成，不拿残缺内容凑一天。
function normalizeLesson(raw, ctx = {}) {
  const units = [];
  const rawUnits = Array.isArray(raw?.units) ? raw.units.slice(0, 6) : [];
  for (let i = 0; i < rawUnits.length; i++) {
    const u = rawUnits[i];
    const title = clean(u?.title, 200);
    const ex = u?.example || {};
    const steps = (Array.isArray(ex.steps) ? ex.steps : [])
      .slice(0, 14)
      .map((s) => ({ text: clean(s?.text, 700), why: clean(s?.why, 400) }))
      .filter((s) => s.text);
    const question = clean(ex.question, 1500);
    if (!title || !question || steps.length < 2) continue;
    const variants = (Array.isArray(u?.variants) ? u.variants : [])
      .slice(0, 4)
      .map((v, n) => ({
        ref: `变式${i + 1}-${n + 1}`,
        question: clean(v?.question, 1200),
        changed: clean(v?.changed, 400),
        same: clean(v?.same, 400),
        source: clean(v?.source || '新编题', 200),
      }))
      .filter((v) => v.question);
    units.push({
      title,
      concept: clean(u.concept, 2000),
      condition: clean(u.condition, 900),
      pitfall: clean(u.pitfall, 900),
      example: {
        question,
        steps,
        check: clean(ex.check, 600),
        boundary: clean(ex.boundary, 600),
      },
      fill: {
        ref: `填步${i + 1}`,
        question: clean(u?.fill?.question, 1200),
        blank: clean(u?.fill?.blank, 400),
        source: clean(u?.fill?.source || '新编题', 200),
      },
      variants,
    });
  }
  if (!units.length) throw Error('课程缺少分步例题，结果不可用，可重试一次');
  const mixed = (Array.isArray(raw?.mixed) ? raw.mixed : [])
    .slice(0, 8)
    .map((m, n) => ({
      ref: `混合${n + 1}`,
      question: clean(m?.question, 1200),
      source: clean(m?.source || '新编题', 200),
    }))
    .filter((m) => m.question);
  const answers = (Array.isArray(raw?.answers) ? raw.answers : [])
    .slice(0, 40)
    .map((a) => ({ ref: clean(a?.ref, 40), body: clean(a?.body, 2000) }))
    .filter((a) => a.ref && a.body);
  return {
    id: id(),
    code: lessonCode(ctx.index || 1),
    day: ctx.index || 1,
    date: validDay(ctx.date) ? ctx.date : day(),
    title: clean(raw?.title, 200) || `${lessonCode(ctx.index || 1)} 课程`,
    goal: clean(raw?.goal, 800),
    minutes: Math.round(bounded(raw?.minutes, 10, 480, ctx.minutes || 90)),
    prereq: (Array.isArray(raw?.prereq) ? raw.prereq : [])
      .slice(0, 8)
      .map((t) => clean(t, 60))
      .filter(Boolean),
    knids: (Array.isArray(ctx.knids) ? ctx.knids : []).slice(0, 8),
    units,
    mixed,
    answers,
    review: clean(raw?.review, 2000),
    status: '待验证',
    createdAt: new Date().toISOString(),
    gradedAt: '',
    grade: null,
    files: {},
  };
}

function lessonQuestions(lesson) {
  const list = [];
  for (const u of lesson.units || []) {
    if (u.fill?.question)
      list.push({ ref: u.fill.ref, question: u.fill.question, unit: u.title, kind: 'fill' });
    for (const v of u.variants || [])
      list.push({ ref: v.ref, question: v.question, unit: u.title, kind: 'variant' });
  }
  for (const m of lesson.mixed || [])
    list.push({ ref: m.ref, question: m.question, unit: '', kind: 'mixed' });
  return list;
}

function normalizeGrade(raw, lesson) {
  const valid = new Set(lessonQuestions(lesson).map((q) => q.ref));
  const items = [];
  const rawItems = Array.isArray(raw?.checks)
    ? raw.checks
    : Array.isArray(raw?.items)
      ? raw.items
      : [];
  for (const x of rawItems.slice(0, 40)) {
    const ref = clean(x?.ref, 80);
    if (!ref || !valid.has(ref) || items.some((i) => i.ref === ref)) continue;
    items.push({
      ref,
      verdict: VERDICTS.includes(x.verdict) ? x.verdict : '未作答',
      correct: clean(x.correct, 2000),
      wrongStep: clean(x.wrongStep, 800),
      cause: CAUSES.includes(x.cause) ? x.cause : '未知',
      redo: clean(x.redo, 800),
    });
  }
  const mastery = (Array.isArray(raw?.mastery) ? raw.mastery : [])
    .slice(0, 20)
    .map((m) => ({ knid: clean(m?.knid, 6).toUpperCase(), status: m?.status }))
    .filter((m) => /^K\d{2}$/.test(m.knid) && ['已掌握', '待测'].includes(m.status));
  return {
    summary: clean(raw?.summary, 1500),
    items,
    mastery,
    next: clean(raw?.next, 800),
    at: new Date().toISOString(),
    missing: [...valid].filter((r) => !items.some((i) => i.ref === r)),
  };
}

function mistakeFrom(item, lesson, meta = {}) {
  return {
    id: id(),
    lessonId: lesson.id,
    code: lesson.code,
    date: lesson.date,
    ref: item.ref,
    topic: clean(meta.topic || lesson.title, 200),
    question: clean(meta.question, 1200),
    answer: clean(item.wrongStep, 2000),
    wrongStep: item.wrongStep,
    cause: item.cause,
    fix: item.correct,
    redoQuestion: item.redo,
    status: item.verdict === '正确' ? '已完成' : '待订正',
    redo: [],
    createdAt: new Date().toISOString(),
  };
}

function progress(subject) {
  const knowledge = subject.knowledge || [];
  const lessons = subject.lessons || [];
  const mistakes = subject.mistakes || [];
  const mastered = knowledge.filter((k) => k.status === '已掌握').length;
  const finished = lessons.filter((l) => l.status === '已完成').length;
  return {
    knowledge: knowledge.length,
    mastered,
    tested: knowledge.filter((k) => k.status === '待测').length,
    lessons: lessons.length,
    finished,
    mistakes: mistakes.length,
    open: mistakes.filter((m) => m.status === '待订正').length,
    planDays: (subject.days || []).length,
    percent: knowledge.length ? Math.round((mastered / knowledge.length) * 100) : 0,
  };
}

// ---------- 渲染 ----------
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
const para = (s) =>
  String(s ?? '')
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => `<p>${esc(t)}</p>`)
    .join('');

function lessonToHtml(lesson, subject, variant = 'compact') {
  const loose = variant === 'loose';
  const slot = (text, base = 34) => {
    if (!loose) return '';
    const h = Math.min(120, Math.max(base, Math.round(String(text || '').length * 0.55)));
    return `<div class="slot" style="height:${h}mm"></div>`;
  };
  const units = lesson.units
    .map((u, i) => {
      const steps = u.example.steps
        .map(
          (s, n) =>
            `<li><b>${n + 1}.</b> ${esc(s.text)}${
              s.why ? `<div class="why">理由：${esc(s.why)}</div>` : ''
            }</li>`,
        )
        .join('');
      const variants = u.variants
        .map(
          (v, n) => `<div class="q">
        <div class="q-head"><b>变式 ${i + 1}-${n + 1}</b><span class="tag">${esc(v.source)}</span></div>
        ${para(v.question)}
        ${v.changed ? `<div class="hint">改动：${esc(v.changed)}</div>` : ''}
        ${slot(v.question)}
      </div>`,
        )
        .join('');
      return `<section class="unit">
        <h2>单元 ${i + 1} · ${esc(u.title)}</h2>
        ${u.concept ? `<div class="concept">${para(u.concept)}</div>` : ''}
        ${u.condition ? `<div class="cond"><span>适用条件</span>${para(u.condition)}</div>` : ''}
        ${u.pitfall ? `<div class="pit"><span>常见误区</span>${para(u.pitfall)}</div>` : ''}
        <div class="example">
          <div class="q-head"><b>例题</b><span class="tag">分步解答</span></div>
          ${para(u.example.question)}
          <ol class="steps">${steps}</ol>
          ${u.example.check ? `<div class="hint">结果检验：${esc(u.example.check)}</div>` : ''}
          ${u.example.boundary ? `<div class="hint">边界条件：${esc(u.example.boundary)}</div>` : ''}
        </div>
        ${
          u.fill.question
            ? `<div class="q">
          <div class="q-head"><b>同构填步题 ${i + 1}</b><span class="tag">${esc(u.fill.source)}</span></div>
          ${para(u.fill.question)}
          ${u.fill.blank ? `<div class="hint">需要补全：${esc(u.fill.blank)}</div>` : ''}
          ${slot(u.fill.question)}
        </div>`
            : ''
        }
        ${variants}
      </section>`;
    })
    .join('');
  const mixed = lesson.mixed.length
    ? `<section class="unit">
      <h2>混合练习</h2>
      <p class="hint">以下题目不再标明用哪种方法，需要自己判断。</p>
      ${lesson.mixed
        .map(
          (m, i) => `<div class="q">
          <div class="q-head"><b>混合 ${i + 1}</b><span class="tag">${esc(m.source)}</span></div>
          ${para(m.question)}
          ${slot(m.question, 40)}
        </div>`,
        )
        .join('')}
    </section>`
    : '';
  const answers = lesson.answers.length
    ? `<section class="answers">
      <h2>答案与解析</h2>
      <p class="hint">请先独立完成上面的题目，再对照这里。</p>
      ${lesson.answers
        .map((a) => `<div class="answer"><b>${esc(a.ref)}</b>${para(a.body)}</div>`)
        .join('')}
    </section>`
    : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" />
<title>${esc(lesson.code)} ${esc(lesson.title)}</title>
<style>
  @page { size: A4; margin: 20mm 18mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #111; background: #fff;
    font-family: "Songti SC", "SimSun", "Noto Serif CJK SC", serif;
    font-size: 11pt; line-height: 1.85; }
  header { border-bottom: 1.5pt solid #111; padding-bottom: 10mm; margin-bottom: 8mm; }
  .eyebrow { font-family: "Microsoft YaHei", sans-serif; font-size: 8.5pt; letter-spacing: .18em;
    text-transform: uppercase; color: #555; }
  h1 { font-family: "Microsoft YaHei", sans-serif; font-size: 19pt; margin: 4mm 0 3mm; line-height: 1.35; }
  .meta { font-family: "Microsoft YaHei", sans-serif; font-size: 9pt; color: #444; }
  .meta span { margin-right: 6mm; }
  h2 { font-family: "Microsoft YaHei", sans-serif; font-size: 13pt; margin: 9mm 0 3mm;
    padding-left: 3mm; border-left: 3pt solid #111; page-break-after: avoid; }
  p { margin: 0 0 3mm; text-align: justify; }
  .unit { page-break-inside: auto; }
  .concept { margin-bottom: 3mm; }
  .cond, .pit { border-left: 2pt solid #888; padding-left: 4mm; margin: 3mm 0; font-size: 10pt; }
  .cond span, .pit span { font-family: "Microsoft YaHei", sans-serif; font-size: 8.5pt;
    color: #555; display: block; }
  .example { border: 1pt solid #111; padding: 5mm; margin: 4mm 0; page-break-inside: avoid; }
  .q { margin: 4mm 0; page-break-inside: avoid; }
  .q-head { font-family: "Microsoft YaHei", sans-serif; font-size: 9.5pt; margin-bottom: 2mm;
    display: flex; justify-content: space-between; }
  .tag { font-size: 8pt; color: #555; border: .5pt solid #999; padding: 0 2mm; border-radius: 2pt; }
  .steps { margin: 2mm 0; padding-left: 6mm; }
  .steps li { margin-bottom: 2mm; }
  .why { color: #444; font-size: 9.5pt; }
  .hint { font-family: "Microsoft YaHei", sans-serif; font-size: 8.5pt; color: #555; }
  .slot { border: .5pt dashed #bbb; margin: 3mm 0 6mm; }
  .answers { page-break-before: always; }
  .answer { margin-bottom: 4mm; page-break-inside: avoid; }
  .answer b { font-family: "Microsoft YaHei", sans-serif; font-size: 9.5pt; display: block; }
  footer { margin-top: 10mm; border-top: .5pt solid #999; padding-top: 3mm;
    font-family: "Microsoft YaHei", sans-serif; font-size: 8pt; color: #666; }
</style></head><body class="${loose ? 'loose' : 'compact'}">
<header>
  <div class="eyebrow">${esc(subject.name)} · ${esc(lesson.code)} · ${
    loose ? '宽松排版版' : '紧凑排版版'
  }</div>
  <h1>${esc(lesson.title)}</h1>
  <div class="meta">
    <span>${esc(lesson.date)}</span>
    <span>预计 ${lesson.minutes} 分钟</span>
    <span>${subject.level === 'zero' ? '零基础' : '复习'}模式</span>
    ${lesson.knids.length ? `<span>知识点 ${esc(lesson.knids.join(' / '))}</span>` : ''}
  </div>
  ${lesson.goal ? `<p class="hint" style="margin-top:3mm">今日目标：${esc(lesson.goal)}</p>` : ''}
  ${lesson.prereq.length ? `<p class="hint">需要的前置：${esc(lesson.prereq.join('、'))}</p>` : ''}
</header>
${units}
${mixed}
${answers}
${lesson.review ? `<section class="unit"><h2>今日复习要点</h2>${para(lesson.review)}</section>` : ''}
<footer>本课程由个人助手按你的教材与知识清单生成，题目来源已在每题标注。作答应答后回填到应用里核对，未提交的题目保持“待验证”。</footer>
</body></html>`;
}

function lessonToMarkdown(lesson, subject) {
  const out = [];
  out.push(`# ${lesson.code} ${lesson.title}`, '');
  out.push(`- 科目：${subject.name}（${subject.level === 'zero' ? '零基础' : '复习'}模式）`);
  out.push(`- 日期：${lesson.date}`);
  out.push(`- 预计用时：${lesson.minutes} 分钟`);
  if (lesson.knids.length) out.push(`- 知识点：${lesson.knids.join(' / ')}`);
  if (lesson.goal) out.push(`- 今日目标：${lesson.goal}`);
  if (lesson.prereq.length) out.push(`- 需要的前置：${lesson.prereq.join('、')}`);
  out.push('');
  lesson.units.forEach((u, i) => {
    out.push(`## 单元 ${i + 1} · ${u.title}`, '');
    if (u.concept) out.push(u.concept, '');
    if (u.condition) out.push(`> 适用条件：${u.condition}`, '');
    if (u.pitfall) out.push(`> 常见误区：${u.pitfall}`, '');
    out.push('### 例题', '', u.example.question, '');
    u.example.steps.forEach((s, n) => out.push(`${n + 1}. ${s.text}`, `   - 理由：${s.why}`));
    out.push('');
    if (u.example.check) out.push(`结果检验：${u.example.check}`, '');
    if (u.example.boundary) out.push(`边界条件：${u.example.boundary}`, '');
    if (u.fill.question)
      out.push(`### 同构填步题 ${i + 1}（${u.fill.source}）`, '', u.fill.question, '');
    u.variants.forEach((v, n) => {
      out.push(`### 变式 ${i + 1}-${n + 1}（${v.source}）`, '', v.question, '');
      if (v.changed) out.push(`改动：${v.changed}`, '');
    });
  });
  if (lesson.mixed.length) {
    out.push('## 混合练习', '');
    lesson.mixed.forEach((m, i) =>
      out.push(`### 混合 ${i + 1}（${m.source}）`, '', m.question, ''),
    );
  }
  if (lesson.answers.length) {
    out.push('## 答案与解析', '');
    lesson.answers.forEach((a) => out.push(`**${a.ref}**`, '', a.body, ''));
  }
  if (lesson.review) out.push('## 今日复习要点', '', lesson.review, '');
  return out.join('\n');
}

function planToMarkdown(subject) {
  const out = [`# ${subject.name} · 备考计划`, ''];
  out.push(
    `- 模式：${subject.mode === 'goal' ? '目标模式' : '备考模式'}`,
    `- 考试/目标日期：${subject.examDate || '未填写'}`,
    `- 每天可用：${subject.dailyMinutes} 分钟`,
  );
  if (subject.goal) out.push(`- 目标：${subject.goal}`);
  out.push('');
  if (subject.stages.length) {
    out.push('## 阶段', '');
    subject.stages.forEach((s) => {
      out.push(`### ${s.name}（${s.from || '?'} → ${s.to || '?'}）`, '');
      if (s.goal) out.push(`- 阶段目标：${s.goal}`);
      if (s.exit) out.push(`- 切换标准：${s.exit}`);
      out.push('');
    });
  }
  if (subject.days.length) {
    out.push('## 逐日安排', '');
    subject.days.forEach((d) => {
      out.push(`### 第 ${d.day} 天 · ${d.date} · ${d.minutes} 分钟`, '');
      out.push(`- 知识点：${d.knids.join('、')}`);
      out.push(`- 任务：${d.task}`);
      if (d.practice) out.push(`- 练习：${d.practice}`);
      if (d.output) out.push(`- 当天验收：${d.output}`);
      out.push('');
    });
  }
  if (subject.assumptions.length) {
    out.push('## 假设与待核', '');
    subject.assumptions.forEach((a) => out.push(`- ${a}`));
  }
  return out.join('\n');
}

function knowledgeToMarkdown(subject) {
  const out = [`# ${subject.name} · 知识清单`, ''];
  out.push(`共 ${subject.knowledge.length} 项。状态：未学 / 待测 / 已掌握，依据见来源列。`, '');
  subject.knowledge.forEach((k) => {
    out.push(`## ${k.id} ${k.topic}`, '');
    out.push(`- 优先级：${k.priority}`);
    out.push(`- 状态：${k.status}`);
    if (k.concept) out.push(`- 核心概念：${k.concept}`);
    if (k.condition) out.push(`- 使用条件：${k.condition}`);
    if (k.task) out.push(`- 典型任务：${k.task}`);
    if (k.prereq.length) out.push(`- 前置：${k.prereq.join('、')}`);
    out.push(`- 来源：${k.source}`);
    if (k.verify) out.push(`- 验证方式：${k.verify}`);
    out.push('');
  });
  return out.join('\n');
}

// ---------- 思维导图 ----------
function wrapText(text, max, maxLines) {
  const chars = [
    ...String(text || '')
      .replace(/\s+/g, ' ')
      .trim(),
  ];
  const lines = [];
  for (let i = 0; i < chars.length && lines.length < maxLines; i += max)
    lines.push(chars.slice(i, i + max).join(''));
  if (chars.length > max * maxLines) lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
  return lines;
}
function svgText(lines, x, y, cls) {
  return lines
    .map((l, i) => `<text x="${x}" y="${y + i * 17}" class="${cls}">${esc(l)}</text>`)
    .join('');
}

function mapSvg(subject, lesson, mistakes = []) {
  const branches = [];
  (lesson.units || []).slice(0, 5).forEach((u) => {
    branches.push({
      kind: '知识',
      title: u.title,
      rule: (u.concept || u.condition || '').split(/[。；]/)[0].slice(0, 40),
      detail: u.pitfall ? `易错：${u.pitfall}` : u.condition ? `条件：${u.condition}` : '',
    });
  });
  for (const m of mistakes.slice(0, 4))
    branches.push({
      kind: '错题',
      title: m.topic || m.ref,
      rule: m.wrongStep || m.answer,
      detail: m.cause && m.cause !== '未知' ? `错因：${m.cause}` : '',
    });
  if (!branches.length)
    branches.push({ kind: '概览', title: lesson.title, rule: lesson.goal || '', detail: '' });
  const left = branches.filter((_, i) => i % 2 === 0);
  const right = branches.filter((_, i) => i % 2 === 1);
  const rows = Math.max(left.length, right.length);
  const width = 980;
  const height = 300 + rows * 126;
  const cardW = 300;
  const cardH = 100;
  const coreY = 150;
  const parts = [];
  parts.push(`<rect width="${width}" height="${height}" fill="#ffffff"/>`);
  parts.push(
    `<text x="48" y="52" class="eyebrow">${esc(subject.name)} · ${esc(lesson.code)} · ${
      lesson.date
    }</text>`,
  );
  parts.push(svgText(wrapText(lesson.title, 18, 2), 48, 86, 'title'));
  parts.push(
    `<text x="${width - 48}" y="52" text-anchor="end" class="eyebrow">已学 ${lesson.units.length} 个单元 · 错题 ${
      mistakes.length
    } 条</text>`,
  );
  const coreW = 320;
  const coreX = (width - coreW) / 2;
  parts.push(
    `<rect x="${coreX}" y="${coreY - 52}" width="${coreW}" height="104" rx="4" fill="#111"/>`,
  );
  parts.push(
    `<text x="${width / 2}" y="${coreY - 24}" text-anchor="middle" class="core-eyebrow">今日主线</text>`,
  );
  wrapText(lesson.goal || lesson.title, 17, 2).forEach((line, n) =>
    parts.push(
      `<text x="${width / 2}" y="${coreY - 2 + n * 21}" text-anchor="middle" class="core-title">${esc(
        line,
      )}</text>`,
    ),
  );
  parts.push(
    `<text x="${width / 2}" y="${coreY + 42}" text-anchor="middle" class="core-foot">${esc(
      `${lesson.minutes} 分钟 · ${lesson.knids.join(' ') || '—'}`,
    )}</text>`,
  );
  const drawCard = (b, side, i) => {
    const x = side === 'left' ? 48 : width - 48 - cardW;
    const y = 230 + i * 126;
    const cx = side === 'left' ? x + cardW : x;
    const cy = y + cardH / 2;
    const sx = side === 'left' ? coreX : coreX + coreW;
    const d =
      side === 'left'
        ? `M${sx},${coreY} C${sx - 40},${coreY} ${cx + 40},${cy} ${cx},${cy}`
        : `M${sx},${coreY} C${sx + 40},${coreY} ${cx - 40},${cy} ${cx},${cy}`;
    const color = b.kind === '错题' ? '#b42318' : '#111';
    return [
      `<path d="${d}" fill="none" stroke="#c8c8c8" stroke-width="1"/>`,
      `<rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="3" fill="#fff" stroke="${
        b.kind === '错题' ? '#e0b4b0' : '#dcdcdc'
      }"/>`,
      `<text x="${x + 14}" y="${y + 24}" class="tag" fill="${color}">${esc(b.kind)}</text>`,
      svgText(wrapText(b.title, 15, 1), x + 14, y + 46, 'card-title'),
      svgText(wrapText(b.rule, 21, 1), x + 14, y + 68, 'card-rule'),
      svgText(wrapText(b.detail, 21, 1), x + 14, y + 88, 'card-detail'),
    ].join('');
  };
  left.forEach((b, i) => parts.push(drawCard(b, 'left', i)));
  right.forEach((b, i) => parts.push(drawCard(b, 'right', i)));
  parts.push(
    `<text x="48" y="${height - 28}" class="foot">学了什么 — 哪里容易错 — 下次如何核对。未提交作答的知识点仍为“待验证”。</text>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><style>
  text { font-family: "Microsoft YaHei", "PingFang SC", sans-serif; }
  .eyebrow { font-size: 12px; fill: #666; letter-spacing: 2px; }
  .title { font-size: 27px; font-weight: 700; fill: #111; }
  .core-eyebrow { font-size: 10px; fill: #bbb; letter-spacing: 3px; }
  .core-title { font-size: 16px; fill: #fff; font-weight: 600; }
  .core-foot { font-size: 11px; fill: #999; }
  .tag { font-size: 10px; letter-spacing: 1px; }
  .card-title { font-size: 15px; fill: #111; font-weight: 600; }
  .card-rule { font-size: 12px; fill: #333; }
  .card-detail { font-size: 11px; fill: #777; }
  .foot { font-size: 11px; fill: #999; }
  </style>${parts.join('')}</svg>`;
}

// ---------- 文件 ----------
function slug(name) {
  return (
    clean(name, 60)
      .replace(/[\\/:*?"<>|\s]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'subject'
  );
}
function subjectDir(root, subject) {
  validateSubject(subject);
  const relative =
    subject.folder || path.join('learning', `${slug(subject.name)}__${subject.id.slice(0, 8)}`);
  return learningPath(root, path.join(root, ...relative.split(/[\\/]/)));
}
async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
  return dir;
}
async function writeText(file, text) {
  await ensureDir(path.dirname(file));
  await fs.writeFile(file, text, 'utf8');
  return file;
}

async function fetchText(rawUrl, signal) {
  let url = publicUrl(rawUrl);
  for (let step = 0; step < 5; step++) {
    const addresses = await dns.lookup(new URL(url).hostname, { all: true });
    if (addresses.some((x) => privateIp(x.address))) throw Error('不读取本地或内网地址');
    const response = await fetch(url, {
      redirect: 'manual',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
        : AbortSignal.timeout(30000),
      headers: {
        'User-Agent': 'PersonalAssistant/0.1 (+local study reader)',
        Accept: 'text/html,application/pdf,text/plain,*/*',
      },
    });
    if (response.status >= 300 && response.status < 400) {
      url = publicUrl(new URL(response.headers.get('location'), url).href);
      continue;
    }
    if (!response.ok) throw Error(`链接返回 HTTP ${response.status}，可能需要登录`);
    const type = (response.headers.get('content-type') || '').toLowerCase();
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > 40_000_000) throw Error('文件超过 40MB，请换更小的版本');
    if (type.includes('pdf') || /\.pdf(\?|$)/i.test(url)) {
      const { PDFParse } = require('pdf-parse');
      const parser = new PDFParse({ data: buffer });
      try {
        const result = await parser.getText();
        const text = clean(result.text, 400000);
        if (!text) throw Error('PDF 中没有可提取文字，扫描版需要先做文字识别');
        return { text, url, kind: 'pdf' };
      } finally {
        await parser.destroy();
      }
    }
    if (type.includes('html')) {
      const parsed = textFromHtml(buffer.toString('utf8'), url);
      const text = clean(parsed.body, 400000);
      if (!text) throw Error('这个页面没有可提取的正文');
      return { text, title: parsed.title, url, kind: 'html' };
    }
    if (type.includes('text') || type.includes('json') || type.includes('xml')) {
      const text = clean(buffer.toString('utf8'), 400000);
      if (!text) throw Error('这个链接没有正文');
      return { text, url, kind: 'text' };
    }
    throw Error('这个链接不是可读取的文本或 PDF');
  }
  throw Error('跳转次数过多，无法读取');
}

module.exports = {
  MODES,
  LEVELS,
  KN_STATUS,
  PRIORITY,
  CAUSES,
  VERDICTS,
  knId,
  lessonCode,
  newSubject,
  normalizeKnowledge,
  normalizePlan,
  normalizeLesson,
  normalizeGrade,
  lessonQuestions,
  mistakeFrom,
  progress,
  lessonToHtml,
  lessonToMarkdown,
  planToMarkdown,
  knowledgeToMarkdown,
  mapSvg,
  slug,
  subjectDir,
  ensureDir,
  writeText,
  fetchText,
};
