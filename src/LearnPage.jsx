import { useEffect, useState } from 'react';
import {
  BookOpen,
  Plus,
  Upload,
  Search,
  Trash2,
  ExternalLink,
  FolderOpen,
  FileDown,
  GitBranch,
  Check,
  Sparkles,
  RefreshCw,
  PenLine,
} from 'lucide-react';
import { useApp, today } from './App.jsx';
import { Button, IconButton, Empty, PageHead, Field, Modal, Tabs } from './ui.jsx';

const MODE_TEXT = { exam: '备考', goal: '目标' };
const LEVEL_TEXT = { zero: '零基础', review: '复习' };
const STATUS_TONE = {
  已掌握: 'ok',
  待测: 'warn',
  待核: 'warn',
  未学: 'muted',
  待验证: 'warn',
  已完成: 'ok',
  待订正: 'bad',
};

function stat(subject) {
  const knowledge = subject.knowledge || [];
  const lessons = subject.lessons || [];
  return {
    total: knowledge.length,
    mastered: knowledge.filter((k) => k.status === '已掌握').length,
    lessons: lessons.length,
    open: (subject.mistakes || []).filter((m) => m.status === '待订正').length,
    percent: knowledge.length
      ? Math.round((knowledge.filter((k) => k.status === '已掌握').length / knowledge.length) * 100)
      : 0,
  };
}

function daysLeft(date) {
  if (!date) return '';
  const diff = Math.ceil((Date.parse(date) - Date.parse(today())) / 86400000);
  if (!Number.isFinite(diff)) return '';
  return diff >= 0 ? `还有 ${diff} 天` : `已过 ${-diff} 天`;
}

export function LearnPage() {
  const { state, act } = useApp();
  const subjects = state.subjects || [];
  const [selId, setSelId] = useState(subjects[0]?.id || '');
  const [editing, setEditing] = useState(null);
  const [tab, setTab] = useState('today');
  const [pasting, setPasting] = useState(false);
  const [searching, setSearching] = useState(false);
  const [map, setMap] = useState(null);
  const subject = subjects.find((x) => x.id === selId) || subjects[0] || null;

  useEffect(() => {
    if (!subject && subjects.length) setSelId(subjects[0].id);
  }, [subject, subjects]);

  return (
    <>
      <PageHead
        eyebrow="学习"
        title="学习"
        description="教材 → 知识清单 → 备考计划 → 每日课程 → 错题本。每一步都留痕，没提交作答的内容不会被当成学会了。"
      >
        <Button icon={Plus} primary onClick={() => setEditing({})}>
          新建学习任务
        </Button>
      </PageHead>
      {!subjects.length ? (
        <Empty
          title="还没有学习任务"
          action={
            <Button icon={Plus} primary onClick={() => setEditing({})}>
              新建第一个
            </Button>
          }
        >
          新建后先放教材（本地文件、公开链接或粘贴正文），再生成知识清单与备考计划，之后每天生成一节可独立完成的课。
        </Empty>
      ) : (
        <div className="learn-layout">
          <aside className="learn-rail">
            <div className="rail-label">科目 / 考试</div>
            {subjects.map((x) => {
              const s = stat(x);
              return (
                <button
                  key={x.id}
                  className={`learn-subject ${subject?.id === x.id ? 'active' : ''}`}
                  onClick={() => {
                    setSelId(x.id);
                    setTab('today');
                  }}
                >
                  <span className="learn-subject-name">{x.name}</span>
                  <span className="learn-subject-meta">
                    {MODE_TEXT[x.mode]} · {x.dailyMinutes} 分钟/天
                    {x.examDate ? ` · ${x.examDate}` : ''}
                  </span>
                  <span className="learn-bar">
                    <i style={{ width: `${Math.max(2, s.percent)}%` }} />
                  </span>
                  <span className="learn-subject-foot">
                    掌握 {s.mastered}/{s.total}
                    {s.open > 0 && <em> · 错题 {s.open}</em>}
                  </span>
                </button>
              );
            })}
          </aside>
          {subject && (
            <SubjectPanel
              subject={subject}
              tab={tab}
              setTab={setTab}
              onEdit={() => setEditing(subject)}
              onPaste={() => setPasting(true)}
              onSearch={() => setSearching(true)}
              onMap={setMap}
            />
          )}
        </div>
      )}
      {editing && (
        <SubjectEditor
          subject={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={(id) => setSelId(id)}
        />
      )}
      {pasting && subject && <PasteMaterial subject={subject} onClose={() => setPasting(false)} />}
      {searching && subject && (
        <TextbookSearch subject={subject} onClose={() => setSearching(false)} />
      )}
      {map && (
        <Modal wide title="今日总结导图" onClose={() => setMap(null)}>
          <div className="map-preview" dangerouslySetInnerHTML={{ __html: map.svg }} />
          <div className="form-actions">
            <Button
              icon={FolderOpen}
              onClick={() => act('learn.openFolder', { subjectId: map.subjectId })}
            >
              打开学习目录
            </Button>
            <Button primary onClick={() => setMap(null)}>
              关闭
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function SubjectPanel({ subject, tab, setTab, onEdit, onPaste, onSearch, onMap }) {
  const { act, pending } = useApp();
  const s = stat(subject);
  const todayLesson = subject.lessons.find((l) => l.date === today());
  const planReady = subject.knowledge.length > 0 && subject.days.length > 0;
  const tabs = [
    { value: 'today', label: todayLesson ? '今日课程' : '开始学习' },
    { value: 'knowledge', label: `知识清单 ${subject.knowledge.length || ''}`.trim() },
    { value: 'plan', label: '备考计划' },
    { value: 'mistakes', label: `错题本 ${s.open || ''}`.trim() },
    { value: 'materials', label: `教材 ${subject.materials.length || ''}`.trim() },
  ];
  return (
    <section className="learn-main">
      <header className="learn-head">
        <div>
          <h2>{subject.name}</h2>
          <p className="learn-meta">
            {MODE_TEXT[subject.mode]}模式 · {LEVEL_TEXT[subject.level]} · 每天{' '}
            {subject.dailyMinutes} 分钟
            {subject.examDate && ` · ${subject.examDate}（${daysLeft(subject.examDate)}）`}
            {subject.goal && ` · 目标：${subject.goal}`}
          </p>
        </div>
        <div className="row-actions">
          <Button
            icon={FolderOpen}
            onClick={() => act('learn.openFolder', { subjectId: subject.id })}
          >
            学习目录
          </Button>
          <Button icon={PenLine} onClick={onEdit}>
            设置
          </Button>
          <IconButton
            icon={Trash2}
            label="删除这个学习任务"
            onClick={async () => {
              if (!confirm(`删除「${subject.name}」？已生成的文件会留在学习目录里。`)) return;
              await act('learn.subject.remove', { subjectId: subject.id });
            }}
          />
        </div>
      </header>
      <div className="learn-stats">
        <div>
          <strong>
            {s.mastered}/{s.total}
          </strong>
          <span>知识点已掌握</span>
        </div>
        <div>
          <strong>{subject.days.length}</strong>
          <span>计划天数</span>
        </div>
        <div>
          <strong>{s.lessons}</strong>
          <span>已生成课程</span>
        </div>
        <div>
          <strong className={s.open ? 'bad' : ''}>{s.open}</strong>
          <span>错题待订正</span>
        </div>
      </div>
      <Tabs items={tabs} value={tab} onChange={setTab} />
      {tab === 'today' && (
        <LessonTab subject={subject} lesson={todayLesson} planReady={planReady} onMap={onMap} />
      )}
      {tab === 'knowledge' && <KnowledgeTab subject={subject} planReady={planReady} />}
      {tab === 'plan' && <PlanTab subject={subject} />}
      {tab === 'mistakes' && <MistakeTab subject={subject} />}
      {tab === 'materials' && (
        <MaterialTab subject={subject} onPaste={onPaste} onSearch={onSearch} />
      )}
      {pending['learn.plan.generate'] && (
        <p className="learn-busy">
          <RefreshCw size={14} className="spin" /> 正在按教材起草知识清单与备考计划，约 30–60 秒。
        </p>
      )}
    </section>
  );
}

function LessonTab({ subject, lesson, planReady, onMap }) {
  const { act, pending, toast } = useApp();
  const planDay = subject.days.find((d) => d.date === today());
  const [answer, setAnswer] = useState('');
  const [showAnswers, setShowAnswers] = useState(false);
  const [grade, setGrade] = useState(null);

  useEffect(() => {
    setAnswer('');
    setGrade(null);
    setShowAnswers(false);
  }, [lesson?.id]);

  if (!lesson)
    return (
      <div className="learn-panel">
        <div className="learn-today">
          <div className="learn-today-head">
            <div>
              <div className="eyebrow">{today()}</div>
              <h3>{planDay ? planDay.task : '今天还没有课程'}</h3>
              <p>
                {planDay
                  ? `知识点 ${planDay.knids.join('、')} · ${planDay.practice || '按当天时间安排练习'} · 验收：${planDay.output || '提交作答'}`
                  : planReady
                    ? '按计划生成一节可以直接独立学完的课。'
                    : '先生成知识清单与备考计划，再开始每日课程。'}
              </p>
            </div>
            <Button
              primary
              icon={Sparkles}
              busy={pending['learn.lesson.generate']}
              disabled={!planReady}
              onClick={() => act('learn.lesson.generate', { subjectId: subject.id })}
            >
              开始今天的学习
            </Button>
          </div>
          {!planReady && (
            <p className="inline-note">
              还没生成知识清单和计划。去「知识清单」或「备考计划」点一次生成，它会按你放进来的教材来写。
            </p>
          )}
        </div>
        <LessonHistory subject={subject} />
      </div>
    );

  const graded = lesson.grade;
  return (
    <div className="learn-panel">
      <article className="lesson">
        <header className="lesson-head">
          <div className="eyebrow">
            {lesson.code} · {lesson.date} · 预计 {lesson.minutes} 分钟
          </div>
          <h3>{lesson.title}</h3>
          {lesson.goal && <p className="lesson-goal">{lesson.goal}</p>}
          <div className="lesson-tags">
            <span className={`tone ${STATUS_TONE[lesson.status] || 'muted'}`}>{lesson.status}</span>
            {lesson.knids.map((k) => (
              <span className="tag" key={k}>
                {k}
              </span>
            ))}
            <span className="tag">{lesson.units.length} 个单元</span>
            <span className="tag">{lesson.mixed.length} 道混合题</span>
          </div>
        </header>
        {lesson.prereq.length > 0 && (
          <p className="inline-note">需要的前置：{lesson.prereq.join('、')}</p>
        )}
        {lesson.units.map((u, i) => (
          <section className="lesson-unit" key={i}>
            <h4>
              单元 {i + 1} · {u.title}
            </h4>
            {u.concept && <p className="lesson-copy">{u.concept}</p>}
            {u.condition && (
              <p className="lesson-side">
                <span>适用条件</span>
                {u.condition}
              </p>
            )}
            {u.pitfall && (
              <p className="lesson-side bad">
                <span>常见误区</span>
                {u.pitfall}
              </p>
            )}
            <div className="lesson-example">
              <div className="lesson-example-head">
                <b>例题</b>
                <span>分步解答</span>
              </div>
              <p className="lesson-copy">{u.example.question}</p>
              <ol className="lesson-steps">
                {u.example.steps.map((step, n) => (
                  <li key={n}>
                    {step.text}
                    {step.why && <em>理由：{step.why}</em>}
                  </li>
                ))}
              </ol>
              {u.example.check && <p className="lesson-hint">结果检验：{u.example.check}</p>}
              {u.example.boundary && <p className="lesson-hint">边界条件：{u.example.boundary}</p>}
            </div>
            {u.fill.question && (
              <div className="lesson-q">
                <div className="lesson-q-head">
                  <b>同构填步题 {i + 1}</b>
                  <span>{u.fill.source}</span>
                </div>
                <p className="lesson-copy">{u.fill.question}</p>
                {u.fill.blank && <p className="lesson-hint">需要补全：{u.fill.blank}</p>}
              </div>
            )}
            {u.variants.map((v, n) => (
              <div className="lesson-q" key={n}>
                <div className="lesson-q-head">
                  <b>
                    变式 {i + 1}-{n + 1}
                  </b>
                  <span>{v.source}</span>
                </div>
                <p className="lesson-copy">{v.question}</p>
                {v.changed && <p className="lesson-hint">改动：{v.changed}</p>}
              </div>
            ))}
          </section>
        ))}
        {lesson.mixed.length > 0 && (
          <section className="lesson-unit">
            <h4>混合练习</h4>
            <p className="lesson-hint">不提示用哪种方法，自己判断。</p>
            {lesson.mixed.map((m, i) => (
              <div className="lesson-q" key={i}>
                <div className="lesson-q-head">
                  <b>混合 {i + 1}</b>
                  <span>{m.source}</span>
                </div>
                <p className="lesson-copy">{m.question}</p>
              </div>
            ))}
          </section>
        )}
        {lesson.review && (
          <section className="lesson-unit">
            <h4>今日复习要点</h4>
            <p className="lesson-copy">{lesson.review}</p>
          </section>
        )}
        <div className="lesson-actions">
          <Button icon={showAnswers ? Check : BookOpen} onClick={() => setShowAnswers((x) => !x)}>
            {showAnswers ? '收起答案' : '做完再看答案'}
          </Button>
          <Button
            icon={FileDown}
            busy={pending['learn.pdf']}
            onClick={async () => {
              const r = await act('learn.pdf', {
                subjectId: subject.id,
                lessonId: lesson.id,
              });
              if (r) toast('已导出紧凑版与宽松版 PDF');
            }}
          >
            导出 PDF
          </Button>
          <Button
            icon={GitBranch}
            busy={pending['learn.map.generate']}
            onClick={async () => {
              const r = await act('learn.map.generate', {
                subjectId: subject.id,
                lessonId: lesson.id,
              });
              if (r) onMap({ ...r, subjectId: subject.id });
            }}
          >
            生成导图
          </Button>
        </div>
        {showAnswers && (
          <section className="lesson-answers">
            <h4>答案与解析</h4>
            {lesson.answers.length ? (
              lesson.answers.map((a, i) => (
                <div key={i}>
                  <b>{a.ref}</b>
                  <p>{a.body}</p>
                </div>
              ))
            ) : (
              <p className="lesson-hint">这节课没有返回答案，建议重新生成。</p>
            )}
          </section>
        )}
      </article>

      <section className="answer-block">
        <h4>写你的作答</h4>
        <p className="lesson-hint">
          按题号写，例如「填步1：…；变式1-1：…」。只提交你做过的题，没写的会记为未作答，不会替你补。
        </p>
        <textarea
          rows={7}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="填步1：……&#10;变式1-1：……&#10;混合1：……"
        />
        <div className="form-actions">
          <Button
            primary
            icon={Check}
            busy={pending['learn.lesson.submit']}
            disabled={!answer.trim()}
            onClick={async () => {
              const r = await act('learn.lesson.submit', {
                subjectId: subject.id,
                lessonId: lesson.id,
                text: answer,
              });
              if (r) setGrade(r.grade);
            }}
          >
            提交核对
          </Button>
        </div>
        {(grade || graded) && (
          <div className="grade-block">
            <h4>核对结果</h4>
            <p className="lesson-copy">{(grade || graded).summary}</p>
            {(grade || graded).items.map((x, i) => (
              <div className="grade-row" key={i}>
                <div>
                  <b>{x.ref}</b>
                  <span className={`tone ${x.verdict === '正确' ? 'ok' : 'bad'}`}>{x.verdict}</span>
                  {x.cause && x.cause !== '未知' && <span className="tag">错因 {x.cause}</span>}
                </div>
                {x.wrongStep && <p>错在这一步：{x.wrongStep}</p>}
                {x.correct && <p className="grade-fix">订正：{x.correct}</p>}
              </div>
            ))}
            {(grade || graded).next && (
              <p className="inline-note">下一步：{(grade || graded).next}</p>
            )}
            {(grade || graded).missing?.length > 0 && (
              <p className="inline-note">
                有 {(grade || graded).missing.length}{' '}
                道题没有被核对到（可能是题号写错），没写答案的题不计入掌握。
              </p>
            )}
          </div>
        )}
      </section>
      <LessonHistory subject={subject} />
    </div>
  );
}

function LessonHistory({ subject }) {
  const lessons = [...(subject.lessons || [])].reverse();
  if (!lessons.length) return null;
  return (
    <section className="lesson-history">
      <h4>历史课程</h4>
      {lessons.slice(0, 12).map((l) => (
        <div className="history-row" key={l.id}>
          <span className="num">{l.code}</span>
          <span>{l.date}</span>
          <span className="history-title">{l.title}</span>
          <span className={`tone ${STATUS_TONE[l.status] || 'muted'}`}>{l.status}</span>
        </div>
      ))}
    </section>
  );
}

function KnowledgeTab({ subject, planReady }) {
  const { act, pending } = useApp();
  if (!subject.knowledge.length)
    return (
      <div className="learn-panel">
        <Empty
          title="还没有知识清单"
          action={
            <Button
              primary
              icon={Sparkles}
              busy={pending['learn.plan.generate']}
              onClick={() => act('learn.plan.generate', { subjectId: subject.id })}
            >
              按教材生成
            </Button>
          }
        >
          清单会把科目拆成可检查的知识点，每项带优先级、来源和“怎么算学会”。没有教材时也能出初版，但会标「范围待核」。
        </Empty>
      </div>
    );
  const groups = [
    ['高', '高优先'],
    ['中', '中优先'],
    ['低', '低优先'],
  ];
  return (
    <div className="learn-panel">
      {!planReady && (
        <p className="inline-note">清单已生成，但还没有逐日计划，去「备考计划」生成。</p>
      )}
      {groups.map(([key, label]) => {
        const rows = subject.knowledge.filter((k) => k.priority === key);
        if (!rows.length) return null;
        return (
          <section className="kn-group" key={key}>
            <h4>
              {label} <span className="num">{rows.length}</span>
            </h4>
            {rows.map((k) => (
              <div className="kn-row" key={k.id}>
                <span className="kn-id num">{k.id}</span>
                <div className="kn-body">
                  <div className="kn-title">
                    {k.topic}
                    {k.prereq.length > 0 && <em>前置 {k.prereq.join('、')}</em>}
                  </div>
                  {k.concept && <p>{k.concept}</p>}
                  {k.condition && <p className="kn-sub">条件：{k.condition}</p>}
                  {k.task && <p className="kn-sub">题型：{k.task}</p>}
                  {k.verify && <p className="kn-sub">算学会：{k.verify}</p>}
                  <p className="kn-sub">来源：{k.source}</p>
                </div>
                <select
                  aria-label={`${k.id} 掌握状态`}
                  value={k.status}
                  onChange={(e) =>
                    act('learn.knowledge.status', {
                      subjectId: subject.id,
                      knid: k.id,
                      status: e.target.value,
                    })
                  }
                >
                  <option value="未学">未学</option>
                  <option value="待核">待核</option>
                  <option value="待测">待测</option>
                  <option value="已掌握">已掌握</option>
                </select>
              </div>
            ))}
          </section>
        );
      })}
      <div className="form-actions">
        <Button
          icon={RefreshCw}
          busy={pending['learn.plan.generate']}
          onClick={() => {
            if (
              subject.knowledge.length &&
              !confirm('重新生成会重写清单与逐日计划，已掌握的标记会按同名知识点保留。继续？')
            )
              return;
            act('learn.plan.generate', { subjectId: subject.id });
          }}
        >
          重新生成清单与计划
        </Button>
      </div>
    </div>
  );
}

function PlanTab({ subject }) {
  const { act, pending } = useApp();
  if (!subject.days.length)
    return (
      <div className="learn-panel">
        <Empty
          title="还没有备考计划"
          action={
            <Button
              primary
              icon={Sparkles}
              busy={pending['learn.plan.generate']}
              onClick={() => act('learn.plan.generate', { subjectId: subject.id })}
            >
              生成计划
            </Button>
          }
        >
          计划按知识点编号排，只给前 14
          天的逐日安排；之后的日期按阶段目标滚动生成，避免一次排到考试前一天然后全部作废。
        </Empty>
      </div>
    );
  return (
    <div className="learn-panel">
      {subject.stages.map((s, i) => (
        <div className="stage-row" key={i}>
          <div className="stage-head">
            <strong>{s.name}</strong>
            <span>
              {s.from || '?'} → {s.to || '?'}
            </span>
          </div>
          {s.goal && <p>目标：{s.goal}</p>}
          {s.exit && <p className="lesson-hint">切换标准：{s.exit}</p>}
        </div>
      ))}
      <div className="plan-days">
        {subject.days.map((d) => (
          <div className={`plan-day ${d.date === today() ? 'today' : ''}`} key={d.day}>
            <div className="plan-day-head">
              <b>第 {d.day} 天</b>
              <span>{d.date}</span>
              <span className="num">{d.minutes} 分钟</span>
            </div>
            <p className="plan-day-task">{d.task}</p>
            <p className="lesson-hint">
              {d.knids.join('、')}
              {d.practice ? ` · 练习：${d.practice}` : ''}
              {d.output ? ` · 验收：${d.output}` : ''}
            </p>
          </div>
        ))}
      </div>
      {subject.assumptions.length > 0 && (
        <section className="assumptions">
          <h4>假设与待核</h4>
          {subject.assumptions.map((a, i) => (
            <p key={i}>· {a}</p>
          ))}
        </section>
      )}
      <div className="form-actions">
        <Button
          icon={RefreshCw}
          busy={pending['learn.plan.generate']}
          onClick={() => act('learn.plan.generate', { subjectId: subject.id })}
        >
          按最新材料重排
        </Button>
      </div>
    </div>
  );
}

function MistakeTab({ subject }) {
  const { act, pending } = useApp();
  const list = [...(subject.mistakes || [])].reverse();
  if (!list.length)
    return (
      <div className="learn-panel">
        <Empty title="还没有错题">
          提交课程作答后，答错或没答的题会自动进这里，带上具体错步、错因和一道改变条件的复做题。
        </Empty>
      </div>
    );
  return (
    <div className="learn-panel">
      {list.map((m) => (
        <div className="mistake-row" key={m.id}>
          <div className="mistake-head">
            <span className="num">{m.code}</span>
            <b>{m.topic}</b>
            <span className="tag">{m.ref}</span>
            <span className={`tone ${STATUS_TONE[m.status] || 'muted'}`}>{m.status}</span>
            {m.cause && m.cause !== '未知' && <span className="tag">错因 {m.cause}</span>}
          </div>
          {m.question && <p className="mistake-q">原题：{m.question}</p>}
          {m.wrongStep && <p className="mistake-wrong">具体错步：{m.wrongStep}</p>}
          {m.fix && <p className="mistake-fix">订正：{m.fix}</p>}
          {m.redoQuestion && <p className="mistake-redo">复做题：{m.redoQuestion}</p>}
          <div className="mistake-foot">
            <span>
              复做记录：
              {m.redo.length ? m.redo.map((r) => `${r.date} ${r.result}`).join('；') : '未复做'}
            </span>
            <div className="row-actions">
              <Button
                busy={pending['learn.mistake.redo']}
                onClick={() =>
                  act('learn.mistake.redo', { subjectId: subject.id, id: m.id, result: '仍错' })
                }
              >
                复做仍错
              </Button>
              <Button
                primary
                icon={Check}
                busy={pending['learn.mistake.redo']}
                onClick={() =>
                  act('learn.mistake.redo', { subjectId: subject.id, id: m.id, result: '已掌握' })
                }
              >
                复做通过
              </Button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function MaterialTab({ subject, onPaste, onSearch }) {
  const { act, pending, toast } = useApp();
  return (
    <div className="learn-panel">
      <div className="material-actions">
        <Button
          icon={Upload}
          busy={pending['file.textbook']}
          onClick={async () => {
            const r = await act('file.textbook', { subjectId: subject.id });
            if (r) toast(`已加入教材：${r.material.name}`);
          }}
        >
          上传本地文件
        </Button>
        <Button icon={PenLine} onClick={onPaste}>
          粘贴正文
        </Button>
        <Button icon={Search} onClick={onSearch} busy={pending['learn.textbook.search']}>
          让 AI 找教材
        </Button>
      </div>
      <p className="inline-note">
        支持 PDF、DOCX、TXT、Markdown。单个文件最多读取前 30 万字，超出部分不参与生成。
      </p>
      {subject.materials.length ? (
        <div className="material-list">
          {subject.materials.map((m) => (
            <div className="material-row" key={m.id}>
              <div>
                <b>{m.name}</b>
                <small>
                  {m.kind}
                  {m.license ? ` · ${m.license}` : ''} · {m.chars.toLocaleString()} 字 ·{' '}
                  {m.addedAt.slice(0, 10)}
                </small>
                {m.origin && <small className="path-text">{m.origin}</small>}
              </div>
              <div className="row-actions">
                {m.origin && (
                  <IconButton
                    icon={ExternalLink}
                    label="打开来源"
                    onClick={() => act('external.open', { url: m.origin })}
                  />
                )}
                <IconButton
                  icon={Trash2}
                  label="移除这份教材"
                  onClick={() => act('learn.material.remove', { subjectId: subject.id, id: m.id })}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty title="还没有教材">
          放了教材之后，知识清单会按章节和例题来写，而不是按学科通用大纲猜。
        </Empty>
      )}
    </div>
  );
}

function SubjectEditor({ subject, onClose, onSaved }) {
  const { act, pending } = useApp();
  const [form, setForm] = useState(
    subject || {
      name: '',
      mode: 'exam',
      level: 'zero',
      examDate: '',
      dailyMinutes: 90,
      goal: '',
      notes: '',
    },
  );
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <Modal title={subject ? '学习任务设置' : '新建学习任务'} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act('learn.subject.save', form);
          if (r) {
            if (r.subjectId) onSaved?.(r.subjectId);
            onClose();
          }
        }}
      >
        <Field label="科目 / 考试名称" hint="例如：概率论与数理统计、408 计算机统考、六级">
          <input
            required
            maxLength={120}
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="概率论与数理统计"
          />
        </Field>
        <div className="form-grid">
          <Field label="模式">
            <select value={form.mode} onChange={(e) => set('mode', e.target.value)}>
              <option value="exam">备考模式（有考试）</option>
              <option value="goal">目标模式（有目标分数/等级）</option>
            </select>
          </Field>
          <Field label="起点">
            <select value={form.level} onChange={(e) => set('level', e.target.value)}>
              <option value="zero">零基础</option>
              <option value="review">复习</option>
            </select>
          </Field>
        </div>
        <div className="form-grid">
          <Field label="考试 / 目标日期">
            <input
              type="date"
              value={form.examDate || ''}
              onChange={(e) => set('examDate', e.target.value)}
            />
          </Field>
          <Field label="每天可用分钟">
            <input
              type="number"
              min="20"
              max="480"
              value={form.dailyMinutes}
              onChange={(e) => set('dailyMinutes', +e.target.value)}
            />
          </Field>
        </div>
        <Field label="目标或要求" hint="分数、等级、名次，或者“把这几章学明白”。会写进课程目标。">
          <textarea
            rows={2}
            value={form.goal || ''}
            onChange={(e) => set('goal', e.target.value)}
          />
        </Field>
        <Field
          label="补充说明"
          hint="已经学到哪、哪里最弱、老师强调的范围。比教材目录更能决定重点。"
        >
          <textarea
            rows={3}
            value={form.notes || ''}
            onChange={(e) => set('notes', e.target.value)}
          />
        </Field>
        <div className="form-actions">
          <Button type="button" onClick={onClose}>
            取消
          </Button>
          <Button primary busy={pending['learn.subject.save']}>
            {subject ? '保存设置' : '创建'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function PasteMaterial({ subject, onClose }) {
  const { act, pending } = useApp();
  const [form, setForm] = useState({ name: '', text: '', license: '' });
  return (
    <Modal title="粘贴教材正文" wide onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act('learn.material.add', { subjectId: subject.id, ...form });
          if (r) onClose();
        }}
      >
        <Field label="材料名称">
          <input
            required
            maxLength={200}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="教材第 3 章 随机变量的数字特征"
          />
        </Field>
        <Field label="正文" hint="直接粘贴章节文本或笔记。超过 30 万字会被截断。">
          <textarea
            required
            rows={12}
            value={form.text}
            onChange={(e) => setForm({ ...form, text: e.target.value })}
          />
        </Field>
        <Field label="来源或授权说明（可选）">
          <input
            maxLength={120}
            value={form.license}
            onChange={(e) => setForm({ ...form, license: e.target.value })}
            placeholder="自购教材 / 老师讲义 / 公开网页"
          />
        </Field>
        <div className="form-actions">
          <Button type="button" onClick={onClose}>
            取消
          </Button>
          <Button primary busy={pending['learn.material.add']}>
            加入教材
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function TextbookSearch({ subject, onClose }) {
  const { act, pending, toast } = useApp();
  const [query, setQuery] = useState(`${subject.name} 教材 讲义`);
  const [results, setResults] = useState(null);
  const [busyId, setBusyId] = useState('');
  return (
    <Modal wide title="搜索教材与讲义" onClose={onClose}>
      <p className="inline-note">
        只抓取公开可访问的网页或
        PDF。受版权保护的教材请用你已购买的纸质书或电子版导入；抓到的内容只存在本机，用于生成课程。
      </p>
      <div className="search-inline">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="科目、教材名或作者"
        />
        <Button
          icon={Search}
          busy={pending['learn.textbook.search']}
          onClick={async () => {
            const r = await act('learn.textbook.search', { subjectId: subject.id, query });
            if (r) setResults(r.results);
          }}
        >
          搜索
        </Button>
      </div>
      {results &&
        (results.length ? (
          <div className="search-results">
            {results.map((r) => (
              <div className="search-result-row" key={r.url}>
                <div>
                  <b>{r.title}</b>
                  <small>{r.host}</small>
                  {r.snippet && <p>{r.snippet.slice(0, 140)}</p>}
                </div>
                <div className="row-actions">
                  <IconButton
                    icon={ExternalLink}
                    label="打开原页面"
                    onClick={() => act('external.open', { url: r.url })}
                  />
                  <Button
                    busy={busyId === r.url}
                    onClick={async () => {
                      setBusyId(r.url);
                      const value = await act('learn.material.add', {
                        subjectId: subject.id,
                        url: r.url,
                        name: r.title,
                        license: '公开网页',
                        kind: '链接',
                      });
                      setBusyId('');
                      if (value) {
                        toast('已抓取正文并加入教材');
                        onClose();
                      }
                    }}
                  >
                    抓取正文
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="没有可用结果" />
        ))}
      <div className="form-actions">
        <Button onClick={onClose}>关闭</Button>
      </div>
    </Modal>
  );
}
