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
  X,
  Menu,
  BookOpen,
  Wallet,
  Inbox,
  Users,
} from 'lucide-react';
import { Button, IconButton, Empty, Modal, Field, minutes } from './ui.jsx';
import { BriefPage } from './BriefPage.jsx';
import { PlansPage } from './PlansPage.jsx';
import { CareerPage } from './CareerPage.jsx';
import { PracticePage } from './PracticePage.jsx';
import { SettingsPage } from './SettingsPage.jsx';
import { TodayPage } from './TodayPage.jsx';
import { LearnPage } from './LearnPage.jsx';
import { InboxPage } from './InboxPage.jsx';
import { TeamPage } from './TeamPage.jsx';
import { LedgerPage } from './LedgerPage.jsx';
import './team.css';
import { MorningNewsPage } from './MorningNewsPage.jsx';
const Ctx = createContext();
export const useApp = () => useContext(Ctx);
const NAV = [
  ['inbox', '收件箱', Inbox],
  ['team', '团队', Users],
  ['today', '今日', Home],
  ['brief', '信息简报', FileText],
  ['morning', '昨日晨报', FileText],
  ['learn', '学习', BookOpen],
  ['career', '求职中心', Briefcase],
  ['plans', '目标与计划', Target],
  ['practice', '面试练习', MessagesSquare],
  ['ledger', '账本', Wallet],
];
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export default function App() {
  const [data, setData] = useState(null),
    [system, setSystem] = useState({}),
    [page, setPage] = useState('inbox'),
    [settingsTab, setSettingsTab] = useState('个人资料'),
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
      if (m.type === 'navigate' && NAV.some(([key]) => key === m.page)) setPage(m.page);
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
      if (system.background) return;
      if (
        data.state.settings.autoRefresh &&
        !data.state.runs.some((r) => r.kind === 'daily' && r.date === today())
      )
        act('brief.refresh');
      if (data.state.newsMeta?.day !== today()) act('news.refresh');
    }
  }, [data, act, system.background]);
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
  const go = (name, tab = '个人资料') => {
    setPage(name);
    if (name === 'settings') setSettingsTab(tab);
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
      <div className="app-shell" data-page={page}>
        <aside className={`sidebar ${menu ? 'open' : ''}`} aria-label="主导航">
          <div className="brand">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <path d="M14 1v26M1 14h26M5 23 23 5" stroke="currentColor" strokeWidth="1.4" />
              <circle cx="14" cy="14" r="7" stroke="currentColor" strokeWidth="1.2" />
              <circle cx="14" cy="14" r="1.7" fill="currentColor" />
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
            {page === 'inbox' ? (
              <InboxPage />
            ) : page === 'team' ? (
              <TeamPage />
            ) : page === 'today' ? (
              <TodayPage />
            ) : page === 'brief' ? (
              <BriefPage />
            ) : page === 'morning' ? (
              <MorningNewsPage />
            ) : page === 'learn' ? (
              <LearnPage />
            ) : page === 'plans' ? (
              <PlansPage />
            ) : page === 'career' ? (
              <CareerPage />
            ) : page === 'ledger' ? (
              <LedgerPage />
            ) : page === 'practice' ? (
              <PracticePage />
            ) : (
              <SettingsPage initialTab={settingsTab} />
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
