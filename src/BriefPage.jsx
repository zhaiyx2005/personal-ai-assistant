import { useEffect, useState } from 'react';
import {
  RefreshCw,
  Plus,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Video,
  FileText,
  ArrowLeft,
  Search,
  CheckCircle2,
  AlertCircle,
  StopCircle,
} from 'lucide-react';
import { useApp } from './App.jsx';
import { Button, Empty, PageHead, Field, Modal, Tabs, dateText } from './ui.jsx';
export function BriefPage() {
  const { state, act, pending, toast } = useApp();
  const [duration, setDuration] = useState('');
  const [filter, setFilter] = useState('全部'),
    [selected, setSelected] = useState(null),
    [importing, setImporting] = useState(false),
    [query, setQuery] = useState('');
  const run = state.runs[0],
    brief = state.briefs[0];
  const ids = brief?.ids || [];
  const items = state.contents
    .filter(
      (c) =>
        !c.hidden &&
        (filter === '收藏'
          ? c.saved
          : filter === '全部' || filter === '探索'
            ? filter !== '探索' || c.explore
            : c.category === filter),
    )
    .filter((c) => (c.title + ' ' + (c.summary || '')).toLowerCase().includes(query.toLowerCase()))
    .sort(
      (a, b) =>
        Number(ids.includes(b.id)) - Number(ids.includes(a.id)) ||
        b.fetchedAt.localeCompare(a.fetchedAt),
    );
  const current = state.contents.find((c) => c.id === selected);
  useEffect(() => {
    if (!selected && items.length) setSelected(items[0].id);
  }, [items.length]);
  return (
    <>
      <PageHead
        eyebrow="把信息变成你能用的知识"
        title="信息简报"
        description="先看精选，感兴趣再展开摘要、依据与原文。"
      >
        <Button icon={Plus} onClick={() => setImporting(true)}>
          导入链接或字幕
        </Button>
        <Button
          icon={RefreshCw}
          busy={run?.status === 'running' || pending['brief.refresh']}
          onClick={() => act('brief.refresh', { force: true })}
        >
          重新搜集
        </Button>
      </PageHead>
      {run && (
        <section className="run-status">
          <div>
            <span className={`status-dot ${run.status === 'running' ? 'pulse' : ''}`} />
            <strong>
              {
                {
                  running: '更新中',
                  partial: '部分完成',
                  complete: '更新完成',
                  failed: '更新失败',
                  cancelled: '已取消',
                  timeout: '已到10分钟截止',
                  interrupted: '更新中断',
                }[run.status]
              }
            </strong>
            <span>
              {run.status === 'running'
                ? `${run.stage} · ${run.completedSources}/${run.totalSources}个来源`
                : run.message}
            </span>
          </div>
          <div>
            <small>
              {run.durationSeconds !== undefined
                ? `用时${run.durationSeconds}秒`
                : dateText(run.startedAt)}
            </small>
            {run.status === 'running' && (
              <Button icon={StopCircle} onClick={() => act('run.cancel', { id: run.id })}>
                取消本轮
              </Button>
            )}
          </div>
          {run.errors?.length > 0 && (
            <details>
              <summary>查看 {run.errors.length} 项来源与处理详情</summary>
              {run.errors.map((e, i) => (
                <p key={i}>
                  <strong>{e.source}</strong> · {e.message}
                </p>
              ))}
            </details>
          )}
        </section>
      )}
      <div className="filter-bar">
        <Tabs
          items={['全部', '专业', '国内外', '求职', '游戏', '学习', '探索', '收藏']}
          value={filter}
          onChange={setFilter}
        />
        <div className="small-search">
          <Search size={15} />
          <input
            aria-label="筛选简报"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="筛选标题"
          />
        </div>
      </div>
      {items.length ? (
        <div className={`reader-layout ${current ? 'has-detail' : ''}`}>
          <div className="content-list">
            <div className="list-meta">
              {items.length} 条内容
              {brief &&
                ` · 深读 ${brief.deep || 0} · 扫一眼 ${Math.max(0, ids.length - (brief.deep || 0))}${brief.skipped ? ` · 略过 ${brief.skipped}` : ''}`}
            </div>
            {items.map((item, i) => (
              <button
                className={`content-row ${selected === item.id ? 'selected' : ''}`}
                key={item.id}
                onClick={() => setSelected(item.id)}
              >
                <span className="content-index num">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <div className="content-meta">
                    {item.isVideo ? <Video size={13} /> : <FileText size={13} />}
                    <span>{item.source}</span>
                    <i>·</i>
                    <span>{item.category}</span>
                    {item.verdict === 'deep' && (
                      <span className="verdict-label deep">值得深读</span>
                    )}
                    {item.verdict === 'skim' && <span className="verdict-label">扫一眼</span>}
                    {item.gap && <span className="gap-label">{item.gap}</span>}
                    {item.explore && <span className="explore-label">探索</span>}
                  </div>
                  <h3>{item.title}</h3>
                  <p>
                    {item.delta || item.summary || item.preview || '正文待读取，当前保留原链接。'}
                  </p>
                  <small>
                    {dateText(item.publishedAt || item.fetchedAt)} ·{' '}
                    {item.status === 'analyzed'
                      ? '已分析'
                      : item.status === 'failed'
                        ? '分析未完成'
                        : item.status === 'link'
                          ? '推荐链接'
                          : '已读取材料'}
                  </small>
                </div>
                {item.saved && <BookmarkCheck size={15} />}
              </button>
            ))}
          </div>
          {current && (
            <article className="content-detail">
              <button className="text-link detail-back" onClick={() => setSelected(null)}>
                <ArrowLeft size={15} />
                返回列表
              </button>
              <div className="content-meta">
                {current.source} · {current.category}
                {current.isVideo &&
                  ` · 视频${current.duration ? ` ${Math.floor(current.duration / 60)}:${String(current.duration % 60).padStart(2, '0')}` : ''}`}
              </div>
              <h2>{current.title}</h2>
              {(current.verdict === 'deep' || current.gap) && (
                <div className="detail-labels">
                  {current.verdict === 'deep' && (
                    <span className="verdict-label deep">值得深读</span>
                  )}
                  {current.gap && <span className="gap-label">补缺口 · {current.gap}</span>}
                </div>
              )}
              {current.delta && (
                <div className="delta-line">
                  <strong>与已知的不同</strong>
                  <span>{current.delta}</span>
                </div>
              )}
              <div className="detail-tools">
                <Button
                  icon={current.saved ? BookmarkCheck : Bookmark}
                  onClick={() => act('content.feedback', { id: current.id, saved: !current.saved })}
                >
                  {current.saved ? '已收藏' : '收藏'}
                </Button>
                {current.url && (
                  <Button
                    icon={ExternalLink}
                    onClick={() => act('external.open', { url: current.url })}
                  >
                    打开原文
                  </Button>
                )}
                <button
                  className="text-link"
                  onClick={() => {
                    act('content.feedback', { id: current.id, hidden: true });
                    setSelected(null);
                  }}
                >
                  不感兴趣
                </button>
              </div>
              <div className="evidence-line">
                <CheckCircle2 size={15} />
                <span>
                  依据：{current.basis || '仅元数据'}
                  <br />
                  获取于 {dateText(current.fetchedAt)}
                </span>
              </div>
              {current.analysisError && (
                <p className="inline-warning">
                  <AlertCircle size={16} />
                  {current.analysisError}
                </p>
              )}
              {current.summary ? (
                <>
                  <h3>核心摘要</h3>
                  <p className="reading-copy">{current.summary}</p>
                  {current.points?.length > 0 && (
                    <>
                      <h3>知识点</h3>
                      <ol className="knowledge-points">
                        {current.points.map((x, i) => (
                          <li key={i}>
                            {x.time && <span className="num">{x.time}</span>}
                            <p>{x.text}</p>
                          </li>
                        ))}
                      </ol>
                    </>
                  )}
                  <h3>为什么推荐给你</h3>
                  <p className="reading-copy">
                    {current.reason || current.why || '与当前关注方向相关。'}
                  </p>
                  {current.uncertainties?.length > 0 && (
                    <>
                      <h3>尚不能确定</h3>
                      <ul>
                        {current.uncertainties.map((x, i) => (
                          <li key={i}>{x}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              ) : (
                <Empty
                  title={
                    current.isVideo
                      ? current.status === 'link' && current.analysisReason
                        ? '按策略推荐原链接'
                        : '视频实际内容待分析'
                      : '尚未生成AI摘要'
                  }
                >
                  当前材料与处理依据保留在下方，生成后可查看知识点。
                </Empty>
              )}
              <div>
                {current.isVideo && !current.duration && current.body && (
                  <div className="form-grid">
                    <Field label="补充视频时长（秒）">
                      <input
                        type="number"
                        min="1"
                        value={duration}
                        onChange={(e) => setDuration(e.target.value)}
                      />
                    </Field>
                    <Button
                      disabled={!duration}
                      onClick={() => act('content.duration', { id: current.id, duration })}
                    >
                      保存时长
                    </Button>
                  </div>
                )}
              </div>
              <Button
                primary
                busy={pending['content.analyze']}
                onClick={async () => {
                  const r = await act('content.analyze', { id: current.id });
                  if (r)
                    toast(
                      r.state.contents.find((c) => c.id === current.id)?.status === 'analyzed'
                        ? '内容分析已完成'
                        : '按时长策略保留推荐链接',
                    );
                }}
              >
                {current.summary ? '重新分析' : '提炼摘要与知识点'}
              </Button>
              {current.body && (
                <details className="source-material">
                  <summary>查看实际参与分析的原始材料</summary>
                  <pre>{current.body}</pre>
                </details>
              )}
              {current.analysisReason && (
                <p className="muted">处理策略：{current.analysisReason}</p>
              )}
            </article>
          )}
        </div>
      ) : (
        <Empty
          title={brief && !ids.length ? '今天没有值得深读的条目' : '当前没有可查看的内容'}
          action={
            <Button icon={Plus} onClick={() => setImporting(true)}>
              导入一条内容
            </Button>
          }
        >
          {brief && !ids.length
            ? `已看过 ${brief.skipped || 0} 条候选，都不够格。这比塞满十二条更有用 —— 可以去推进缺口，或者过几天再重新搜集。`
            : '启用来源后可以重新搜集，也可以提供原文、字幕或链接。'}
        </Empty>
      )}
      {importing && (
        <ContentImport
          onClose={() => setImporting(false)}
          onCreated={(item) => {
            setSelected(item.id);
            setFilter('全部');
          }}
        />
      )}
    </>
  );
}
function ContentImport({ onClose, onCreated }) {
  const { act, pending } = useApp();
  const [form, setForm] = useState({
    title: '',
    url: '',
    body: '',
    source: '手动导入',
    category: '学习',
    isVideo: false,
    duration: '',
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <Modal title="导入原文、链接或视频字幕" wide onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act('content.import', form, '内容已保存');
          if (r) {
            onCreated(r.item);
            onClose();
          }
        }}
      >
        <div className="form-grid">
          <Field label="标题（链接可尝试自动读取）">
            <input value={form.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <Field label="分类">
            <select value={form.category} onChange={(e) => set('category', e.target.value)}>
              {['专业', '国内外', '求职', '游戏', '学习', '探索'].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="原链接">
          <input
            type="url"
            value={form.url}
            onChange={(e) => set('url', e.target.value)}
            placeholder="https://…"
          />
        </Field>
        <Field
          label={form.isVideo ? '实际字幕或转写文字' : '原文正文（可选）'}
          hint="仅有链接时会尝试读取来源；平台读取失败会显示具体原因。"
        >
          <textarea rows={8} value={form.body} onChange={(e) => set('body', e.target.value)} />
        </Field>
        <div className="form-grid">
          <label className="check-line">
            <input
              type="checkbox"
              checked={form.isVideo}
              onChange={(e) => set('isVideo', e.target.checked)}
            />
            这是视频内容
          </label>
          {form.isVideo && (
            <Field label="视频时长（秒，可选）">
              <input
                type="number"
                min="1"
                value={form.duration}
                onChange={(e) => set('duration', e.target.value)}
              />
            </Field>
          )}
        </div>
        <div className="form-actions">
          <Button
            type="button"
            onClick={async () => {
              const r = await act('file.document', { kind: 'subtitle' });
              if (r) {
                set('body', r.text);
                if (!form.title) set('title', r.name);
                set('isVideo', true);
              }
            }}
          >
            从本地字幕导入
          </Button>
          <Button primary busy={pending['content.import']}>
            保存内容
          </Button>
        </div>
      </form>
    </Modal>
  );
}
