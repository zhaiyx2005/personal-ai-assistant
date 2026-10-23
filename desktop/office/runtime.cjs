const { id, clean } = require('../core.cjs');
const { withExecution } = require('./context.cjs');
const { atomic } = require('./deliveries.cjs');
const { bounded } = require('../bot/controller.cjs');
const { billingMonth } = require('./org.cjs');
async function runOffice(service, actor, work, { perRun = 0.4, timeoutMs = 600000 } = {}) {
  if (!['trainer', 'finance', 'secretary'].includes(actor)) throw Error('未知办公室角色');
  const key = `office:${actor}`;
  if (service.controllers.has(key)) throw Error('该角色已有一轮正在运行');
  const run = {
    id: id(),
    kind: actor,
    specVersion: 1,
    status: 'running',
    startedAt: new Date().toISOString(),
    stage: '生成提议',
    wallet: actor,
  };
  const abort = new AbortController();
  service.controllers.set(key, abort);
  service.s.runs.unshift(run);
  service.changed();
  let live = true;
  const assertLive = () => {
    if (!live || abort.signal.aborted || run.status !== 'running' || !service.s.runs.includes(run))
      throw Error('办公室运行已停止');
  };
  const timer = setTimeout(() => abort.abort('timeout'), timeoutMs);
  try {
    const output = await withExecution(
      { actor, runId: run.id, perRun, action: `${actor}.generate`, assertLive },
      () => bounded(() => work(abort.signal, run), abort.signal),
    );
    assertLive();
    if (output.questions?.length) {
      run.status = 'complete';
      return { questions: output.questions };
    }
    const delivery = {
      id: id(),
      botId: '',
      role: actor,
      runId: run.id,
      specVersion: 1,
      day: new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10),
      schema: output.schema,
      title: output.title,
      payload: output.payload,
      status: 'pending',
      visibility: 'show',
      createdAt: new Date().toISOString(),
    };
    atomic(service, () => {
      service.s.deliveries.unshift(delivery);
      output.apply?.(delivery);
      run.status = 'complete';
    });
    service.notify?.({ type: 'delivery-ready', deliveryId: delivery.id });
    return { deliveryId: delivery.id, questions: [] };
  } catch (error) {
    run.status = abort.signal.aborted
      ? abort.signal.reason === 'timeout'
        ? 'timeout'
        : 'cancelled'
      : 'failed';
    run.stage = clean(error.message, 400);
    throw error;
  } finally {
    live = false;
    clearTimeout(timer);
    run.finishedAt = new Date().toISOString();
    run.cost = (service.store.usage?.(billingMonth()).rows || [])
      .filter((x) => x.run_id === run.id)
      .reduce((sum, x) => sum + (x.status === 'reserved' ? x.reserved : x.cost), 0);
    service.controllers.delete(key);
    service.changed();
  }
}
module.exports = { runOffice };
