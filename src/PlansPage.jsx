import { useState } from 'react';
import { Plus, ArrowRight, MessageSquare, MoreHorizontal } from 'lucide-react';
import { useApp, today } from './App.jsx';
import { Button, IconButton, Field, PageHead, Modal, Empty } from './ui.jsx';
export function PlansPage() {
  const { state, act, pending, showSuggestions } = useApp();
  const [editing, setEditing] = useState(null),
    [chat, setChat] = useState(false),
    [draft, setDraft] = useState(null);
  const active = state.goals.filter((g) => g.status === 'active'),
    plan = state.plans.at(-1);
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    return d;
  });
  return (
    <>
      <PageHead
        eyebrow="方向 / 重点 / 行动"
        title="目标与计划"
        description="月定方向，周定重点，今天按进展调整。"
      >
        <Button icon={MessageSquare} onClick={() => setChat(true)}>
          对话梳理目标
        </Button>
        <Button icon={Plus} onClick={() => setEditing({})}>
          添加目标
        </Button>
        <Button
          primary
          busy={pending['plan.generate']}
          onClick={async () => {
            const r = await act('plan.generate');
            if (r) setDraft(r);
          }}
        >
          生成计划建议
        </Button>
      </PageHead>
      <div className="week-line">
        <span>{new Date().getMonth() + 1}月</span>
        {dates.map((d, i) => {
          const current = d.toDateString() === new Date().toDateString();
          const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          const event = state.events.find((e) => e.at.startsWith(date));
          return (
            <div key={i} className={current ? 'current' : ''}>
              <i />
              {event && <small className="date-event">{event.type}</small>}
              <strong className="num">{d.getDate()}</strong>
              <small>{['周一', '周二', '周三', '周四', '周五', '周六', '周日'][i]}</small>
            </div>
          );
        })}
      </div>
      <div className="plan-columns">
        <section>
          <div className="plan-heading">
            <span className="plan-number">01</span>
            <div>
              <h2>月度目标</h2>
              <small>{new Date().getMonth() + 1}月 · 阶段结果</small>
            </div>
            <i />
          </div>
          {active.length ? (
            active.map((g) => (
              <article className="goal-entry" key={g.id}>
                <div className="section-heading">
                  <h3>{g.title}</h3>
                  <IconButton
                    icon={MoreHorizontal}
                    label={`编辑目标 ${g.title}`}
                    onClick={() => setEditing(g)}
                  />
                </div>
                <p>{g.outcome || '还没有填写预期结果'}</p>
                <small>{g.deadline ? `目标日期 ${g.deadline}` : '期限待设置'}</small>
                {g.monthly && <p className="preserve">{g.monthly}</p>}
              </article>
            ))
          ) : (
            <Empty
              title="先确定一个阶段目标"
              action={
                <Button icon={Plus} onClick={() => setEditing({})}>
                  添加目标
                </Button>
              }
            >
              求职、学习、健身，或你还想推进的其他事情。
            </Empty>
          )}
          <Button icon={Plus} onClick={() => setEditing({})}>
            继续添加其他目标
          </Button>
        </section>
        <section>
          <div className="plan-heading">
            <span className="plan-number">02</span>
            <div>
              <h2>本周重点</h2>
              <small>
                {dates[0].getMonth() + 1}.{dates[0].getDate()} — {dates[6].getMonth() + 1}.
                {dates[6].getDate()}
              </small>
            </div>
            <i />
          </div>
          {plan ? (
            <div className="plan-copy">
              <h3>已确认的周计划</h3>
              <p className="preserve">{plan.week}</p>
              {plan.month && (
                <details>
                  <summary>本月阶段安排</summary>
                  <p className="preserve">{plan.month}</p>
                </details>
              )}
              <small>确认于 {new Date(plan.createdAt).toLocaleDateString('zh-CN')}</small>
            </div>
          ) : active.some((g) => g.weekly) ? (
            active
              .filter((g) => g.weekly)
              .map((g) => (
                <article key={g.id} className="goal-entry">
                  <h3>{g.title}</h3>
                  <p className="preserve">{g.weekly}</p>
                </article>
              ))
          ) : (
            <Empty title="等待安排本周重点">完善目标后，点击上方生成计划建议。</Empty>
          )}
          <section className="week-events">
            <h3>本周笔面试</h3>
            {state.events
              .filter(
                (e) =>
                  e.at >= dates[0].toISOString().slice(0, 10) &&
                  e.at <= dates[6].toISOString().slice(0, 10) + 'T23:59',
              )
              .map((e) => (
                <p key={e.id}>
                  <span className="status-dot" />
                  {e.company} · {e.type}
                  <small>{e.at.replace('T', ' ')}</small>
                </p>
              ))}
            {!state.events.length && <p className="muted">暂无已记录安排</p>}
          </section>
        </section>
        <section>
          <div className="plan-heading">
            <span className="plan-number">03</span>
            <div>
              <h2>今日建议</h2>
              <small>{today()} · 确认后加入</small>
            </div>
          </div>
          <p className="muted">按进展和临时笔面试重新评估。</p>
          <div className="daily-suggestions">
            {state.tasks
              .filter((t) => t.state === 'candidate')
              .slice(0, 8)
              .map((t) => (
                <div className="simple-task" key={t.id}>
                  <span>{t.title}</span>
                  <span className="num">{t.minutes} 分钟</span>
                </div>
              ))}
            {!state.tasks.some((t) => t.state === 'candidate') && <Empty title="还没有候选任务" />}
          </div>
          <Button primary onClick={showSuggestions}>
            选择今天的任务 <ArrowRight size={16} />
          </Button>
          <p className="muted small">未完成任务会在次日回到建议区。四象限位置可以手动调整。</p>
        </section>
      </div>
      {state.goals.some((g) => g.status !== 'active') && (
        <details className="archive">
          <summary>已暂停或完成的目标</summary>
          {state.goals
            .filter((g) => g.status !== 'active')
            .map((g) => (
              <button className="search-result" key={g.id} onClick={() => setEditing(g)}>
                <span>{g.title}</span>
                <small>{g.status === 'done' ? '已完成' : '已暂停'}</small>
              </button>
            ))}
        </details>
      )}
      {editing && <GoalEditor initial={editing} onClose={() => setEditing(null)} />}
      {chat && (
        <GoalChat
          onClose={() => setChat(false)}
          onDraft={(g) => {
            setChat(false);
            setEditing(g);
          }}
        />
      )}
      {draft && (
        <Modal wide title="确认月、周与每日建议" onClose={() => setDraft(null)}>
          <h3>月度阶段</h3>
          <p className="preserve">{draft.month}</p>
          <h3>本周重点</h3>
          <p className="preserve">{draft.week}</p>
          <p>{draft.rationale}</p>
          <h3>任务建议</h3>
          {draft.tasks?.map((t, i) => (
            <div className="simple-task" key={i}>
              <span>{t.title}</span>
              <span>{t.minutes} 分钟</span>
            </div>
          ))}
          <p className="muted">确认计划会保存月周安排，并把任务放入建议区；今日任务仍由你选择。</p>
          <div className="form-actions">
            <Button onClick={() => setDraft(null)}>暂不采用</Button>
            <Button
              primary
              onClick={async () => {
                const r = await act('plan.confirm', draft, '计划已保存，任务等待你选择');
                if (r) setDraft(null);
              }}
            >
              确认计划与建议
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
function GoalEditor({ initial, onClose }) {
  const { act, pending } = useApp();
  const [form, setForm] = useState({
    title: '',
    current: '',
    outcome: '',
    deadline: '',
    important: true,
    status: 'active',
    monthly: '',
    weekly: '',
    ...initial,
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <Modal title={initial.id ? '编辑目标' : '新增目标'} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act('goal.save', form, '目标已保存');
          if (r) onClose();
        }}
      >
        <Field label="目标名称">
          <input required value={form.title} onChange={(e) => set('title', e.target.value)} />
        </Field>
        <Field label="目前处于什么阶段">
          <textarea
            rows={2}
            value={form.current}
            onChange={(e) => set('current', e.target.value)}
          />
        </Field>
        <Field label="预期结果">
          <textarea
            rows={2}
            value={form.outcome}
            onChange={(e) => set('outcome', e.target.value)}
          />
        </Field>
        <div className="form-grid">
          <Field label="目标日期">
            <input
              type="date"
              value={form.deadline}
              onChange={(e) => set('deadline', e.target.value)}
            />
          </Field>
          <Field label="状态">
            <select value={form.status} onChange={(e) => set('status', e.target.value)}>
              <option value="active">推进中</option>
              <option value="paused">已暂停</option>
              <option value="done">已完成</option>
            </select>
          </Field>
        </div>
        <Field label="本月里程碑">
          <textarea
            rows={2}
            value={form.monthly}
            onChange={(e) => set('monthly', e.target.value)}
          />
        </Field>
        <Field label="本周重点">
          <textarea rows={2} value={form.weekly} onChange={(e) => set('weekly', e.target.value)} />
        </Field>
        <label className="check-line">
          <input
            type="checkbox"
            checked={form.important}
            onChange={(e) => set('important', e.target.checked)}
          />
          重要目标
        </label>
        <div className="form-actions">
          <Button type="button" onClick={onClose}>
            取消
          </Button>
          <Button primary busy={pending['goal.save']}>
            确认保存
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function GoalChat({ onClose, onDraft }) {
  const { act, pending } = useApp();
  const [text, setText] = useState(''),
    [result, setResult] = useState(null),
    [history, setHistory] = useState('');
  return (
    <Modal title="一起梳理你的目标" onClose={onClose}>
      <p className="muted">
        可以描述想做的事、当前水平、时间与限制。助手会整理成可编辑的目标，确认后才保存。
      </p>
      {result && (
        <div className="conversation-answer">
          <p>{result.explanation}</p>
          {result.questions?.map((q, i) => (
            <p key={i}>{q}</p>
          ))}
          {result.goal?.title && (
            <Button onClick={() => onDraft(result.goal)}>查看并确认目标</Button>
          )}
        </div>
      )}
      <Field label={result ? '补充回答' : '告诉我你想推进什么'}>
        <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <div className="form-actions">
        <Button
          busy={pending['goal.chat']}
          disabled={!text.trim()}
          primary
          onClick={async () => {
            const next = history + '\n用户：' + text;
            const r = await act('goal.chat', { text: next });
            if (r) {
              setResult(r);
              setHistory(next + '\n助手：' + JSON.stringify(r));
              setText('');
            }
          }}
        >
          {result ? '继续整理' : '梳理目标'}
        </Button>
      </div>
    </Modal>
  );
}
