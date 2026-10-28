import { useState } from 'react';
import {
  Plus,
  ArrowRight,
  GripVertical,
  MoreHorizontal,
  Check,
  RefreshCw,
  CalendarDays,
  Target,
  TriangleAlert,
  ExternalLink,
  Pause,
  Play,
  BookOpen,
} from 'lucide-react';
import { useApp, today } from './App.jsx';
import { Button, IconButton, Empty, Modal, Field, PageHead, minutes, dateText } from './ui.jsx';
import {
  TASK_QUADRANTS,
  timeAllocation,
  orbitPoint,
  orbitArc,
  hoursLabel,
} from './timeAllocation.mjs';

function TimeOrbit({ tasks, budget, onEdit, onHighlight, highlighted }) {
  const allocation = timeAllocation(tasks, budget);
  const [moving, setMoving] = useState(() => {
    try {
      return localStorage.getItem('assistant-orbit-motion') === 'true';
    } catch {
      return false;
    }
  });
  const toggleMotion = () => {
    setMoving(!moving);
    try {
      localStorage.setItem('assistant-orbit-motion', String(!moving));
    } catch {}
  };
  const marker = orbitPoint(allocation.endAngle);
  const limitInner = orbitPoint(allocation.budgetAngle, 91);
  const limitOuter = orbitPoint(allocation.budgetAngle, 105);
  return (
    <section className={`time-orbit ${moving ? 'is-moving' : ''}`} aria-label="今日时间轨道">
      <div className="orbit-heading">
        <h2>今日时间轨道</h2>
        <IconButton
          icon={moving ? Pause : Play}
          label={moving ? '暂停轨道运动' : '开启轨道运动'}
          aria-pressed={moving}
          onClick={toggleMotion}
        />
      </div>
      <div className="orbit-stage">
        <svg
          className="orbit-art"
          viewBox="0 0 320 266"
          aria-label={`已安排${allocation.scheduled}分钟，预算${allocation.budget}分钟；点击时间段编辑任务`}
        >
          <g className="orbit-construction" fill="none">
            <path d="M20 133h280M160 7v252" className="orbit-guide" />
            <g className="orbit-meridians">
              <ellipse cx="160" cy="133" rx="119" ry="44" transform="rotate(-36 160 133)" />
              <ellipse cx="160" cy="133" rx="119" ry="44" transform="rotate(36 160 133)" />
              <ellipse cx="160" cy="133" rx="44" ry="119" />
              <ellipse cx="160" cy="133" rx="119" ry="76" />
            </g>
            <circle cx="160" cy="133" r="98" className="orbit-track" />
          </g>
          {allocation.segments.map(({ task, start, sweep }) => (
            <path
              key={task.assignmentId}
              d={orbitArc(start, sweep)}
              fill="none"
              className={`orbit-segment ${task.status === 'done' ? 'completed' : ''} ${highlighted === task.id ? 'highlighted' : ''}`}
              role="button"
              tabIndex="0"
              aria-label={`编辑 ${task.title}，${task.minutes}分钟${task.status === 'done' ? '，已完成' : ''}`}
              onClick={() => onEdit(task)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onEdit(task);
                }
              }}
              onMouseEnter={() => onHighlight(task.id)}
              onMouseLeave={() => onHighlight(null)}
              onFocus={() => onHighlight(task.id)}
              onBlur={() => onHighlight(null)}
            >
              <title>
                {task.title} · {task.minutes} 分钟 · {task.status === 'done' ? '已完成' : '待完成'}
              </title>
            </path>
          ))}
          <circle cx="160" cy="133" r="65" className="orbit-center-mask" />
          {allocation.scheduled > 0 && (
            <circle cx={marker.x} cy={marker.y} r="3" className="orbit-signal" />
          )}
          {allocation.remaining < 0 && (
            <line
              x1={limitInner.x}
              y1={limitInner.y}
              x2={limitOuter.x}
              y2={limitOuter.y}
              className="orbit-limit"
            >
              <title>每日预算边界</title>
            </line>
          )}
        </svg>
        <div className="orbit-value">
          <span>今日已安排</span>
          <strong>
            {hoursLabel(allocation.scheduled)}
            <small> h</small>
          </strong>
          <span>预算 {hoursLabel(allocation.budget)} 小时</span>
        </div>
      </div>
      <div className={`orbit-capacity ${allocation.remaining < 0 ? 'over-budget' : ''}`}>
        <span>
          {allocation.remaining >= 0 ? '预留' : '超出预算'}{' '}
          <strong>{minutes(Math.abs(allocation.remaining))}</strong>
        </span>
        <span>已完成 {minutes(allocation.completed)}</span>
      </div>
      <div className="orbit-key">
        <span>
          <i className="key-completed" />
          已完成
        </span>
        <span>
          <i className="key-planned" />
          待完成
        </span>
        <span>每段对应一项任务</span>
      </div>
      {allocation.remaining < 0 && (
        <p className="orbit-over-note">圆周按已安排时长分配，刻线标出预算边界。</p>
      )}
    </section>
  );
}

export function TodayPage() {
  const { state, data, settings, go, act, pending, editTask, showSuggestions } = useApp();
  const [drag, setDrag] = useState(null),
    [drop, setDrop] = useState(null),
    [completion, setCompletion] = useState(null),
    [note, setNote] = useState(''),
    [actual, setActual] = useState(''),
    [highlighted, setHighlighted] = useState(null);
  const tasks = state.assignments
    .filter((a) => a.date === today() && a.status !== 'cancelled')
    .flatMap((a) => {
      const task = state.tasks.find((t) => t.id === a.taskId);
      return task
        ? [
            {
              ...task,
              assignmentId: a.id,
              status: a.status,
              note: a.note,
              actualMinutes: a.actualMinutes,
            },
          ]
        : [];
    });
  const upcoming = state.events
    .filter((e) => e.at >= today())
    .sort((a, b) => a.at.localeCompare(b.at));
  const plan = state.plans.at(-1);
  const brief = state.briefs.find((b) => b.date === today());
  const learning = (state.subjects || [])
    .map((subject) => ({
      subject,
      lesson: subject.lessons?.find((l) => l.date === today()),
      plan: subject.days?.find((d) => d.date === today()),
    }))
    .filter((x) => x.lesson || x.plan)
    .slice(0, 2);
  const briefItems = (brief?.ids || [])
    .map((id) => state.contents.find((c) => c.id === id))
    .filter((c) => c && !c.hidden);
  const run = state.runs.find((r) => r.kind === 'daily' && r.date === today());
  const candidates = state.tasks.filter(
    (t) =>
      t.state === 'candidate' &&
      !state.assignments.some(
        (a) => a.date === today() && a.taskId === t.id && a.status !== 'cancelled',
      ),
  );
  const completed = tasks.filter((t) => t.status === 'done').length;
  const moveTask = async (e, quadrant) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain') || drag;
    if (tasks.some((t) => t.id === taskId))
      await act('task.update', {
        id: taskId,
        important: quadrant.important,
        urgent: quadrant.urgent,
      });
    setDrag(null);
    setDrop(null);
  };
  return (
    <div className="coordinate-day">
      <PageHead
        eyebrow={new Date().toLocaleDateString('zh-CN', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          weekday: 'long',
        })}
        title="把今天，放进坐标。"
        description={
          tasks.length
            ? `已确认 ${tasks.length} 项行动，先推进重要的事，再为变化留出空间。`
            : '从建议中确认今天的行动，或手动添加一项任务。'
        }
      >
        <Button icon={Plus} onClick={() => editTask({})}>
          添加任务
        </Button>
      </PageHead>
      <div className="today-layout">
        <section className="today-main" aria-label="今日任务坐标">
          <div className="section-heading coordinate-heading">
            <h2>今日四象限</h2>
            <span>
              {completed} / {tasks.length} 已完成
            </span>
            <button className="text-link" onClick={showSuggestions}>
              任务建议{candidates.length > 0 ? ` ${candidates.length}` : ''}
              <ArrowRight size={15} />
            </button>
          </div>
          <div className="coordinate-frame">
            <span className="axis-label axis-y">
              重要性 <span aria-hidden="true">↑</span>
            </span>
            <div className="quadrants coordinate-grid">
              {TASK_QUADRANTS.map((quadrant) => {
                const rows = tasks.filter(
                  (t) => t.important === quadrant.important && t.urgent === quadrant.urgent,
                );
                return (
                  <section
                    key={quadrant.key}
                    data-quadrant={quadrant.key}
                    className={`quadrant ${quadrant.urgent ? 'is-urgent' : ''} ${quadrant.important ? 'is-important' : ''} ${drop === quadrant.key ? 'drop-target' : ''}`}
                    aria-label={quadrant.label}
                    onDragOver={(e) => {
                      if (drag) {
                        e.preventDefault();
                        setDrop(quadrant.key);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) setDrop(null);
                    }}
                    onDrop={(e) => moveTask(e, quadrant)}
                  >
                    <div className="quadrant-header">
                      <h3>{quadrant.label}</h3>
                      <span>
                        {rows.length
                          ? `${rows.reduce((n, t) => n + t.minutes, 0)} 分钟`
                          : quadrant.hint}
                      </span>
                    </div>
                    <div className="quadrant-tasks">
                      {rows.length ? (
                        rows.map((t) => (
                          <div
                            key={t.assignmentId}
                            data-task-id={t.id}
                            className={`task-row ${t.status === 'done' ? 'done' : ''} ${drag === t.id ? 'dragging' : ''} ${highlighted === t.id ? 'orbit-highlighted' : ''}`}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', t.id);
                              e.dataTransfer.effectAllowed = 'move';
                              setDrag(t.id);
                            }}
                            onDragEnd={() => {
                              setDrag(null);
                              setDrop(null);
                            }}
                            onMouseEnter={() => setHighlighted(t.id)}
                            onMouseLeave={() => setHighlighted(null)}
                          >
                            <GripVertical size={14} className="grip" aria-hidden="true" />
                            <button
                              className="task-check"
                              role="checkbox"
                              aria-checked={t.status === 'done'}
                              aria-label={`${t.status === 'done' ? '取消完成' : '完成'} ${t.title}`}
                              disabled={pending['assignment.update']}
                              onClick={() =>
                                act('assignment.update', {
                                  id: t.assignmentId,
                                  status: t.status === 'done' ? 'planned' : 'done',
                                })
                              }
                            >
                              {t.status === 'done' && <Check size={12} />}
                            </button>
                            <button
                              className="task-title"
                              onClick={() => editTask(t)}
                              title={`${t.title} · 点击编辑任务与四象限`}
                            >
                              {t.title}
                            </button>
                            <span className="task-minutes num">
                              {t.minutes}
                              <small> 分钟</small>
                            </span>
                            <IconButton
                              icon={MoreHorizontal}
                              label={`记录 ${t.title} 完成情况`}
                              onClick={() => {
                                setCompletion(t);
                                setNote(t.note || '');
                                setActual(t.actualMinutes ?? '');
                              }}
                            />
                          </div>
                        ))
                      ) : (
                        <div className="quadrant-empty">
                          <span aria-hidden="true">—</span>
                          <p>
                            暂无已确认任务
                            <small>
                              {quadrant.important ? '为重要的事保留空间' : '不必填满每个象限'}
                            </small>
                          </p>
                        </div>
                      )}
                    </div>
                  </section>
                );
              })}
              <span className="coordinate-origin" aria-hidden="true">
                +
              </span>
            </div>
            <span className="axis-label axis-x">
              紧急程度 <span aria-hidden="true">→</span>
            </span>
          </div>
          <div className="coordinate-caption">
            <span>
              <i />
              确认后的行动，才进入今天
            </span>
            <span>拖动调整象限 · 点击任务可手动编辑</span>
          </div>
          {data.capacity.remaining < 0 && (
            <div className="inline-warning">
              <TriangleAlert size={16} />
              已超出预算 {minutes(-data.capacity.remaining)}，可从任务建议中调整。
            </div>
          )}
        </section>
        <aside className="today-rail">
          <TimeOrbit
            tasks={tasks}
            budget={settings.dailyMinutes}
            onEdit={editTask}
            onHighlight={setHighlighted}
            highlighted={highlighted}
          />
          {learning.length > 0 && (
            <section className="rail-section">
              <div className="rail-heading">
                <h2>今日学习</h2>
                <button className="text-link" onClick={() => go('learn')}>
                  学习 <ArrowRight size={14} />
                </button>
              </div>
              {learning.map(({ subject, lesson, plan }) => (
                <div className="weekly-item" key={subject.id}>
                  <BookOpen size={15} />
                  <div>
                    <strong>{subject.name}</strong>
                    <p>
                      {lesson ? `${lesson.code} ${lesson.title} · ${lesson.status}` : plan.task}
                    </p>
                    <button className="text-link" onClick={() => go('learn')}>
                      {lesson ? '继续这一节' : '开始今天的学习'} <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}
          <section className="rail-section upcoming-section">
            <div className="rail-heading">
              <h2>下一个节点</h2>
              <button className="text-link" onClick={() => go('career')}>
                求职中心 <ArrowRight size={14} />
              </button>
            </div>
            {upcoming.length ? (
              upcoming.slice(0, 1).map((e) => (
                <div className="upcoming" key={e.id}>
                  <CalendarDays size={18} />
                  <div>
                    <strong>{[e.company, e.title].filter(Boolean).join(' / ')}</strong>
                    <p>
                      {e.type} · {dateText(e.at)}
                      {e.round ? ` · ${e.round}` : ''}
                    </p>
                    <button className="text-link" onClick={() => go('career')}>
                      查看准备 <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className="rail-empty">暂无近期笔面试，先推进今天的准备。</p>
            )}
          </section>
          <section className="rail-section weekly-section">
            <div className="rail-heading">
              <h2>本周重点</h2>
              <button className="text-link" onClick={() => go('plans')}>
                周计划 <ArrowRight size={14} />
              </button>
            </div>
            {plan ? (
              <p className="preserve weekly-copy">{plan.week}</p>
            ) : state.goals.filter((g) => g.status === 'active' && g.weekly).length ? (
              state.goals
                .filter((g) => g.status === 'active' && g.weekly)
                .slice(0, 2)
                .map((g) => (
                  <div className="weekly-item" key={g.id}>
                    <Target size={15} />
                    <div>
                      <strong>{g.title}</strong>
                      <p>{g.weekly}</p>
                    </div>
                  </div>
                ))
            ) : (
              <p className="rail-empty">确定阶段目标，再安排本周重点。</p>
            )}
          </section>
        </aside>
      </div>
      <section className="brief-strip">
        <div className="section-heading">
          <h2>留一点时间，看见世界</h2>
          <span>
            {brief
              ? `${briefItems.length} 条 · ${briefItems.filter((c) => c.isVideo).length} 个视频`
              : '今日简报尚未生成'}
          </span>
          <button className="text-link" onClick={() => go('brief')}>
            阅读精选 <ArrowRight size={16} />
          </button>
        </div>
        {run && (
          <div className={`run-caption ${run.status === 'running' ? 'running' : ''}`}>
            <span className="status-dot" />
            {run.status === 'running'
              ? `${run.stage} · ${run.completedSources}/${run.totalSources} 个来源`
              : run.message}
            {run.status === 'running' && (
              <button onClick={() => act('run.cancel', { id: run.id })}>取消</button>
            )}
          </div>
        )}
        {briefItems.length ? (
          <div className="brief-preview">
            {briefItems.slice(0, 3).map((item) => (
              <button key={item.id} onClick={() => go('brief')}>
                <div>
                  <small>
                    {item.category || '精选内容'} · {item.source}
                  </small>
                  <strong>{item.title}</strong>
                  <p>{item.summary || item.preview || '展开查看摘要、推荐理由与内容依据'}</p>
                </div>
                <ArrowRight size={16} />
              </button>
            ))}
          </div>
        ) : (
          <div className="day-brief-empty">
            <div>
              <strong>打开今天的信息窗口</strong>
              <p>
                {run?.status === 'running'
                  ? '正在整合你启用的来源，完成后可查看精选。'
                  : '更新简报，获取与你的目标和兴趣相关的内容。'}
              </p>
            </div>
            <Button
              icon={RefreshCw}
              busy={pending['brief.refresh'] || run?.status === 'running'}
              onClick={() => act('brief.refresh', { force: true })}
            >
              更新简报
            </Button>
          </div>
        )}
      </section>
      <NewsStrip />
      {completion && (
        <Modal title="记录任务进展" onClose={() => setCompletion(null)}>
          <h3>{completion.title}</h3>
          <Field label="实际用时（可选，分钟）">
            <input
              type="number"
              min="0"
              max="1440"
              value={actual}
              onChange={(e) => setActual(e.target.value)}
            />
          </Field>
          <Field label="困难或完成备注">
            <textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="form-actions">
            <Button
              busy={pending['assignment.update']}
              onClick={async () => {
                const r = await act(
                  'assignment.update',
                  { id: completion.assignmentId, status: 'cancelled' },
                  '已移回任务建议',
                );
                if (r) setCompletion(null);
              }}
            >
              移出今天
            </Button>
            <Button
              primary
              busy={pending['assignment.update']}
              onClick={async () => {
                const r = await act(
                  'assignment.update',
                  { id: completion.assignmentId, note, actualMinutes: actual },
                  '进展已保存',
                );
                if (r) setCompletion(null);
              }}
            >
              保存记录
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function NewsStrip() {
  const { state, act, pending } = useApp();
  const [region, setRegion] = useState('国内');
  const [detail, setDetail] = useState(null);
  const [reading, setReading] = useState(false);
  const meta = state.newsMeta || {};
  const news = state.news || [];
  const regionNews = news.filter(
    (n) => (['国内', '国际'].includes(n.region) ? n.region : '未分类') === region,
  );
  const list = regionNews.slice(0, 16);
  const total = regionNews.length;
  const busy = pending['news.refresh'];
  const open = async (item) => {
    setDetail(item);
    setReading(true);
    const value = await act('news.read', { id: item.id });
    setReading(false);
    if (value) setDetail(value);
  };
  return (
    <section className="news-strip">
      <div className="section-heading">
        <h2>每日新闻</h2>
        <div className="news-tabs">
          {['国内', '国际', '未分类'].map((r) => (
            <button key={r} className={region === r ? 'active' : ''} onClick={() => setRegion(r)}>
              {r}
            </button>
          ))}
        </div>
        <span>
          {meta.day === today() ? `${total} 条 · 已收录` : '尚未更新'}
          {meta.errors?.length ? ` · ${meta.errors.length} 个来源失败` : ''}
        </span>
        <button
          className="text-link"
          disabled={busy}
          onClick={() => act('news.refresh', { force: true })}
        >
          {busy ? '更新中' : '重新获取'} <RefreshCw size={14} />
        </button>
      </div>
      {list.length ? (
        <ol className="news-grid">
          {list.map((n) => (
            <li key={n.id}>
              <button onClick={() => open(n)} title={n.title}>
                {n.title}
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <Empty title={meta.day ? '这个分类暂时没有内容' : '正在读取官方来源'} />
      )}
      {detail && (
        <Modal title={detail.title} wide onClose={() => setDetail(null)}>
          <div className="news-detail">
            <p className="news-detail-meta">
              {detail.source}
              {detail.publishedAt ? ` · ${dateText(detail.publishedAt)}` : ''}
            </p>
            {reading ? (
              <p className="news-note">正在读取正文…</p>
            ) : detail.text ? (
              detail.text
                .split('\n')
                .map((t) => t.trim())
                .filter(Boolean)
                .map((t, i) => <p key={i}>{t}</p>)
            ) : (
              <p className="news-note">这个页面没有可提取的正文，请打开原文阅读。</p>
            )}
            <div className="form-actions">
              <Button icon={ExternalLink} onClick={() => act('external.open', { url: detail.url })}>
                打开原文
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
