import { useState } from 'react';
import { Save, Plus, Download, Upload, ShieldCheck, FolderOpen, FolderInput } from 'lucide-react';
import { useApp } from './App.jsx';
import { Button, Field, PageHead, Modal, Tabs, dateText } from './ui.jsx';
import { MorningNewsSettings } from './MorningNewsPage.jsx';
const GAP_LEVELS = [
  ['have', '做过'],
  ['partial', '了解不熟'],
  ['none', '没做过'],
  ['unknown', '未评'],
];
function GapEditor() {
  const { state, act, pending } = useApp();
  const gaps = state.gaps || [];
  const [levels, setLevels] = useState(() =>
    Object.fromEntries(gaps.map((g) => [g.id, g.level || 'unknown'])),
  );
  const rated = gaps.filter((g) => levels[g.id] && levels[g.id] !== 'unknown').length;
  return (
    <div className="settings-form">
      <section className="settings-section">
        <div>
          <h2>能力自评</h2>
          <p>
            每日信息按「补哪个缺口」筛选，不按兴趣。这里评的是你现在缺什么，没评的项不参与判断。
          </p>
        </div>
        <div>
          <p className="muted small">
            已评 {rated} / {gaps.length} 项
            {rated === 0 ? ' · 建议先评一遍，否则只能按通用岗位需要判断' : ''}
          </p>
          {gaps.map((g) => (
            <div className="gap-row" key={g.id}>
              <span>{g.topic}</span>
              <div className="gap-levels">
                {GAP_LEVELS.map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    className={(levels[g.id] || 'unknown') === value ? 'active' : ''}
                    onClick={() => setLevels((f) => ({ ...f, [g.id]: value }))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <Button
            primary
            busy={pending['gap.save']}
            onClick={() =>
              act(
                'gap.save',
                { gaps: Object.entries(levels).map(([id, level]) => ({ id, level })) },
                '能力自评已保存',
              )
            }
          >
            保存自评
          </Button>
        </div>
      </section>
    </div>
  );
}
export function SettingsPage({ initialTab = '个人资料' }) {
  const { state, data, settings, system, act, pending } = useApp();
  const [tab, setTab] = useState(initialTab),
    [profile, setProfile] = useState({ ...state.profile }),
    [config, setConfig] = useState({ ...settings }),
    [key, setKey] = useState(''),
    [source, setSource] = useState(null),
    [storageTarget, setStorageTarget] = useState(null);
  const set = (k, v) => setConfig((f) => ({ ...f, [k]: v }));
  return (
    <>
      <PageHead title="设置" description="让助手理解你，也让每一次获取与调用都在你的控制之内。" />
      <Tabs
        items={['个人资料', '能力自评', '模型与预算', '晨报推送', '来源管理', '本地数据']}
        value={tab}
        onChange={setTab}
      />
      {tab === '能力自评' && <GapEditor />}
      {tab === '晨报推送' && <MorningNewsSettings />}
      {tab === '个人资料' && (
        <form
          className="settings-form"
          onSubmit={(e) => {
            e.preventDefault();
            act('profile.save', profile, '个人资料已保存');
          }}
        >
          <section className="settings-section">
            <div>
              <h2>关于你</h2>
              <p>资料用于筛选信息、规划任务与求职分析，可随时纠正。</p>
            </div>
            <div>
              <Field label="称呼">
                <input
                  value={profile.name}
                  onChange={(e) => setProfile((f) => ({ ...f, name: e.target.value }))}
                />
              </Field>
              <Field label="个人介绍">
                <textarea
                  rows={6}
                  value={profile.intro}
                  onChange={(e) => setProfile((f) => ({ ...f, intro: e.target.value }))}
                />
              </Field>
              <Field label="兴趣与学习方向">
                <textarea
                  rows={4}
                  value={profile.interests}
                  onChange={(e) => setProfile((f) => ({ ...f, interests: e.target.value }))}
                />
              </Field>
              <Field label="求职方向">
                <input
                  value={profile.jobDirection}
                  onChange={(e) => setProfile((f) => ({ ...f, jobDirection: e.target.value }))}
                />
              </Field>
              <Field label="工作城市">
                <input
                  value={profile.cities}
                  onChange={(e) => setProfile((f) => ({ ...f, cities: e.target.value }))}
                />
              </Field>
              <Button primary icon={Save} busy={pending['profile.save']}>
                保存个人资料
              </Button>
            </div>
          </section>
        </form>
      )}
      {tab === '模型与预算' && (
        <>
          <section className="settings-section">
            <div>
              <h2>DeepSeek API</h2>
              <p>密钥由Windows加密保存，模型与搜索共用月度账本。</p>
            </div>
            <div>
              <div className="connection-state">
                <ShieldCheck size={19} />
                {system.keyConfigured ? '已保存加密密钥' : '尚未配置密钥'}
              </div>
              <Field label="API Key" hint="只需在这里填写，不会回显已保存的密钥。">
                <input
                  type="password"
                  autoComplete="off"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="sk-…"
                />
              </Field>
              <div className="row-actions">
                <Button
                  primary
                  disabled={!key.trim()}
                  busy={pending['key.save']}
                  onClick={async () => {
                    const r = await act('key.save', { key }, '密钥已加密保存');
                    if (r) setKey('');
                  }}
                >
                  保存密钥
                </Button>
                <Button
                  disabled={!system.keyConfigured}
                  busy={pending['key.test']}
                  onClick={() => act('key.test', {}, '连接正常，测试用量已记录')}
                >
                  测试连接
                </Button>
                <Button
                  disabled={!system.keyConfigured}
                  onClick={() => act('key.save', { key: '' }, '已移除密钥')}
                >
                  移除密钥
                </Button>
              </div>
              <p className="muted small">
                当前使用 deepseek-flash 非思考模式。连接测试也计入预算。
              </p>
            </div>
          </section>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await act(
                'settings.save',
                {
                  dailyMinutes: config.dailyMinutes,
                  monthlyBudget: config.monthlyBudget,
                  urgentDays: config.urgentDays,
                  briefCount: config.briefCount,
                  videoCount: config.videoCount,
                  exploreCount: config.exploreCount,
                  autoRefresh: config.autoRefresh,
                  asrMirror: config.asrMirror,
                },
                '偏好已保存',
              );
            }}
          >
            <section className="settings-section">
              <div>
                <h2>时间与费用</h2>
                <p>每日执行任务预算不包含阅读简报和浏览招聘信息。</p>
              </div>
              <div>
                <div className="form-grid">
                  <Field label="每日任务预算（分钟）">
                    <input
                      type="number"
                      min="30"
                      max="1440"
                      value={config.dailyMinutes}
                      onChange={(e) => set('dailyMinutes', +e.target.value)}
                    />
                  </Field>
                  <Field label="每月费用上限（元，最多10）">
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.1"
                      value={config.monthlyBudget}
                      onChange={(e) => set('monthlyBudget', +e.target.value)}
                    />
                  </Field>
                  <Field label="紧急期限阈值（天）">
                    <input
                      type="number"
                      min="0"
                      max="30"
                      value={config.urgentDays}
                      onChange={(e) => set('urgentDays', +e.target.value)}
                    />
                  </Field>
                  <Field label="每日简报最多展示">
                    <select
                      value={config.briefCount}
                      onChange={(e) => set('briefCount', +e.target.value)}
                    >
                      {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="其中视频最多">
                    <select
                      value={config.videoCount}
                      onChange={(e) => set('videoCount', +e.target.value)}
                    >
                      <option>2</option>
                      <option>3</option>
                    </select>
                  </Field>
                  <Field label="探索内容优先数">
                    <select
                      value={config.exploreCount}
                      onChange={(e) => set('exploreCount', +e.target.value)}
                    >
                      <option>1</option>
                      <option>2</option>
                    </select>
                  </Field>
                </div>
                <p className="muted small">
                  深读内容优先；视频和探索偏好只作用于通过筛选的内容，不补足数量。当天可以没有推荐。
                </p>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={config.autoRefresh}
                    onChange={(e) => set('autoRefresh', e.target.checked)}
                  />
                  每天首次打开自动搜集与生成
                </label>
                <Button primary busy={pending['settings.save']}>
                  保存偏好
                </Button>
              </div>
            </section>
            <section className="settings-section">
              <div>
                <h2>本地语音与视频</h2>
                <p>字幕优先；无字幕时使用本地模型转写。首次下载模型需要网络与额外等待。</p>
              </div>
              <div>
                <p>字幕优先，没有字幕时才用本地模型转写。原始音频仅作临时处理，结束即删。</p>
                <Field
                  label="本地转写模型"
                  hint="越大越准，下载也越大。只在视频没有字幕时才会用到。"
                >
                  <select value={config.asrModel} onChange={(e) => set('asrModel', e.target.value)}>
                    <option value="onnx-community/whisper-base">
                      Whisper base · 更准，约 145MB
                    </option>
                    <option value="onnx-community/whisper-tiny">
                      Whisper tiny · 更快，约 43MB
                    </option>
                  </select>
                </Field>
                <Field label="模型下载来源">
                  <select
                    value={config.asrMirror}
                    onChange={(e) => set('asrMirror', e.target.value)}
                  >
                    <option value="https://huggingface.co">Hugging Face</option>
                    <option value="https://hf-mirror.com">HF Mirror</option>
                  </select>
                </Field>
                <Button
                  icon={Download}
                  busy={pending['media.install']}
                  onClick={() => act('media.install', {}, '媒体读取组件已校验并安装')}
                >
                  {system.mediaInstalled ? '更新视频读取组件' : '安装视频读取组件'}
                </Button>
                <p className="muted small">
                  从yt-dlp官方发布下载并校验；FFmpeg已随软件提供。平台是否可获取仍以实际读取结果为准。
                </p>
              </div>
            </section>
          </form>
          <section className="settings-section">
            <div>
              <h2>本月账本</h2>
              <p>按高峰价格保守估算。结果不明确的调用保留预留费用，最终以服务账单为准。</p>
            </div>
            <div>
              <div className="usage-totals">
                <div>
                  <small>已计入</small>
                  <strong>¥{data.usage.spent.toFixed(3)}</strong>
                </div>
                <div>
                  <small>调用预留</small>
                  <strong>¥{data.usage.reserved.toFixed(3)}</strong>
                </div>
                <div>
                  <small>预算余量</small>
                  <strong>
                    ¥
                    {Math.max(
                      0,
                      settings.monthlyBudget - data.usage.spent - data.usage.reserved,
                    ).toFixed(3)}
                  </strong>
                </div>
              </div>
              <p className="muted small">
                单价：输入¥2 / 百万token，输出¥8 / 百万token；搜索与抓取每次¥0.005。2026-10-19核对。
              </p>
              <div className="usage-table">
                {data.usage.rows.length ? (
                  data.usage.rows.slice(0, 40).map((r) => (
                    <div key={r.id}>
                      <span>
                        {r.kind}
                        <small>
                          {dateText(r.created)}
                          {r.status === 'unknown' ? ' · 扣费结果待核对' : ''}
                        </small>
                      </span>
                      <strong className="num">
                        ¥{(r.status === 'reserved' ? r.reserved : r.cost).toFixed(4)}
                      </strong>
                    </div>
                  ))
                ) : (
                  <p className="muted">还没有付费调用</p>
                )}
              </div>
            </div>
          </section>
        </>
      )}
      {tab === '来源管理' && (
        <>
          <section className="settings-section">
            <div>
              <h2>关注与屏蔽</h2>
              <p>可以按关键词、账号或网站添加来源。来源异常不会用其他平台冒充。</p>
            </div>
            <div>
              <Field label="关注关键词（每行一条）">
                <textarea
                  rows={3}
                  defaultValue={settings.followedKeywords.join('\n')}
                  onBlur={(e) =>
                    act('settings.save', { followedKeywords: e.target.value.split('\n') })
                  }
                />
              </Field>
              <Field label="屏蔽话题（每行一条）">
                <textarea
                  rows={3}
                  defaultValue={settings.blockedTopics.join('\n')}
                  onBlur={(e) =>
                    act('settings.save', { blockedTopics: e.target.value.split('\n') })
                  }
                />
              </Field>
              <Field label="屏蔽域名（每行一条，如 bilibili.com）">
                <textarea
                  rows={2}
                  defaultValue={settings.blockedDomains.join('\n')}
                  onBlur={(e) =>
                    act('settings.save', { blockedDomains: e.target.value.split('\n') })
                  }
                />
              </Field>
            </div>
          </section>
          <section className="source-settings">
            <div className="section-heading">
              <h2>信息来源</h2>
              <Button icon={Plus} onClick={() => setSource({})}>
                添加来源 / 关注账号
              </Button>
            </div>
            {state.sources.map((s) => (
              <article className="source-row" key={s.id}>
                <label className="source-enable">
                  <input
                    type="checkbox"
                    checked={s.enabled}
                    onChange={(e) => act('source.toggle', { id: s.id, enabled: e.target.checked })}
                  />
                  <span>
                    <strong>{s.name}</strong>
                    <small>
                      {s.type === 'rss'
                        ? 'RSS订阅'
                        : s.type === 'platform'
                          ? '平台搜索与登录'
                          : '网页搜索'}{' '}
                      · {s.category}
                    </small>
                  </span>
                </label>
                <div className="source-health">
                  <span className={`status ${s.health === 'error' ? 'warning' : ''}`}>
                    {s.health === 'ok'
                      ? '读取正常'
                      : s.health === 'error'
                        ? '读取受限'
                        : s.health === 'empty'
                          ? '暂无结果'
                          : '尚未读取'}
                  </span>
                  <small>{s.lastMessage || s.query || s.url}</small>
                </div>
                <div className="row-actions">
                  <button className="text-link" onClick={() => setSource(s)}>
                    编辑
                  </button>
                  {s.type === 'platform' && (
                    <>
                      <Button onClick={() => act('source.login', { id: s.id })}>打开并登录</Button>
                      <Button
                        onClick={() =>
                          act('source.capture', { id: s.id }, '已保存当前页面的可见文字')
                        }
                      >
                        保存当前页面
                      </Button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </section>
        </>
      )}
      {tab === '本地数据' && (
        <section className="settings-section">
          <div>
            <h2>本地存储与备份</h2>
            <p>任务、资料和历史记录保存在本机。安卓与同步将在Windows版使用确认后开发。</p>
          </div>
          <div>
            <Field label="数据目录">
              <code className="path-text">{system.dataDir}</code>
            </Field>
            <div className="row-actions">
              <Button icon={FolderOpen} onClick={() => act('storage.open')}>
                打开数据目录
              </Button>
              <Button
                icon={FolderInput}
                busy={pending['storage.choose']}
                onClick={async () => {
                  const result = await act('storage.choose');
                  if (result) setStorageTarget(result);
                }}
              >
                更改存放位置
              </Button>
            </div>
            <p className="muted small storage-description">
              可选择其他磁盘的空文件夹。任务、资料、学习文件、费用账本、本地模型和加密密钥会一并迁移；平台登录和浏览器缓存仍由
              Windows 用户目录管理。
            </p>
            <p>
              备份包含个人资料、简历文字、项目快照与练习转写。API
              Key、平台登录信息与临时录音不会进入导出文件。
            </p>
            <div className="row-actions">
              <Button icon={Download} onClick={() => act('data.export', {}, '备份已导出')}>
                导出备份
              </Button>
              <Button icon={Upload} onClick={() => act('data.import', {}, '已恢复备份')}>
                从备份恢复
              </Button>
            </div>
            <div className="inline-note">
              恢复备份会替换当前业务记录；费用账本保持原样，避免重置后突破月度预算。
            </div>
          </div>
        </section>
      )}
      {storageTarget && (
        <Modal
          title="迁移本地数据"
          onClose={() => {
            if (!pending['storage.relocate']) setStorageTarget(null);
          }}
        >
          <Field label="当前目录">
            <code className="path-text">{system.dataDir}</code>
          </Field>
          <Field label="新目录">
            <code className="path-text">{storageTarget.path}</code>
          </Field>
          <p>
            迁移成功后立即使用新目录，下次启动也会记住。原目录保留为备份，不会覆盖目标位置的已有文件。
          </p>
          <p className="muted small">
            请先结束正在进行的更新或文件处理。迁移完成前请保持软件打开。
          </p>
          <div className="form-actions">
            <Button disabled={pending['storage.relocate']} onClick={() => setStorageTarget(null)}>
              取消
            </Button>
            <Button
              primary
              busy={pending['storage.relocate']}
              onClick={async () => {
                const result = await act(
                  'storage.relocate',
                  storageTarget,
                  '数据已迁移，新位置已生效',
                );
                if (result) setStorageTarget(null);
              }}
            >
              迁移并切换
            </Button>
          </div>
        </Modal>
      )}
      {source && <SourceEditor initial={source} onClose={() => setSource(null)} />}
    </>
  );
}
function SourceEditor({ initial, onClose }) {
  const { act, pending } = useApp();
  const [f, setF] = useState({
    name: '',
    type: 'search',
    query: '',
    url: '',
    domain: '',
    category: '专业',
    enabled: true,
    ...initial,
  });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Modal title={initial.id ? '编辑来源' : '添加来源或关注账号'} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act('source.save', f, '来源已保存');
          if (r) onClose();
        }}
      >
        <Field label="来源或账号名称">
          <input required value={f.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <div className="form-grid">
          <Field label="接入方式">
            <select value={f.type} onChange={(e) => set('type', e.target.value)}>
              <option value="search">网页搜索</option>
              <option value="rss">RSS订阅</option>
              <option value="platform">平台搜索与登录</option>
            </select>
          </Field>
          <Field label="内容分类">
            <select value={f.category} onChange={(e) => set('category', e.target.value)}>
              {['专业', '国内外', '求职', '游戏', '学习', '探索'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={f.type === 'rss' ? 'RSS订阅链接' : '首页或账号主页'}>
          <input
            type="url"
            required={f.type === 'rss'}
            value={f.url}
            onChange={(e) => set('url', e.target.value)}
          />
        </Field>
        {f.type !== 'rss' && (
          <Field label="搜索关键词（可包含账号名）">
            <input value={f.query} onChange={(e) => set('query', e.target.value)} />
          </Field>
        )}
        {f.type === 'platform' && (
          <Field label="平台域名">
            <input
              value={f.domain}
              onChange={(e) => set('domain', e.target.value)}
              placeholder="如 bilibili.com"
            />
          </Field>
        )}
        <div className="form-actions">
          {initial.id && (
            <Button
              type="button"
              onClick={async () => {
                const r = await act('source.remove', { id: initial.id }, '来源已移除');
                if (r) onClose();
              }}
            >
              移除来源
            </Button>
          )}
          <Button primary busy={pending['source.save']}>
            保存来源
          </Button>
        </div>
      </form>
    </Modal>
  );
}
