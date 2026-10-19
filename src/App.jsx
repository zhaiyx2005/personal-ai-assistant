import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import {
  Crosshair,
  Sun,
  Moon,
  Search,
  Home,
  FileText,
  Briefcase,
  Target,
  MessagesSquare,
  Settings,
  Plus,
  ArrowRight,
  GripVertical,
  MoreHorizontal,
  Check,
  RefreshCw,
  X,
  Menu,
  CalendarDays,
  TriangleAlert,
  ExternalLink,
} from 'lucide-react';
import { Button, IconButton, Empty, Modal, Field, PageHead, minutes, dateText } from './ui.jsx';
import { BriefPage } from './BriefPage.jsx';
import { PlansPage } from './PlansPage.jsx';
import { CareerPage } from './CareerPage.jsx';
import { PracticePage } from './PracticePage.jsx';
import { SettingsPage } from './SettingsPage.jsx';
const Ctx = createContext();
export const useApp = () => useContext(Ctx);
const NAV = [
  ['today', '今日', Home],
  ['brief', '信息简报', FileText],
  ['career', '求职中心', Briefcase],
  ['plans', '目标与计划', Target],
  ['practice', '面试练习', MessagesSquare],
];
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export default function App() {
  const [data, setData] = useState(null),
    [system, setSystem] = useState({}),
    [page, setPage] = useState('today'),
    [error, setError] = useState(''),
    [pending, setPending] = useState({}),
    [toasts, setToasts] = useState([]),
    [search, setSearch] = useState(false),
    [menu, setMenu] = useState(false),
    [taskEditor, setTaskEditor] = useState(null),
    [suggestions, setSuggestions] = useState(false);
  const autoloaded = useRef(false);
  const toast = useCallback((text) => {
    const key = Date.now() + Math.random();
    setToasts((x) => [...x.slice(-2), { key, text }]);
    setTimeout(() => setToasts((x) => x.filter((t) => t.key !== key)), 6000);
  }, []);
  const api = useCallback(async (name, p = {}) => {
    if (!window.assistant) throw Error('请启动Windows桌面软件，或通过项目提供的本地预览服务打开。');
    const result = await window.assistant.invoke(name, p);
    if (!result.ok) throw Error(result.error);
    return result.data;
  }, []);
  const reload = useCallback(async () => {
    try {
      const [snapshot, info] = await Promise.all([api('snapshot'), api('system.info')]);
      setData(snapshot);
      setSystem(info);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [api]);
  const act = useCallback(
    async (name, p = {}, success) => {
      setPending((x) => ({ ...x, [name]: true }));
      try {
        const value = await api(name, p);
        await reload();
        if (success && value !== null && value !== undefined) toast(success);
        return value;
      } catch (e) {
        toast(e.message);
        return null;
      } finally {
        setPending((x) => ({ ...x, [name]: false }));
      }
    },
    [api, reload, toast],
  );
  useEffect(() => {
    reload();
    return window.assistant?.onChange((m) => {
      if (m.type === 'state') reload();
      if (m.type === 'asr-progress') setSystem((x) => ({ ...x, asrProgress: m }));
    });
  }, [reload]);
  useEffect(() => {
    if (!data) return;
    const theme = data.state.settings.theme;
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('assistant-theme', theme);
    if (!autoloaded.current) {
      autoloaded.current = true;
      if (
        data.state.settings.autoRefresh &&
        !data.state.runs.some((r) => r.kind === 'daily' && r.date === today())
      )
        act('brief.refresh');
      if (data.state.newsMeta?.day !== today()) act('news.refresh');
    }
  }, [data]);
  useEffect(() => {
    const listener = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch(true);
      }
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);
  useEffect(() => {
    const timer = setInterval(reload, 60000);
    return () => clearInterval(timer);
  }, [reload]);
  const go = (name) => {
    setPage(name);
    setMenu(false);
  };
  if (!data)
    return (
      <main className="fatal">
        <Crosshair size={32} />
        <h1>个人助手</h1>
        <p>{error || '正在打开本地工作台…'}</p>
        {error && <Button onClick={reload}>重试</Button>}
      </main>
    );
  const state = data.state,
    settings = state.settings;
  const toggleTheme = () => {
    const theme = settings.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('assistant-theme', theme);
    act('settings.save', { theme });
  };
  const context = {
    data,
    state,
    settings,
    system,
    act,
    pending,
    go,
    toast,
    reload,
    editTask: setTaskEditor,
    showSuggestions: () => setSuggestions(true),
  };
  const label = page === 'settings' ? '设置' : NAV.find((n) => n[0] === page)?.[1];
  return (
    <Ctx.Provider value={context}>
      <div className="app-shell">
        <aside className={`sidebar ${menu ? 'open' : ''}`} aria-label="主导航">
          <div className="brand">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <path d="M14 1v8M14 19v8M1 14h8M19 14h8" stroke="currentColor" strokeWidth="1.4" />
              <path d="M12 12h4v4h-4z" fill="currentColor" />
            </svg>
            <div>
              <strong>个人助手</strong>
              <small>{state.profile.name || '我的工作台'}</small>
            </div>
            <IconButton
              icon={X}
              label="关闭导航"
              className="mobile-only"
              onClick={() => setMenu(false)}
            />
          </div>
          <nav>
            {NAV.map(([key, name, Icon]) => (
              <button
                key={key}
                className={page === key ? 'active' : ''}
                aria-current={page === key ? 'page' : undefined}
                onClick={() => go(key)}
              >
                <Icon size={19} strokeWidth={1.4} />
                <span>{name}</span>
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <button onClick={() => go('settings')} className={page === 'settings' ? 'active' : ''}>
              <Settings size={19} strokeWidth={1.4} />
              设置
            </button>
            <div className="local-caption">
              <span className="status-dot" /> 数据保存在本机
            </div>
          </div>
        </aside>
        {menu && <div className="nav-scrim" onClick={() => setMenu(false)} />}
        <div className="workspace">
          <header className="topbar">
            <div className="breadcrumb">
              <IconButton
                icon={Menu}
                label="打开导航"
                className="mobile-only"
                onClick={() => setMenu(true)}
              />
              <span>工作台</span>
              <i>/</i>
              <strong>{label}</strong>
            </div>
            <div className="top-actions">
              <button className="global-search" onClick={() => setSearch(true)}>
                <Search size={16} />
                <span>搜索任务、笔记或资料…</span>
                <kbd>Ctrl K</kbd>
              </button>
              <IconButton
                icon={settings.theme === 'dark' ? Sun : Moon}
                label={settings.theme === 'dark' ? '切换到白天模式' : '切换到黑夜模式'}
                onClick={toggleTheme}
              />
            </div>
          </header>
          <main className="canvas" id="main">
            {page === 'today' ? (
              <TodayPage />
            ) : page === 'brief' ? (
              <BriefPage />
            ) : page === 'plans' ? (
              <PlansPage />
            ) : page === 'career' ? (
              <CareerPage />
            ) : page === 'practice' ? (
              <PracticePage />
            ) : (
              <SettingsPage />
            )}
          </main>
          <footer className="app-footer">
            <span>
              个人助手 <span className="version">{system.version || '0.1.0'}</span>
            </span>
            <button onClick={() => go('settings')}>
              本月保守估算 ¥{(data.usage.spent + data.usage.reserved).toFixed(3)} / ¥
              {settings.monthlyBudget.toFixed(2)}
            </button>
          </footer>
        </div>
      </div>
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.key}>
            {t.text}
            <IconButton
              icon={X}
              label="关闭提示"
              onClick={() => setToasts((x) => x.filter((a) => a.key !== t.key))}
            />
          </div>
        ))}
      </div>
      {taskEditor && (
        <TaskEditor task={taskEditor.id ? taskEditor : null} onClose={() => setTaskEditor(null)} />
      )}
      {suggestions && <TaskSuggestions onClose={() => setSuggestions(false)} />}
      {search && <SearchModal onClose={() => setSearch(false)} />}
    </Ctx.Provider>
  );
}
function TimeDial({ minutes: used, budget }) {
  const ratio = Math.min(1, Math.max(0, used / budget)),
    r = 78,
    c = 2 * Math.PI * r;
  return (
    <div className="time-dial" aria-label={`计划用时${used}分钟，预算${budget}分钟`}>
      <svg viewBox="0 0 196 196" role="img" aria-label="已安排时间容量">
        <circle className="dial-base" cx="98" cy="98" r={r} />
        <circle
          className="dial-value"
          cx="98"
          cy="98"
          r={r}
          strokeDasharray={`${c * ratio} ${c}`}
          transform="rotate(-90 98 98)"
        />
        {Array.from({ length: 6 }, (_, i) => {
          const a = (i * Math.PI) / 3 - Math.PI / 2;
          return (
            <line
              key={i}
              x1={98 + 66 * Math.cos(a)}
              y1={98 + 66 * Math.sin(a)}
              x2={98 + 72 * Math.cos(a)}
              y2={98 + 72 * Math.sin(a)}
            />
          );
        })}
        <line
          className="dial-marker"
          x1={98 + 75 * Math.cos(ratio * 2 * Math.PI - Math.PI / 2)}
          y1={98 + 75 * Math.sin(ratio * 2 * Math.PI - Math.PI / 2)}
          x2={98 + 84 * Math.cos(ratio * 2 * Math.PI - Math.PI / 2)}
          y2={98 + 84 * Math.sin(ratio * 2 * Math.PI - Math.PI / 2)}
        />
      </svg>
      <div>
        <strong>
          {Number((used / 60).toFixed(1))}
          <small> h</small>
        </strong>
        <span>已安排 / {Number((budget / 60).toFixed(1))} h预算</span>
      </div>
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
  const list = news.filter((n) => n.region === region).slice(0, 16);
  const total = news.filter((n) => n.region === region).length;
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
          {['国内', '国际'].map((r) => (
            <button key={r} className={region === r ? 'active' : ''} onClick={() => setRegion(r)}>
              {r}
            </button>
          ))}
        </div>
        <span>
          {meta.day === today() ? `${total} 条 · 官方来源` : '尚未更新'}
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
function TodayPage() {
  const { state, data, settings, go, act, pending, editTask, showSuggestions } = useApp();
  const [drag, setDrag] = useState(null),
    [drop, setDrop] = useState(null),
    [completion, setCompletion] = useState(null),
    [note, setNote] = useState(''),
    [actual, setActual] = useState('');
  const tasks = state.assignments
    .filter((a) => a.date === today() && a.status !== 'cancelled')
    .map((a) => ({
      ...state.tasks.find((t) => t.id === a.taskId),
      ...{ assignmentId: a.id, status: a.status, note: a.note },
    }))
    .filter((t) => t.id);
  const upcoming = state.events
    .filter((e) => e.at >= today())
    .sort((a, b) => a.at.localeCompare(b.at));
  const plan = state.plans.at(-1);
  const brief = state.briefs.find((b) => b.date === today()) || state.briefs[0];
  const items = (brief?.ids || [])
    .map((id) => state.contents.find((c) => c.id === id))
    .filter((c) => c && !c.hidden)
    .slice(0, 3);
  const run = state.runs[0];
  const candidates = state.tasks.filter(
    (t) =>
      t.state === 'candidate' &&
      !state.assignments.some(
        (a) => a.date === today() && a.taskId === t.id && a.status !== 'cancelled',
      ),
  );
  const quads = [
    ['重要且紧急', true, true],
    ['重要不紧急', true, false],
    ['紧急不重要', false, true],
    ['不紧急不重要', false, false],
  ];
  return (
    <>
      <div className="today-layout">
        <section className="today-main">
          <PageHead
            eyebrow={new Date().toLocaleDateString('zh-CN', {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              weekday: 'long',
            })}
            title={upcoming.length ? '今天，聚焦下一步。' : '今天，让目标向前一步。'}
            description={`已确认 ${tasks.length} 项任务${tasks.length ? `，已完成 ${tasks.filter((t) => t.status === 'done').length} 项` : '。从任务建议或手动添加开始。'}`}
          >
            <Button icon={Plus} onClick={() => editTask({})}>
              添加任务
            </Button>
          </PageHead>
          <div className="section-heading">
            <h2>今日四象限</h2>
            <span>拖动可调整</span>
            <button className="text-link" onClick={showSuggestions}>
              调整今日任务{candidates.length > 0 ? ` · ${candidates.length}条建议` : ''}
              <ArrowRight size={15} />
            </button>
          </div>
          <div className="quadrants">
            {quads.map(([label, important, urgent], i) => {
              const rows = tasks.filter((t) => t.important === important && t.urgent === urgent);
              return (
                <section
                  key={label}
                  className={`quadrant ${drop === i ? 'drop-target' : ''}`}
                  aria-label={label}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDrop(i);
                  }}
                  onDragLeave={() => setDrop(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    const taskId = e.dataTransfer.getData('text/plain') || drag;
                    if (taskId) act('task.update', { id: taskId, important, urgent });
                    setDrag(null);
                    setDrop(null);
                  }}
                >
                  <h3>
                    {label}
                    <span>
                      {rows.length > 0 ? `${rows.reduce((n, t) => n + t.minutes, 0)} 分钟` : ''}
                    </span>
                  </h3>
                  {rows.length ? (
                    rows.map((t) => (
                      <div
                        key={t.id}
                        className={`task-row ${t.status === 'done' ? 'done' : ''} ${drag === t.id ? 'dragging' : ''}`}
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
                      >
                        <GripVertical size={16} className="grip" />
                        <button
                          className="task-check"
                          role="checkbox"
                          aria-checked={t.status === 'done'}
                          aria-label={`${t.status === 'done' ? '取消完成' : '完成'} ${t.title}`}
                          onClick={() =>
                            act('assignment.update', {
                              id: t.assignmentId,
                              status: t.status === 'done' ? 'planned' : 'done',
                            })
                          }
                        >
                          {t.status === 'done' && <Check size={14} />}
                        </button>
                        <button className="task-title" onClick={() => editTask(t)}>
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
                            setActual('');
                          }}
                        />
                      </div>
                    ))
                  ) : (
                    <div className="quadrant-empty">
                      <FileText size={24} strokeWidth={1} />
                      <span>暂无已确认任务</span>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
          {data.capacity.remaining < 0 && (
            <div className="inline-warning">
              <TriangleAlert size={16} />
              已超出预算 {minutes(-data.capacity.remaining)}，可以调整任务或预算。
            </div>
          )}
        </section>
        <aside className="today-rail">
          <div className="budget-instrument">
            <TimeDial minutes={data.capacity.minutes} budget={settings.dailyMinutes} />
            <div>
              <p>
                {data.capacity.remaining >= 0 ? '预留' : '超出'}{' '}
                <strong>{minutes(Math.abs(data.capacity.remaining))}</strong>
              </p>
              <Button onClick={showSuggestions}>调整今日任务</Button>
            </div>
          </div>
          <section className="rail-section">
            <h2>接下来</h2>
            {upcoming.length ? (
              upcoming.slice(0, 2).map((e) => (
                <div className="upcoming" key={e.id}>
                  <CalendarDays size={21} />
                  <div>
                    <strong>
                      {e.company} / {e.title}
                    </strong>
                    <p>
                      {e.type} · {dateText(e.at)}
                    </p>
                    {e.round && <small>{e.round}</small>}
                    <button className="text-link" onClick={() => go('career')}>
                      查看准备 <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <Empty
                title="暂无近期笔面试"
                action={
                  <button className="text-link" onClick={() => go('career')}>
                    记录求职进度 <ArrowRight size={14} />
                  </button>
                }
              />
            )}
          </section>
          <section className="rail-section">
            <h2>本周重点</h2>
            {plan ? (
              <p className="preserve">{plan.week}</p>
            ) : state.goals.filter((g) => g.status === 'active' && g.weekly).length ? (
              state.goals
                .filter((g) => g.status === 'active' && g.weekly)
                .slice(0, 3)
                .map((g) => (
                  <div className="weekly-item" key={g.id}>
                    <Target size={17} />
                    <div>
                      <strong>{g.title}</strong>
                      <p>{g.weekly}</p>
                    </div>
                  </div>
                ))
            ) : (
              <Empty title="还没有本周计划" />
            )}
            <button className="text-link" onClick={() => go('plans')}>
              查看周计划 <ArrowRight size={15} />
            </button>
          </section>
        </aside>
      </div>
      <NewsStrip />
      <section className="brief-strip">
        <div className="section-heading">
          <h2>今日简报</h2>
          <span>
            {brief
              ? `${brief.ids.length} 条 · ${brief.ids.map((id) => state.contents.find((c) => c.id === id)).filter((c) => c?.isVideo).length} 个视频`
              : '尚未生成'}
          </span>
          <button className="text-link" onClick={() => go('brief')}>
            阅读精选 <ArrowRight size={16} />
          </button>
        </div>
        {run && (
          <div className={`run-caption ${run.status === 'running' ? 'running' : ''}`}>
            <span className="status-dot" />
            {run.status === 'running'
              ? `${run.stage} · ${run.completedSources}/${run.totalSources}个来源`
              : run.message}
            {run.status === 'running' && (
              <button onClick={() => act('run.cancel', { id: run.id })}>取消</button>
            )}
          </div>
        )}
        {items.length ? (
          <div className="brief-preview">
            {items.map((item) => (
              <button key={item.id} onClick={() => go('brief')}>
                <FileText size={21} />
                <div>
                  <strong>{item.title}</strong>
                  <p>{item.summary || item.preview || '展开查看来源与内容依据'}</p>
                  <small>
                    {item.source} · {item.category}
                  </small>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <Empty
            title="正在为你建立信息窗口"
            action={
              <Button
                icon={RefreshCw}
                busy={pending['brief.refresh'] || run?.status === 'running'}
                onClick={() => act('brief.refresh', { force: true })}
              >
                更新简报
              </Button>
            }
          >
            {!state.runs.length
              ? '首次打开会读取你启用的来源。'
              : '已读取内容与异常详情可在信息简报中查看。'}
          </Empty>
        )}
      </section>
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
    </>
  );
}
function TaskEditor({ task, onClose }) {
  const { act, pending, state } = useApp();
  const [form, setForm] = useState(
    task
      ? { ...task }
      : {
          title: '',
          minutes: 30,
          important: true,
          urgent: false,
          due: '',
          goalId: '',
          reason: '',
          today: false,
        },
  );
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <Modal title={task ? '编辑任务' : '添加任务'} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act(task ? 'task.update' : 'task.add', form, '任务已保存');
          if (r) onClose();
        }}
      >
        <Field label="任务名称">
          <input
            required
            maxLength={160}
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
          />
        </Field>
        <div className="form-grid">
          <Field label="预计分钟">
            <input
              type="number"
              min="1"
              max="1440"
              required
              value={form.minutes}
              onChange={(e) => set('minutes', +e.target.value)}
            />
          </Field>
          <Field label="期限（可选）">
            <input type="date" value={form.due} onChange={(e) => set('due', e.target.value)} />
          </Field>
        </div>
        <div className="check-fields">
          <label>
            <input
              type="checkbox"
              checked={form.important}
              onChange={(e) => set('important', e.target.checked)}
            />
            重要
          </label>
          <label>
            <input
              type="checkbox"
              checked={form.urgent}
              onChange={(e) => set('urgent', e.target.checked)}
            />
            紧急
          </label>
        </div>
        <Field label="关联目标">
          <select value={form.goalId || ''} onChange={(e) => set('goalId', e.target.value)}>
            <option value="">不关联</option>
            {state.goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="原因或备注">
          <textarea
            rows={3}
            value={form.reason || ''}
            onChange={(e) => set('reason', e.target.value)}
          />
        </Field>
        {!task && (
          <label className="check-line">
            <input
              type="checkbox"
              checked={form.today}
              onChange={(e) => set('today', e.target.checked)}
            />
            确认这项任务直接加入今天
          </label>
        )}
        <div className="form-actions">
          <Button type="button" onClick={onClose}>
            取消
          </Button>
          <Button primary busy={pending[task ? 'task.update' : 'task.add']}>
            {task ? '保存修改' : form.today ? '确认加入今天' : '保存为建议'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function TaskSuggestions({ onClose }) {
  const { state, act, pending, data, editTask } = useApp();
  const [selected, setSelected] = useState([]);
  const rows = state.tasks.filter(
    (t) =>
      t.state === 'candidate' &&
      !state.assignments.some(
        (a) => a.taskId === t.id && a.date === today() && a.status !== 'cancelled',
      ),
  );
  const total = rows.filter((t) => selected.includes(t.id)).reduce((n, t) => n + t.minutes, 0);
  return (
    <Modal wide title="选择今天要推进的任务" onClose={onClose}>
      <p className="muted">建议不会自动进入今天。未完成任务已经回到这里，等你重新选择。</p>
      {rows.length ? (
        rows.map((t) => (
          <label className="select-row" key={t.id}>
            <input
              type="checkbox"
              checked={selected.includes(t.id)}
              onChange={(e) =>
                setSelected(
                  e.target.checked ? [...selected, t.id] : selected.filter((x) => x !== t.id),
                )
              }
            />
            <span>
              <strong>{t.title}</strong>
              <small>
                {t.important ? '重要' : '不重要'} · {t.urgent ? '紧急' : '不紧急'}
                {t.carryFrom ? ` · ${t.carryFrom}未完成` : ''}
              </small>
              <small>{t.reason}</small>
            </span>
            <span className="num">{t.minutes} 分钟</span>
          </label>
        ))
      ) : (
        <Empty
          title="还没有待确认建议"
          action={
            <Button
              icon={Plus}
              onClick={() => {
                onClose();
                editTask({});
              }}
            >
              添加任务
            </Button>
          }
        >
          在目标计划、项目分析或面试复盘中生成建议，也可以自己添加。
        </Empty>
      )}
      <div className="selection-total">
        <span>
          已选 {selected.length} 项 · {minutes(total)}
        </span>
        <span>
          {data.capacity.remaining - total >= 0
            ? `确认后预留 ${minutes(data.capacity.remaining - total)}`
            : `确认后超出预算 ${minutes(total - data.capacity.remaining)}`}
        </span>
      </div>
      <div className="form-actions">
        <Button onClick={onClose}>稍后选择</Button>
        <Button
          primary
          disabled={!selected.length}
          busy={pending['task.confirm']}
          onClick={async () => {
            const r = await act('task.confirm', { ids: selected }, '已加入今日四象限');
            if (r) onClose();
          }}
        >
          确认加入今天
        </Button>
      </div>
    </Modal>
  );
}
function SearchModal({ onClose }) {
  const { state, go, editTask } = useApp();
  const [query, setQuery] = useState('');
  const q = query.toLowerCase().trim();
  const results = q
    ? [
        ...state.tasks.map((x) => ({ title: x.title, kind: '任务', item: x, page: 'today' })),
        ...state.goals.map((x) => ({ title: x.title, kind: '目标', page: 'plans' })),
        ...state.jobs.map((x) => ({
          title: x.company + ' · ' + x.title,
          kind: '岗位',
          page: 'career',
        })),
        ...state.contents.map((x) => ({ title: x.title, kind: '内容', page: 'brief' })),
      ]
        .filter((x) => x.title.toLowerCase().includes(q))
        .slice(0, 15)
    : [];
  return (
    <Modal title="搜索工作台" onClose={onClose}>
      <input
        aria-label="搜索关键词"
        className="search-input"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="输入任务、公司、目标或资讯关键词"
      />
      {results.map((r, i) => (
        <button
          className="search-result"
          key={i}
          onClick={() => {
            onClose();
            go(r.page);
            if (r.item) editTask(r.item);
          }}
        >
          <span>{r.title}</span>
          <small>{r.kind}</small>
          <ArrowRight size={15} />
        </button>
      ))}
      {q && !results.length && <Empty title="没有找到匹配记录" />}
    </Modal>
  );
}
