import { useApp } from './App.jsx';
import { Button } from './ui.jsx';
export function SpecView({ draft }) {
  const spec = draft.spec;
  return (
    <div className="spec-view">
      <h3>{draft.name} · 情报员</h3>
      <p>{draft.mission}</p>
      <dl className="fact-list">
        <div>
          <dt>职责</dt>
          <dd>{spec.duties.map((x) => x.text).join('；')}</dd>
        </div>
        <div>
          <dt>交付</dt>
          <dd>
            {spec.schedule.type} · {spec.schedule.at} · {spec.judgment.count}条
          </dd>
        </div>
        <div>
          <dt>来源</dt>
          <dd>{spec.inputs.sources.map((x) => `${x.type}: ${x.value}`).join('；')}</dd>
        </div>
        <div>
          <dt>判断</dt>
          <dd>{spec.judgment.criteria?.join('；')}</dd>
        </div>
        <div>
          <dt>申请权限</dt>
          <dd>{spec.permissionsRequest === 'read' ? '只读' : '提议'}（待本人签发）</dd>
        </div>
        <div>
          <dt>建议额度</dt>
          <dd>
            月度 ¥{spec.budget.monthly} / 单轮 ¥{spec.budget.perRun}
          </dd>
        </div>
      </dl>
    </div>
  );
}
function News({ delivery }) {
  const { act } = useApp();
  return (
    <div>
      {delivery.payload.items.map((item) => (
        <article className="delivery-story" key={item.id}>
          <h3>{item.title}</h3>
          <p>{item.summary}</p>
          <small className="muted">
            {item.source} · {item.publishedAt}
          </small>
          <details>
            <summary>原始材料依据</summary>
            <p>{item.evidence}</p>
          </details>
          <Button onClick={() => act('external.open', { url: item.url })}>阅读原文</Button>
        </article>
      ))}
    </div>
  );
}
function Draft({ delivery }) {
  return <SpecView draft={delivery.payload.draft} />;
}
function Budget({ delivery }) {
  return (
    <div>
      <p>{delivery.payload.rationale}</p>
      <dl className="fact-list">
        {Object.entries(delivery.payload.wallets).map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd className="num">¥{value.toFixed(2)}</dd>
          </div>
        ))}
      </dl>
      <p>
        未分配 ¥{delivery.payload.unallocated.toFixed(2)} · 月总限 ¥
        {delivery.payload.budgetTotal.toFixed(2)}
      </p>
    </div>
  );
}
function Overtime({ delivery }) {
  const p = delivery.payload;
  return (
    <div>
      <p>申请临时额度 ¥{p.amount.toFixed(2)}</p>
      <p>{p.reason}</p>
      <p className="muted">{p.rationale}</p>
    </div>
  );
}
function Daily({ delivery }) {
  const p = delivery.payload;
  return (
    <div>
      <p>{p.headline}</p>
      <p>
        展示 {p.show.length} 份 · 归档 {p.archive.length} 份 · 当日保守费用 ¥
        {p.spend.estimated.toFixed(6)}
      </p>
      {p.conflicts.map((c, i) => (
        <section key={i}>
          <h3>{c.text}</h3>
          <details>
            <summary>核对依据</summary>
            <pre className="office-json">{JSON.stringify(c.evidence, null, 2)}</pre>
          </details>
        </section>
      ))}
      <ul>
        {p.nextActions.map((text, i) => (
          <li key={i}>{text}</li>
        ))}
      </ul>
      <p className="muted">整理只调整可见分组；是否采纳每份交付仍由你决定。</p>
    </div>
  );
}

export const RENDERERS = {
  'news.items.v1': News,
  'staff.draft.v1': Draft,
  'salary.plan.v1': Budget,
  'overtime.v1': Overtime,
  'sec.daily.v1': Daily,
};
export function DeliveryView({ delivery }) {
  const Renderer = RENDERERS[delivery.schema];
  return Renderer ? <Renderer delivery={delivery} /> : <p>此格式暂不支持展示，请保留产出。</p>;
}
