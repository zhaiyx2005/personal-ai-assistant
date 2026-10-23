import { useState } from 'react';
import { RefreshCw, ExternalLink, Save } from 'lucide-react';
import { useApp } from './App.jsx';
import { Button, Empty, Field, PageHead, dateText } from './ui.jsx';
import './morning.css';

function MorningStatus() {
  const { state, act } = useApp();
  const run = state.newsMeta?.morningRun;
  if (!run) return null;
  const labels = {
    running: '正在生成',
    complete: '已完成',
    partial: '部分来源失败',
    failed: '生成失败',
    timeout: '已超时',
    cancelled: '已取消',
    interrupted: '上次生成中断',
  };
  return (
    <section className="run-status" aria-live="polite">
      <div>
        <strong>{labels[run.status] || run.status}</strong>
        <span>
          {run.date} · {run.stage}
        </span>
      </div>
      {run.status === 'running' && (
        <Button onClick={() => act('run.cancel', { id: run.id })}>取消本轮</Button>
      )}
      {['failed', 'timeout', 'interrupted'].includes(run.status) && (
        <p className="morning-note">
          {run.attempts < 3
            ? '自动晨报开启时，15分钟后重试；当天最多尝试3次。也可以手动重新生成。'
            : '今天已达到自动重试上限，可以手动重新生成。'}
        </p>
      )}
      {run.errors?.length > 0 && (
        <details>
          <summary>查看 {run.errors.length} 项搜索详情</summary>
          {run.errors.map((error, i) => (
            <p key={i}>
              {error.source} · {error.message}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}

export function MorningNewsPage() {
  const { state, act, pending, go } = useApp();
  const owner = state.bots.find((bot) => bot.legacySource === 'morning-news' && bot.takeoverAt);
  const report = state.newsMeta?.morningReport;
  const run = state.newsMeta?.morningRun;
  const busy = run?.status === 'running' && state.newsMeta?.morningRun?.finishedAt === undefined;
  const notification = state.newsMeta?.morningNotification;
  return (
    <>
      <PageHead
        title="昨日晨报"
        description={
          owner
            ? `已由${owner.name}接管，交付经本人采纳后展示。`
            : '每天北京时间08:00开始搜集，整理昨天00:00至24:00发布的新闻。'
        }
      >
        <Button onClick={() => go('settings', '晨报推送')}>晨报设置</Button>
        <Button
          primary
          icon={RefreshCw}
          busy={busy || pending['morning.refresh']}
          onClick={async () => {
            const result = await act('morning.refresh');
            if (owner && result) go('inbox');
          }}
        >
          现在生成昨日晨报
        </Button>
      </PageHead>
      {owner ? <Button onClick={() => go('inbox')}>查看待确认交付</Button> : <MorningStatus />}
      {!owner && !state.settings.morningNewsEnabled && (
        <p className="morning-note">自动晨报已关闭，仍可手动生成。</p>
      )}
      {notification && notification !== 'shown' && notification !== 'pending' && (
        <p className="morning-note">
          Windows通知未能显示，请检查系统通知设置；晨报可以在这里阅读。
        </p>
      )}
      {report ? (
        <section className="morning-report">
          <div className="morning-report-heading">
            <h2>{report.date} 新闻</h2>
            <span>
              {report.items.length} 条 · {dateText(report.createdAt)} 生成
            </span>
          </div>
          <p className="morning-note">
            {report.partial
              ? '部分搜索失败，本次保留已取得的内容。'
              : '每条保留来源、发布时间和原始材料。'}
            {report.undated > 0 && ` 已排除 ${report.undated} 条日期不明的结果。`}
            {report.outside > 0 && ` 已排除 ${report.outside} 条不属于昨日的结果。`}
          </p>
          {report.items.length ? (
            <ol className="morning-items">
              {report.items.map((item) => (
                <li key={item.id}>
                  <article>
                    <p className="morning-source">
                      {item.source} ·{' '}
                      {new Date(item.publishedAt).toLocaleString('zh-CN', {
                        timeZone: 'Asia/Shanghai',
                      })}{' '}
                      北京时间
                    </p>
                    <h3>{item.title}</h3>
                    <p className="reading-copy">{item.summary}</p>
                    <div className="morning-item-actions">
                      <details>
                        <summary>查看摘要依据</summary>
                        <p className="reading-copy">{item.evidence}</p>
                      </details>
                      <Button
                        icon={ExternalLink}
                        onClick={() => act('external.open', { url: item.url })}
                      >
                        打开原文
                      </Button>
                    </div>
                  </article>
                </li>
              ))}
            </ol>
          ) : (
            <Empty title="本轮没有可推荐的昨日新闻">
              搜索结果可能缺少明确日期、属于其他日期，或材料不足。你可以修改主题后重新生成。
            </Empty>
          )}
        </section>
      ) : (
        <Empty title={busy ? '正在准备昨日晨报' : '还没有生成晨报'}>
          配置DeepSeek密钥后，可立即生成一份；自动晨报每天08:00开始，完成后通过Windows通知提醒。
        </Empty>
      )}
    </>
  );
}

export function MorningNewsSettings() {
  const { settings, system, act, pending, go } = useApp();
  const [enabled, setEnabled] = useState(settings.morningNewsEnabled !== false);
  const [autoStart, setAutoStart] = useState(settings.morningNewsAutoStart !== false);
  const [topics, setTopics] = useState((settings.morningNewsTopics || []).join('\n'));
  const [count, setCount] = useState(settings.morningNewsCount || 8);
  return (
    <form
      className="settings-form morning-settings"
      onSubmit={(event) => {
        event.preventDefault();
        act(
          'settings.save',
          {
            morningNewsEnabled: enabled,
            morningNewsAutoStart: autoStart,
            morningNewsTopics: topics.split('\n'),
            morningNewsCount: +count,
          },
          '晨报设置已保存',
        );
      }}
    >
      <section className="settings-section">
        <div>
          <h2>08:00 昨日晨报</h2>
          <p>搜索昨日新闻，核验日期，去重并生成中文摘要，完成后发送Windows通知。</p>
          <p>按北京时间运行。08:00是开始时间，生成通常需要等待搜索与模型返回。</p>
        </div>
        <div>
          <label className="check-line">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            每天08:00自动生成并通知
          </label>
          <label className="check-line">
            <input
              type="checkbox"
              checked={autoStart}
              onChange={(e) => setAutoStart(e.target.checked)}
            />
            登录Windows后自动在后台启动
          </label>
          <p className="muted small">
            启用自动晨报时，关闭主窗口会留在系统托盘；彻底退出请使用托盘菜单。
            电脑需开机联网，休眠或关机错过时间后，会在恢复运行的当天补跑。
          </p>
          {!system.morning?.loginAvailable && (
            <p className="muted small">自动启动需要安装版Windows客户端；开发预览不会注册启动项。</p>
          )}
          {system.morning?.loginAvailable && (
            <p className="muted small">
              Windows启动项：
              {system.morning.loginEnabled ? '已启用' : '未启用，请检查设置与系统启动项'}
              {system.morning.startupError && ` · ${system.morning.startupError}`}
            </p>
          )}
          <Field
            label="搜索主题（每行一条，最多6条）"
            hint="例如：国内重要新闻、国际重要新闻、AI与软件。搜索和摘要共用现有月度预算。"
          >
            <textarea
              rows={5}
              value={topics}
              onChange={(e) => setTopics(e.target.value)}
              required
            />
          </Field>
          <Field label="晨报最多条数" hint="材料不足时不凑数；日期不明的新闻不会收录。">
            <input
              type="number"
              min="1"
              max="20"
              value={count}
              onChange={(e) => setCount(e.target.value)}
              required
            />
          </Field>
          {!system.keyConfigured && (
            <p className="morning-note">请先在「模型与预算」配置DeepSeek密钥。</p>
          )}
          <div className="row-actions">
            <Button primary icon={Save} busy={pending['settings.save']}>
              保存晨报设置
            </Button>
            <Button type="button" onClick={() => go('morning')}>
              查看晨报
            </Button>
          </div>
        </div>
      </section>
    </form>
  );
}
