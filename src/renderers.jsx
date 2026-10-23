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
function Structured({ delivery }) {
  return <pre className="office-json">{JSON.stringify(delivery.payload, null, 2)}</pre>;
}
export const RENDERERS = {
  'news.items.v1': News,
  'staff.draft.v1': Draft,
  'salary.plan.v1': Structured,
  'overtime.v1': Structured,
  'sec.daily.v1': Structured,
};
export function DeliveryView({ delivery }) {
  const Renderer = RENDERERS[delivery.schema];
  return Renderer ? <Renderer delivery={delivery} /> : <p>此格式暂不支持展示，请保留产出。</p>;
}
