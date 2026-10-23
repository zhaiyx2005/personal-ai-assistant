import { useState } from 'react';
import { useApp } from './App.jsx';
import { Button, Field, PageHead, Modal, Empty } from './ui.jsx';
import { SpecView } from './renderers.jsx';
const labels = { draft: '草案', probation: '试岗', active: '在编', paused: '暂停' };
const token = (b) => ({ id: b.id, baseVersion: b.spec.version, revision: b.revision });
const defaultSpec = () => ({
  version: 1,
  duties: [{ id: 'd1', text: '从有来源依据的新闻提炼重要变化' }],
  schedule: { type: 'daily', at: '08:00', days: [1, 2, 3, 4, 5], graceMinutes: 240 },
  inputs: {
    sources: [{ type: 'search', value: 'AI 软件工程 游戏行业新闻' }],
    sinceHours: 24,
    maxCandidates: 32,
  },
  judgment: { criteria: ['有原始依据且值得关注'], exclude: [], count: 6, tone: '具体、克制' },
  output: { schema: 'news.items.v1', channel: 'inbox' },
  budget: { monthly: 3, perRun: 0.4 },
  probation: { enabled: true, days: 3, minAcceptRate: 0.6 },
  permissionsRequest: 'propose',
});
function Editor({ bot, onClose }) {
  const { act, pending } = useApp();
  const [name, setName] = useState(bot?.name || '情报员'),
    [mission, setMission] = useState(bot?.mission || ''),
    [spec, setSpec] = useState(() => structuredClone(bot?.spec || defaultSpec()));
  const set = (section, key, value) =>
    setSpec((s) => ({ ...s, [section]: { ...s[section], [key]: value } }));
  const number = (title, section, key, min, max) => (
    <Field label={title}>
      <input
        type="number"
        min={min}
        max={max}
        step={section === 'budget' ? '0.01' : 1}
        value={spec[section][key]}
        onChange={(e) => set(section, key, +e.target.value)}
      />
    </Field>
  );
  return (
    <Modal title={bot ? '修改说明书' : '新员工说明书'} onClose={onClose} wide>
      <form
        className="office-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const result = await act('bot.save', {
            ...(bot ? token(bot) : {}),
            name,
            kind: 'news',
            mission,
            spec,
          });
          if (result) onClose();
        }}
      >
        <div className="office-fields">
          <Field label="员工名字">
            <input maxLength={24} value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <Field label="工作目的">
            <input value={mission} onChange={(e) => setMission(e.target.value)} />
          </Field>
        </div>
        <Field label="职责（每行一条）">
          <textarea
            value={spec.duties.map((x) => x.text).join('\n')}
            onChange={(e) =>
              setSpec({
                ...spec,
                duties: e.target.value.split('\n').map((text, i) => ({ id: 'd' + i, text })),
              })
            }
          />
        </Field>
        <div className="office-fields">
          <Field label="执行方式">
            <select
              value={spec.schedule.type}
              onChange={(e) => set('schedule', 'type', e.target.value)}
            >
              <option value="daily">每天</option>
              <option value="weekly">每周</option>
              <option value="manual">仅手动</option>
            </select>
          </Field>
          <Field label="北京时间">
            <input
              type="time"
              value={spec.schedule.at}
              onChange={(e) => set('schedule', 'at', e.target.value)}
            />
          </Field>
          {number('补跑窗口（分钟）', 'schedule', 'graceMinutes', 0, 1440)}
        </div>
        {spec.schedule.type === 'weekly' && (
          <Field label="星期（1～7，用逗号分隔）">
            <input
              value={spec.schedule.days.join(',')}
              onChange={(e) => set('schedule', 'days', e.target.value.split(',').map(Number))}
            />
          </Field>
        )}
        <Field label="来源（每行 search:关键词 或 rss:已启用的来源ID）">
          <textarea
            value={spec.inputs.sources.map((x) => `${x.type}:${x.value}`).join('\n')}
            onChange={(e) =>
              set(
                'inputs',
                'sources',
                e.target.value.split('\n').map((line) => {
                  const at = line.indexOf(':');
                  return { type: line.slice(0, at), value: line.slice(at + 1) };
                }),
              )
            }
          />
        </Field>
        <div className="office-fields">
          {number('回溯小时', 'inputs', 'sinceHours', 1, 168)}
          {number('候选上限', 'inputs', 'maxCandidates', 1, 60)}
          {number('交付条数', 'judgment', 'count', 1, 20)}
        </div>
        <Field label="判断标准（每行一条）">
          <textarea
            value={spec.judgment.criteria.join('\n')}
            onChange={(e) => set('judgment', 'criteria', e.target.value.split('\n'))}
          />
        </Field>
        <Field label="排除内容（每行一条）">
          <textarea
            value={spec.judgment.exclude.join('\n')}
            onChange={(e) => set('judgment', 'exclude', e.target.value.split('\n').filter(Boolean))}
          />
        </Field>
        <div className="office-fields">
          {number('建议月额度（元）', 'budget', 'monthly', 0, 50)}
          {number('单轮上限（元）', 'budget', 'perRun', 0, 1)}
          <Field label="申请权限">
            <select
              value={spec.permissionsRequest}
              onChange={(e) => setSpec({ ...spec, permissionsRequest: e.target.value })}
            >
              <option value="read">只读</option>
              <option value="propose">提议</option>
            </select>
          </Field>
        </div>
        <div className="office-fields">
          <Field label="试岗">
            <select
              value={String(spec.probation.enabled)}
              onChange={(e) => set('probation', 'enabled', e.target.value === 'true')}
            >
              <option value="true">启用</option>
              <option value="false">不启用</option>
            </select>
          </Field>
          {number('试岗天数', 'probation', 'days', 1, 30)}
          <Field label="建议转正采纳率">
            <input
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={spec.probation.minAcceptRate}
              onChange={(e) => set('probation', 'minAcceptRate', +e.target.value)}
            />
          </Field>
        </div>
        <Button primary type="submit" busy={pending['bot.save']}>
          保存草案
        </Button>
        <p className="muted small">修改后需重新签权。保存说明书不会自动发薪或运行。</p>
      </form>
    </Modal>
  );
}
function Approval({ bot, onClose }) {
  const { state, act, pending } = useApp();
  const [permissions, setPermissions] = useState(bot.spec.permissionsRequest),
    [salary, setSalary] = useState(bot.spec.budget.monthly),
    [signed, setSigned] = useState(false),
    [takeover, setTakeover] = useState(false);
  return (
    <Modal title={`签权与发薪 · ${bot.name}`} onClose={onClose} wide>
      <SpecView draft={bot} />
      <form
        className="office-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const result = await act('bot.approve', { ...token(bot), permissions, salary, takeover });
          if (result) onClose();
        }}
      >
        <div className="office-fields">
          <Field label="本人授予权限">
            <select value={permissions} onChange={(e) => setPermissions(e.target.value)}>
              <option value="read">只读，不调用付费模型</option>
              <option value="propose">提议，产出等待本人采纳</option>
            </select>
          </Field>
          <Field label={`月额度（专员池剩余 ¥${state.org.wallets.pool.toFixed(2)}）`}>
            <input
              type="number"
              min="0"
              max="50"
              step="0.01"
              value={salary}
              onChange={(e) => setSalary(+e.target.value)}
            />
          </Field>
        </div>
        <p className="muted small">
          写入权限本期未开放。额度从专员池划拨，仍受月总限约束；0额度员工不会发起收费请求。
        </p>
        {bot.legacySource === 'morning-news' && (
          <label className="select-row">
            <input
              type="checkbox"
              checked={takeover}
              onChange={(e) => setTakeover(e.target.checked)}
            />
            由该员工接管原08:00晨报，停止原流水线
          </label>
        )}
        <label className="select-row">
          <input type="checkbox" checked={signed} onChange={(e) => setSigned(e.target.checked)} />
          我已查看说明书，确认授予以上权限和额度
        </label>
        <Button primary disabled={!signed} busy={pending['bot.approve']} type="submit">
          确认签权并划拨
        </Button>
      </form>
    </Modal>
  );
}
export function TeamPage() {
  const { state, data, act, pending, go } = useApp();
  const [editor, setEditor] = useState(null),
    [approval, setApproval] = useState(null),
    [text, setText] = useState(''),
    [questions, setQuestions] = useState([]);
  return (
    <div className="office-page">
      <PageHead title="团队" description="说明书决定做什么，签权决定能做什么，钱包决定最多花多少。">
        <Button onClick={() => setEditor({})}>手写说明书</Button>
        <Button onClick={() => go('inbox')}>查看交付</Button>
      </PageHead>
      <section className="trainer-brief office-section">
        <h2>描述你想委托的工作</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const result = await act('trainer.draft', { text });
            if (result) {
              setQuestions(result.questions || []);
              if (result.deliveryId) go('inbox');
            }
          }}
        >
          <Field label="需求">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="例如：每天08:00整理国内外AI与游戏新闻，最多6条，优先原始来源"
              required
            />
          </Field>
          <Button type="submit" primary busy={pending['trainer.draft']}>
            请培训员起草
          </Button>
        </form>
        {questions.length > 0 && (
          <ul>
            {questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        )}
      </section>
      <section className="office-section">
        <header>
          <h2>花名册</h2>
          <span>{state.bots.length} 位员工</span>
        </header>
        <div className="team-list">
          {state.bots.map((bot) => {
            const advice = data.team?.find((x) => x.id === bot.id)?.advice,
              quota = state.org.wallets['bot:' + bot.id] || 0;
            const spent = data.usage.rows
              .filter((x) => x.wallet === 'bot:' + bot.id)
              .reduce((sum, x) => sum + (x.status === 'reserved' ? x.reserved : x.cost), 0);
            const decided = (bot.stats?.accepted || 0) + (bot.stats?.rejected || 0);
            return (
              <article key={bot.id} className="team-row">
                <header>
                  <div>
                    <h3>
                      {bot.name}{' '}
                      <span className="muted small">
                        {labels[bot.status]} · v{bot.spec.version}
                      </span>
                    </h3>
                    <p>{bot.mission}</p>
                  </div>
                  <div className="num">
                    ¥{spent.toFixed(6)} / ¥{quota.toFixed(2)}
                    <small>本月保守费用 / 额度</small>
                  </div>
                </header>
                <p className="muted small">
                  最近结果：{bot.run?.stage || '还没有运行'} · 采纳率{' '}
                  {decided
                    ? `${Math.round(((bot.stats.accepted || 0) / decided) * 100)}%（${decided}份）`
                    : '样本不足'}
                  {bot.permissions
                    ? ` · 已授予${bot.permissions === 'read' ? '只读' : '提议'}`
                    : ' · 未签权'}
                </p>
                {bot.status === 'probation' && (
                  <p className="muted small">{advice?.message || '等待试岗评价'}</p>
                )}
                <div className="office-actions">
                  {['draft', 'paused'].includes(bot.status) && (
                    <Button onClick={() => setEditor(bot)}>修改说明书</Button>
                  )}
                  {(bot.status === 'draft' || bot.restoreNeedsApproval) && (
                    <Button onClick={() => setApproval(bot)}>查看并签权</Button>
                  )}
                  {['active', 'probation'].includes(bot.status) && (
                    <>
                      <Button
                        disabled={quota <= 0 || bot.permissions !== 'propose'}
                        busy={pending['bot.run']}
                        onClick={() => act('bot.run', { id: bot.id })}
                      >
                        {quota <= 0 ? '额度为0' : '试跑一次'}
                      </Button>
                      <Button onClick={() => act('bot.pause', token(bot))}>暂停</Button>
                    </>
                  )}
                  {bot.status === 'paused' && !bot.restoreNeedsApproval && (
                    <Button onClick={() => act('bot.resume', token(bot))}>复职</Button>
                  )}
                  {bot.status === 'probation' && advice?.ready && (
                    <Button onClick={() => act('bot.promote', token(bot))}>确认转正</Button>
                  )}
                  {bot.run?.status === 'running' && (
                    <Button onClick={() => act('run.cancel', { id: 'bot:' + bot.id })}>
                      取消本轮
                    </Button>
                  )}
                </div>
                {['active', 'probation'].includes(bot.status) && (
                  <details>
                    <summary>申请加班额度</summary>
                    <form
                      className="office-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const values = new FormData(e.currentTarget);
                        await act('overtime.request', {
                          botId: bot.id,
                          amount: Number(values.get('amount')),
                          reason: String(values.get('reason')),
                        });
                      }}
                    >
                      <Field label="临时额度（元）">
                        <input
                          name="amount"
                          type="number"
                          min="0.01"
                          step="0.01"
                          max={state.org.wallets.reserve * 0.3}
                          required
                        />
                      </Field>
                      <Field label="用途">
                        <input name="reason" required />
                      </Field>
                      <Button type="submit">提出申请，等待批准</Button>
                    </form>
                  </details>
                )}
                <details>
                  <summary>说明书与执行步骤</summary>
                  <SpecView draft={bot} />
                  {bot.run?.steps?.map((s, i) => (
                    <p key={i}>
                      {s.stage} · {s.ok ? '完成' : '失败'} · {s.ms}ms
                    </p>
                  ))}
                </details>
              </article>
            );
          })}
        </div>
        {!state.bots.length && (
          <Empty title="先为一项明确工作招人">
            描述需要搜集的信息，或手写一份情报员说明书。草案采纳后再签权。
          </Empty>
        )}
      </section>
      {editor && <Editor bot={editor.id ? editor : null} onClose={() => setEditor(null)} />}
      {approval && <Approval bot={approval} onClose={() => setApproval(null)} />}
    </div>
  );
}
