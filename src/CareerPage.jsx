import { useState } from 'react';
import {
  Plus,
  Search,
  Mail,
  ExternalLink,
  ArrowRight,
  Upload,
  FolderOpen,
  FileText,
  CalendarDays,
  GitBranch,
} from 'lucide-react';
import { useApp } from './App.jsx';
import {
  Button,
  Empty,
  Field,
  PageHead,
  Modal,
  Tabs,
  FactList,
  Analysis,
  dateText,
} from './ui.jsx';
const STATUSES = ['待投递', '已投递', '笔试', '面试', '录用', '未通过', '主动结束'];
export function CareerPage() {
  const { state, act, pending } = useApp();
  const [tab, setTab] = useState('进度'),
    [editing, setEditing] = useState(null),
    [notice, setNotice] = useState(false),
    [selected, setSelected] = useState(null),
    [filter, setFilter] = useState('全部'),
    [query, setQuery] = useState(''),
    [results, setResults] = useState(null),
    [jobQuery, setJobQuery] = useState('AI应用 Agent 开发 2027届 校招');
  const jobs = state.jobs
      .filter((j) => filter === '全部' || j.status === filter)
      .filter((j) => (j.company + j.title + j.note).toLowerCase().includes(query.toLowerCase())),
    current = state.jobs.find((j) => j.id === selected) || jobs[0];
  return (
    <>
      <PageHead
        eyebrow="AI应用 / Agent优先，其他机会同样保留"
        title="求职中心"
        description="发现岗位、准备投递、跟进笔面试，把下一步记录清楚。"
      >
        <Button icon={Mail} onClick={() => setNotice(true)}>
          导入通知 / 记录面试
        </Button>
        <Button icon={Plus} primary onClick={() => setEditing({})}>
          添加岗位
        </Button>
      </PageHead>
      <Tabs items={['进度', '发现岗位', '简历优化', '项目分析']} value={tab} onChange={setTab} />
      {tab === '进度' && (
        <>
          <div className="career-counts">
            <button onClick={() => setFilter('全部')} className={filter === '全部' ? 'chosen' : ''}>
              <span>全部岗位</span>
              <strong className="num">{state.jobs.length}</strong>
            </button>
            {STATUSES.map((s) => (
              <button key={s} onClick={() => setFilter(s)} className={filter === s ? 'chosen' : ''}>
                <span>{s}</span>
                <strong className="num">{state.jobs.filter((j) => j.status === s).length}</strong>
              </button>
            ))}
          </div>
          <div className="filter-bar">
            <span className="muted">
              {filter} · {jobs.length}条
            </span>
            <div className="small-search">
              <Search size={15} />
              <input
                aria-label="搜索岗位"
                placeholder="公司、岗位或备注"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          {jobs.length ? (
            <div className="career-layout">
              <div className="job-table-wrap">
                <table className="job-table">
                  <thead>
                    <tr>
                      <th>公司 / 岗位</th>
                      <th>状态</th>
                      <th>截止 / 投递</th>
                      <th>简历</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.map((j) => (
                      <tr
                        key={j.id}
                        className={current?.id === j.id ? 'selected' : ''}
                        onClick={() => setSelected(j.id)}
                      >
                        <td>
                          <button onClick={() => setSelected(j.id)}>
                            <strong>{j.company}</strong>
                            <span>{j.title}</span>
                            <small>
                              {j.location} · {j.cohort}
                            </small>
                          </button>
                        </td>
                        <td>
                          <span className="status">{j.status}</span>
                        </td>
                        <td>
                          <span>{j.deadline || '截止未知'}</span>
                          <small>{j.appliedAt ? `投递 ${j.appliedAt}` : '尚未记录投递'}</small>
                        </td>
                        <td>{state.resumes.find((r) => r.id === j.resumeId)?.version || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {current && (
                <aside className="job-detail">
                  <div className="section-heading">
                    <h2>{current.company}</h2>
                    <button className="text-link" onClick={() => setEditing(current)}>
                      编辑记录
                    </button>
                  </div>
                  <p className="lead">{current.title}</p>
                  <FactList
                    items={[
                      ['当前状态', current.status],
                      ['城市', current.location],
                      ['届别', current.cohort],
                      ['截止日期', current.deadline],
                      ['投递日期', current.appliedAt],
                      ['简历版本', state.resumes.find((r) => r.id === current.resumeId)?.version],
                    ]}
                  />
                  <div className="form-grid">
                    <Field label="更新进度">
                      <select
                        aria-label="更新岗位状态"
                        value={current.status}
                        onChange={(e) =>
                          act('job.save', { ...current, status: e.target.value }, '进度已记录')
                        }
                      >
                        {STATUSES.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </Field>
                    {current.url && (
                      <Button
                        icon={ExternalLink}
                        onClick={() => act('external.open', { url: current.url })}
                      >
                        原招聘链接
                      </Button>
                    )}
                  </div>
                  {current.requirements && (
                    <details open>
                      <summary>岗位要求</summary>
                      <p className="preserve">{current.requirements}</p>
                    </details>
                  )}
                  {current.note && <p className="preserve">{current.note}</p>}
                  <Button
                    busy={pending['job.match']}
                    onClick={() => act('job.match', { id: current.id })}
                  >
                    分析匹配点与准备任务
                  </Button>
                  {current.analysis && (
                    <Analysis
                      result={current.analysis}
                      onTasks={(tasks) =>
                        act(
                          'suggestions.add',
                          { tasks, origin: `岗位：${current.company}` },
                          '已保存到待确认建议',
                        )
                      }
                    />
                  )}
                  <h3>笔面试安排</h3>
                  {state.events
                    .filter((e) => e.jobId === current.id)
                    .map((e) => (
                      <p className="event-line" key={e.id}>
                        <CalendarDays size={16} />
                        <span>
                          {e.type} {e.round}
                          <small>{dateText(e.at)}</small>
                        </span>
                      </p>
                    ))}
                  <h3>进度历史</h3>
                  <ol className="history">
                    {current.history
                      ?.slice()
                      .reverse()
                      .map((h, i) => (
                        <li key={i}>
                          <span>{h.status}</span>
                          <small>{dateText(h.at)}</small>
                        </li>
                      ))}
                  </ol>
                </aside>
              )}
            </div>
          ) : (
            <Empty
              title="还没有这类岗位记录"
              action={
                <Button icon={Plus} onClick={() => setEditing({})}>
                  添加岗位
                </Button>
              }
            >
              可以从招聘网站发现机会，也可以导入已有投递记录。
            </Empty>
          )}
        </>
      )}
      {tab === '发现岗位' && (
        <section className="discover-jobs">
          <div className="search-large">
            <Search size={19} />
            <input
              aria-label="招聘搜索关键词"
              value={jobQuery}
              onChange={(e) => setJobQuery(e.target.value)}
              onKeyDown={(e) =>
                e.key === 'Enter' &&
                act('job.search', { query: jobQuery }).then((r) => r && setResults(r.results))
              }
            />
            <Button
              primary
              busy={pending['job.search']}
              onClick={async () => {
                const r = await act('job.search', { query: jobQuery });
                if (r) setResults(r.results);
              }}
            >
              搜索真实招聘信息
            </Button>
          </div>
          <p className="muted">
            默认城市不限。以原招聘页的届别、截止时间和当前状态为准；发现结果需你确认后保存。
          </p>
          {results === null ? (
            <Empty title="扩大你的机会来源">
              输入方向、届别或公司，返回的每条结果都保留原链接。
            </Empty>
          ) : results.length ? (
            results.map((r, i) => (
              <article className="discovered-job" key={i}>
                <small>
                  {r.site_name || '招聘来源'} · {r.date ? dateText(r.date) : '发布日期未知'}
                </small>
                <h2>{r.title}</h2>
                <p>{r.summary || r.snippet}</p>
                <div className="row-actions">
                  <Button icon={ExternalLink} onClick={() => act('external.open', { url: r.url })}>
                    查看原招聘信息
                  </Button>
                  <Button
                    busy={pending['job.extract']}
                    onClick={async () => {
                      const result = await act('job.extract', {
                        title: r.title,
                        url: r.url,
                        body: r.content || r.summary || r.snippet,
                      });
                      if (result)
                        setEditing({
                          ...result,
                          url: r.url,
                          requirements: result.requirements || r.content || r.summary,
                        });
                    }}
                  >
                    整理并确认岗位 <ArrowRight size={15} />
                  </Button>
                </div>
              </article>
            ))
          ) : (
            <Empty title="没有搜到符合条件的结果">试着减少关键词或扩大岗位方向。</Empty>
          )}
        </section>
      )}
      {tab === '简历优化' && <ResumeWorkspace />}
      {tab === '项目分析' && <ProjectWorkspace />}
      {editing && <JobEditor initial={editing} onClose={() => setEditing(null)} />}
      {notice && <NoticeModal onClose={() => setNotice(false)} />}
    </>
  );
}
function JobEditor({ initial, onClose }) {
  const { state, act, pending } = useApp();
  const [f, setF] = useState({
    company: '',
    title: '',
    url: '',
    location: '不限',
    cohort: '2027届',
    deadline: '',
    appliedAt: '',
    status: '待投递',
    resumeId: '',
    requirements: '',
    note: '',
    ...initial,
  });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Modal title={initial.id ? '编辑岗位与投递记录' : '确认新增岗位'} wide onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act('job.save', f, '岗位已保存');
          if (r) onClose();
        }}
      >
        <div className="form-grid">
          <Field label="公司">
            <input required value={f.company} onChange={(e) => set('company', e.target.value)} />
          </Field>
          <Field label="岗位">
            <input required value={f.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <Field label="城市">
            <input value={f.location} onChange={(e) => set('location', e.target.value)} />
          </Field>
          <Field label="届别">
            <input value={f.cohort} onChange={(e) => set('cohort', e.target.value)} />
          </Field>
          <Field label="投递状态">
            <select value={f.status} onChange={(e) => set('status', e.target.value)}>
              {STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field label="投递简历版本">
            <select value={f.resumeId} onChange={(e) => set('resumeId', e.target.value)}>
              <option value="">尚未关联</option>
              {state.resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.version} · {r.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="截止日期">
            <input
              type="date"
              value={f.deadline}
              onChange={(e) => set('deadline', e.target.value)}
            />
          </Field>
          <Field label="投递日期">
            <input
              type="date"
              value={f.appliedAt}
              onChange={(e) => set('appliedAt', e.target.value)}
            />
          </Field>
        </div>
        <Field label="原始招聘链接">
          <input type="url" value={f.url} onChange={(e) => set('url', e.target.value)} />
        </Field>
        <Field label="岗位要求">
          <textarea
            rows={6}
            value={f.requirements}
            onChange={(e) => set('requirements', e.target.value)}
          />
        </Field>
        <Field label="备注">
          <textarea rows={3} value={f.note} onChange={(e) => set('note', e.target.value)} />
        </Field>
        <div className="form-actions">
          <Button type="button" onClick={onClose}>
            取消
          </Button>
          <Button primary busy={pending['job.save']}>
            确认保存
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function NoticeModal({ onClose }) {
  const { state, act, pending } = useApp();
  const [text, setText] = useState(''),
    [image, setImage] = useState(null),
    [draft, setDraft] = useState(null);
  const set = (k, v) => setDraft((f) => ({ ...f, [k]: v }));
  return (
    <Modal title="识别通知并确认进度" wide onClose={onClose}>
      {!draft ? (
        <>
          <p className="muted">粘贴邮件或通知文字，或选择截图。识别结果确认前不会更改求职记录。</p>
          <Field label="通知内容">
            <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          {image && (
            <div className="image-preview">
              <img src={image.image} alt="待识别的招聘通知截图" />
              <span>{image.name}</span>
            </div>
          )}
          <div className="form-actions">
            <Button
              icon={Upload}
              onClick={async () => {
                const r = await act('file.screenshot');
                if (r) setImage(r);
              }}
            >
              选择截图
            </Button>
            <Button
              onClick={() =>
                setDraft({
                  jobId: '',
                  company: '',
                  title: '',
                  status: '面试',
                  eventType: '面试',
                  at: '',
                  evidence: '',
                })
              }
            >
              手动记录
            </Button>
            <Button
              primary
              disabled={!text.trim() && !image}
              busy={pending['notice.parse']}
              onClick={async () => {
                const r = await act('notice.parse', { text, image: image?.image });
                if (r) setDraft(r);
              }}
            >
              识别后预览
            </Button>
          </div>
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            let jobId = draft.jobId;
            if (!jobId) {
              const r = await act('job.save', {
                company: draft.company,
                title: draft.title,
                status: '待投递',
              });
              if (!r) return;
              jobId = r.state.jobs.at(-1).id;
            }
            const r = await act('notice.confirm', { ...draft, jobId }, '通知与进度已保存');
            if (r) onClose();
          }}
        >
          <p className="inline-note">请核对公司、岗位和完整时间。识别不确定的字段需要你补充。</p>
          {draft.uncertainties?.map((x, i) => (
            <p className="muted" key={i}>
              {x}
            </p>
          ))}
          <Field label="关联岗位">
            <select value={draft.jobId || ''} onChange={(e) => set('jobId', e.target.value)}>
              <option value="">新建岗位记录</option>
              {state.jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.company} · {j.title}
                </option>
              ))}
            </select>
          </Field>
          {!draft.jobId && (
            <div className="form-grid">
              <Field label="公司">
                <input
                  required
                  value={draft.company || ''}
                  onChange={(e) => set('company', e.target.value)}
                />
              </Field>
              <Field label="岗位">
                <input
                  required
                  value={draft.title || ''}
                  onChange={(e) => set('title', e.target.value)}
                />
              </Field>
            </div>
          )}
          <div className="form-grid">
            <Field label="更新为">
              <select
                value={draft.status || '面试'}
                onChange={(e) => set('status', e.target.value)}
              >
                {STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="笔面试类型">
              <select
                value={draft.eventType || '面试'}
                onChange={(e) => set('eventType', e.target.value)}
              >
                <option>面试</option>
                <option>笔试</option>
                <option>其他安排</option>
              </select>
            </Field>
            <Field label="时间（无安排可留空）">
              <input
                type="datetime-local"
                value={draft.at || ''}
                onChange={(e) => set('at', e.target.value)}
              />
            </Field>
            <Field label="轮次">
              <input
                value={draft.round || ''}
                onChange={(e) => set('round', e.target.value)}
                placeholder="如一面、二面"
              />
            </Field>
          </div>
          <Field label="通知依据或备注">
            <textarea
              rows={3}
              value={draft.evidence || ''}
              onChange={(e) => set('evidence', e.target.value)}
            />
          </Field>
          <div className="form-actions">
            <Button type="button" onClick={() => setDraft(null)}>
              返回修改原文
            </Button>
            <Button primary busy={pending['notice.confirm']}>
              确认保存进度
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
function JobSelect({ value, onChange }) {
  const { state } = useApp();
  return (
    <Field label="目标岗位">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">使用个人求职方向</option>
        {state.jobs.map((j) => (
          <option key={j.id} value={j.id}>
            {j.company} · {j.title}
          </option>
        ))}
      </select>
    </Field>
  );
}
function ResumeWorkspace() {
  const { state, act, pending } = useApp();
  const [selected, setSelected] = useState(''),
    [jobId, setJobId] = useState(''),
    [version, setVersion] = useState('');
  const resume = state.resumes.find((r) => r.id === selected) || state.resumes.at(-1);
  return (
    <div className="materials-layout">
      <section className="materials-list">
        <h2>简历版本</h2>
        <Field label="新版本名称（可选）">
          <input
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            placeholder={`v${state.resumes.length + 1}`}
          />
        </Field>
        <Button
          icon={Upload}
          busy={pending['file.document']}
          onClick={async () => {
            const r = await act('file.document', { version });
            if (r) setSelected(r.id);
          }}
        >
          导入PDF / Word / 文本
        </Button>
        {state.resumes
          .slice()
          .reverse()
          .map((r) => (
            <button
              className={`material-row ${r.id === resume?.id ? 'selected' : ''}`}
              key={r.id}
              onClick={() => setSelected(r.id)}
            >
              <FileText size={18} />
              <span>
                <strong>{r.version}</strong>
                <small>{r.name}</small>
              </span>
            </button>
          ))}
        <p className="muted small">原文件保持原样，修改建议按版本保存。</p>
      </section>
      <section className="materials-detail">
        {resume ? (
          <>
            <h2>
              {resume.version} · {resume.name}
            </h2>
            <JobSelect value={jobId} onChange={setJobId} />
            <Button
              primary
              busy={pending['resume.analyze']}
              onClick={() => act('resume.analyze', { id: resume.id, jobId })}
            >
              结合岗位分析简历
            </Button>
            {resume.analysis ? (
              <Analysis
                result={resume.analysis}
                onTasks={(tasks) =>
                  act('suggestions.add', { tasks, origin: '简历改进' }, '已保存为任务建议')
                }
              />
            ) : (
              <p className="muted">分析后展示修改前后对照、修改理由与需要补充的真实经历。</p>
            )}
            <details className="source-material">
              <summary>查看提取的简历文字</summary>
              <pre>{resume.text}</pre>
            </details>
          </>
        ) : (
          <Empty title="导入你的第一版简历">支持PDF、DOCX与文本，提取后可核对原文。</Empty>
        )}
      </section>
    </div>
  );
}
function ProjectWorkspace() {
  const { state, act, pending } = useApp();
  const [selected, setSelected] = useState(''),
    [jobId, setJobId] = useState('');
  const project = state.projects.find((p) => p.id === selected) || state.projects.at(-1);
  return (
    <div className="materials-layout">
      <section className="materials-list">
        <h2>项目快照</h2>
        <Button
          icon={FolderOpen}
          busy={pending['file.project']}
          onClick={async () => {
            const r = await act('file.project');
            if (r) setSelected(r.id);
          }}
        >
          选择本地项目目录
        </Button>
        {state.projects
          .slice()
          .reverse()
          .map((p) => (
            <button
              className={`material-row ${p.id === project?.id ? 'selected' : ''}`}
              key={p.id}
              onClick={() => setSelected(p.id)}
            >
              <GitBranch size={18} />
              <span>
                <strong>{p.name}</strong>
                <small>
                  {p.files.length}个文件 · {dateText(p.createdAt)}
                </small>
              </span>
            </button>
          ))}
        <p className="muted small">仅建立只读快照；默认跳过依赖、构建目录、软链接与凭据文件。</p>
      </section>
      <section className="materials-detail">
        {project ? (
          <>
            <h2>{project.name}</h2>
            <p className="muted">
              {project.files.length}个文件，约{project.characters.toLocaleString()}字符 · 已排除
              {project.skipped}项
            </p>
            <JobSelect value={jobId} onChange={setJobId} />
            <Button
              primary
              busy={pending['project.analyze']}
              onClick={() => act('project.analyze', { id: project.id, jobId })}
            >
              发送所示快照并分析
            </Button>
            <details className="source-material">
              <summary>查看将参与分析的文件与代码</summary>
              {project.files.map((f) => (
                <details key={f.path}>
                  <summary>{f.path}</summary>
                  <pre>{f.body}</pre>
                </details>
              ))}
            </details>
            {project.analysis && (
              <Analysis
                result={project.analysis}
                onTasks={(tasks) =>
                  act(
                    'suggestions.add',
                    { tasks, origin: `项目：${project.name}` },
                    '已保存为任务建议',
                  )
                }
              />
            )}
          </>
        ) : (
          <Empty title="选择你想完善的项目">结合目标岗位，提出能定位到文件和行号的改进建议。</Empty>
        )}
      </section>
    </div>
  );
}
