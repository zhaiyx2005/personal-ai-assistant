import { useState } from 'react';
import { useApp } from './App.jsx';
import { Button, PageHead, Tabs, Empty, Modal, Field } from './ui.jsx';
import { DeliveryView } from './renderers.jsx';
const groups = ['产出', '草案', '加班', '已归档'];
export function InboxPage() {
  const { state, act, pending, go } = useApp();
  const [config, setConfig] = useState(false);
  const [group, setGroup] = useState('产出'),
    [open, setOpen] = useState(null);
  const items = state.deliveries.filter((d) =>
    group === '已归档'
      ? d.visibility === 'archive'
      : d.visibility !== 'archive' &&
        (group === '草案'
          ? d.schema === 'staff.draft.v1'
          : group === '加班'
            ? d.schema === 'overtime.v1'
            : !['staff.draft.v1', 'overtime.v1'].includes(d.schema)),
  );
  const selected = items.find((d) => d.id === open);
  return (
    <div className="office-page">
      <PageHead title="收件箱" description="员工交付在这里等待你的决定。归档内容仍可查看和采纳。">
        <Button busy={pending['secretary.daily']} onClick={() => act('secretary.daily')}>
          请秘书整理今日
        </Button>
        <Button onClick={() => setConfig(true)}>日报设置</Button>
        <Button onClick={() => go('team')}>管理团队</Button>
      </PageHead>
      {config && (
        <Modal title="秘书日报设置" onClose={() => setConfig(false)}>
          <form
            className="office-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              const result = await act('secretary.configure', {
                enabled: fields.get('enabled') === 'on',
                at: String(fields.get('at')),
              });
              if (result) setConfig(false);
            }}
          >
            <Field label="北京时间">
              <input
                name="at"
                type="time"
                defaultValue={state.org.secretary?.at || '21:30'}
                required
              />
            </Field>
            <label className="select-row">
              <input name="enabled" type="checkbox" defaultChecked={state.org.secretary?.enabled} />
              每天自动整理，使用秘书钱包（仍受月总限约束）
            </label>
            <Button type="submit" primary>
              保存
            </Button>
          </form>
        </Modal>
      )}
      <Tabs
        items={groups.map((value) => ({ value, label: value }))}
        value={group}
        onChange={(value) => {
          setGroup(value);
          setOpen(null);
        }}
      />
      <p className="muted small">
        {items.length} 份交付 · {items.filter((d) => d.status === 'pending').length} 份待决定
      </p>
      <div className={`inbox-layout ${selected ? 'has-selection' : ''}`}>
        <section className="delivery-list" aria-label="交付列表">
          {items.map((d) => (
            <button
              key={d.id}
              className={`delivery-row ${selected?.id === d.id ? 'selected' : ''}`}
              onClick={() => setOpen(d.id)}
            >
              <strong>{d.title}</strong>
              <span>
                {state.bots.find((b) => b.id === d.botId)?.name ||
                  { trainer: '培训员', finance: '财政员', secretary: '秘书' }[d.role] ||
                  '办公室'}{' '}
                · {d.day}
              </span>
              <small>
                {d.status === 'pending' ? '待决定' : d.status === 'accepted' ? '已采纳' : '未采纳'}
                {d.visibility === 'archive' ? ' · 已归档' : ''}
              </small>
            </button>
          ))}
          {!items.length && (
            <Empty
              title={group === '已归档' ? '还没有归档交付' : '这里还没有员工交付'}
              action={<Button onClick={() => go('team')}>查看员工并试跑</Button>}
            >
              签权后可在团队页试跑；试岗员工的交付会先放在“已归档”。
            </Empty>
          )}
        </section>
        <section className="delivery-detail" aria-label="交付详情">
          {selected ? (
            <>
              <Button className="detail-back" onClick={() => setOpen(null)}>
                返回列表
              </Button>
              <h2>{selected.title}</h2>
              <p className="muted small">
                说明书 v{selected.specVersion} · {selected.createdAt}
              </p>
              <DeliveryView delivery={selected} />
              <div className="office-actions">
                {selected.status === 'pending' && (
                  <>
                    <Button
                      primary
                      busy={pending['delivery.decide']}
                      onClick={() =>
                        act(
                          'delivery.decide',
                          {
                            id: selected.id,
                            specVersion: selected.specVersion,
                            decision: 'accept',
                          },
                          '已采纳',
                        )
                      }
                    >
                      {selected.schema === 'staff.draft.v1' ? '加入花名册，等待签权' : '采纳'}
                    </Button>
                    <Button
                      busy={pending['delivery.decide']}
                      onClick={() =>
                        act(
                          'delivery.decide',
                          {
                            id: selected.id,
                            specVersion: selected.specVersion,
                            decision: 'reject',
                          },
                          '已记录不采纳',
                        )
                      }
                    >
                      不采纳
                    </Button>
                  </>
                )}
                <Button
                  onClick={() =>
                    act('delivery.archive', {
                      id: selected.id,
                      visibility: selected.visibility === 'archive' ? 'show' : 'archive',
                    })
                  }
                >
                  {selected.visibility === 'archive' ? '移回产出' : '归档保留'}
                </Button>
              </div>
            </>
          ) : items.length > 0 ? (
            <p className="muted">选择一份交付，查看摘要、依据和可执行的决定。</p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
