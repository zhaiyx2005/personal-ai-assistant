import { useEffect, useRef, useState } from 'react';
import { X, LoaderCircle, ArrowRight, FileText } from 'lucide-react';
export function Button({ children, busy, primary = false, icon: Icon, ...props }) {
  return (
    <button
      {...props}
      className={`button ${primary ? 'primary' : ''} ${props.className || ''}`}
      disabled={busy || props.disabled}
    >
      {busy ? <LoaderCircle size={16} className="spin" /> : Icon ? <Icon size={16} /> : null}
      {children}
    </button>
  );
}
export function IconButton({ icon: Icon, label, ...props }) {
  return (
    <button
      {...props}
      type="button"
      className={`icon-button ${props.className || ''}`}
      title={label}
      aria-label={label}
    >
      <Icon size={18} />
    </button>
  );
}
export function Empty({ title, children, action }) {
  return (
    <div className="empty">
      <FileText size={24} strokeWidth={1} />
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
export function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function PageHead({ eyebrow, title, description, children }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="head-actions">{children}</div>}
    </header>
  );
}
export function Modal({ title, children, onClose, wide = false }) {
  const ref = useRef(),
    previous = useRef(document.activeElement);
  useEffect(() => {
    ref.current?.querySelector('input,textarea,select,button')?.focus();
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        const nodes = [
          ...ref.current.querySelectorAll(
            'button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]',
          ),
        ];
        if (!nodes.length) return;
        const first = nodes[0],
          last = nodes.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
      previous.current?.focus();
    };
  }, []);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section
        className={`modal ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
      >
        <header>
          <h2>{title}</h2>
          <IconButton icon={X} label="关闭" onClick={onClose} />
        </header>
        <div className="modal-body">{children}</div>
      </section>
    </div>
  );
}
export function Tabs({ items, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((x) => (
        <button
          key={x.value || x}
          role="tab"
          aria-selected={value === (x.value || x)}
          onClick={() => onChange(x.value || x)}
        >
          {x.label || x}
        </button>
      ))}
    </div>
  );
}
export function FactList({ items }) {
  return (
    <dl className="fact-list">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v || '未知'}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Suggestions({ tasks = [], onAdd, busy }) {
  const [selected, setSelected] = useState([]);
  if (!tasks.length) return null;
  return (
    <section className="suggestion-block">
      <h3>后续任务建议</h3>
      {tasks.map((t, i) => (
        <label className="select-row" key={i}>
          <input
            type="checkbox"
            checked={selected.includes(i)}
            onChange={(e) =>
              setSelected(e.target.checked ? [...selected, i] : selected.filter((x) => x !== i))
            }
          />
          <span>
            <strong>{t.title}</strong>
            <small>{t.reason}</small>
          </span>
          <span className="num">{t.minutes || 30} 分钟</span>
        </label>
      ))}
      <Button
        busy={busy}
        disabled={!selected.length}
        onClick={() => onAdd(selected.map((i) => tasks[i]))}
      >
        保存为待确认建议 <ArrowRight size={14} />
      </Button>
      <small className="muted">保存后仍需在今日建议中选择，才会加入当天。</small>
    </section>
  );
}
export function Analysis({ result, onTasks, busy }) {
  if (!result) return null;
  return (
    <div className="analysis">
      <h3>分析结果</h3>
      <p className="lead">{result.summary || result.explanation}</p>
      {result.strengths?.length > 0 && (
        <section>
          <h3>已有优势</h3>
          {result.strengths.map((x, i) => (
            <blockquote key={i}>
              {typeof x === 'string' ? x : x.text}
              <small>{x.evidence}</small>
            </blockquote>
          ))}
        </section>
      )}
      {result.matches?.map((x, i) => (
        <div className="analysis-row" key={i}>
          <strong>{x.requirement}</strong>
          <span className="status">{x.status}</span>
          <p>{x.evidence}</p>
        </div>
      ))}
      {result.gaps?.length > 0 && (
        <section>
          <h3>待补充能力</h3>
          <ul>
            {result.gaps.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      {result.changes?.map((x, i) => (
        <div className="diff" key={i}>
          <div>
            <small>修改前</small>
            <p>{x.before}</p>
          </div>
          <div>
            <small>建议表达</small>
            <p>{x.after}</p>
          </div>
          <p className="diff-reason">
            {x.reason}
            <br />
            {x.evidence}
          </p>
        </div>
      ))}
      {result.suggestions?.map((x, i) => (
        <div className="analysis-row" key={i}>
          <code>
            {x.path}:{x.line}
          </code>
          <h4>{x.problem}</h4>
          <p>{x.suggestion}</p>
          <blockquote>{x.evidence}</blockquote>
        </div>
      ))}
      {result.weaknesses?.map((x, i) => (
        <div className="analysis-row" key={i}>
          <strong>{x.topic}</strong>
          <blockquote>{x.evidence}</blockquote>
          <p>{x.suggestion}</p>
        </div>
      ))}
      {result.questions?.length > 0 && (
        <section>
          <h3>需要补充的信息</h3>
          <ul>
            {result.questions.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      {onTasks && <Suggestions tasks={result.tasks} onAdd={onTasks} busy={busy} />}
    </div>
  );
}
export function minutes(n) {
  return n >= 60 ? `${Math.floor(n / 60)}小时${n % 60 ? `${n % 60}分钟` : ''}` : `${n}分钟`;
}
export function dateText(d) {
  if (!d) return '未知';
  const x = new Date(d);
  return Number.isFinite(+x)
    ? x.toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : d;
}
