const { id, clean } = require('../core.cjs');
const { compile, validate } = require('../office/instructions.cjs');
const { Gate } = require('../office/gate.cjs');
const { currentExecution } = require('../office/context.cjs');
const { taskWindow } = require('./window.cjs');
const STAGES = ['①采集', '②过滤', '③判断', '④核验', '⑤组装', '⑥交付'];
function bounded(work, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(Error('运行已取消'));
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return work();
      })
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort));
  });
}
class BotController {
  constructor(service, bot, { kind, now = () => new Date(), timeoutMs = 600000 } = {}) {
    Object.assign(this, { service, bot, kind, now, timeoutMs });
    this.running = null;
  }
  get window() {
    return taskWindow(this.now(), this.bot.spec.schedule, this.bot.spec.inputs.sinceHours);
  }
  async tick() {
    const b = this.bot,
      w = this.window,
      run = b.run;
    if (b.takeoverDay === w.today) return;
    if (
      !['active', 'probation'].includes(b.status) ||
      b.permissions !== 'propose' ||
      b.restoreNeedsApproval ||
      !w.due
    )
      return;
    if (
      run?.slot === w.slot &&
      (['complete', 'partial', 'cancelled'].includes(run.status) ||
        run.attempts >= 3 ||
        Date.parse(run.retryAt) > Number(this.now()))
    )
      return;
    return this.start('timer');
  }
  start(trigger = 'manual') {
    if (this.running) return this.running;
    const b = this.bot;
    if (
      !['active', 'probation'].includes(b.status) ||
      b.permissions !== 'propose' ||
      b.restoreNeedsApproval
    )
      return Promise.reject(Error('员工未签权、只读或已暂停'));
    const result = validate(b.spec, {
      state: this.service.s,
      name: b.name,
      kind: b.kind,
      botId: b.id,
      phase: 'run',
    });
    if (!result.ok) return Promise.reject(Error(result.errors.map((x) => x.message).join('；')));
    if (!this.kind) return Promise.reject(Error('员工类型尚未安装'));
    this.running = this.execute(trigger).finally(() => {
      this.running = null;
    });
    return this.running;
  }
  cancel(reason = 'cancelled') {
    this.service.controllers.get(`bot:${this.bot.id}`)?.abort(reason);
  }
  async execute(trigger) {
    const svc = this.service,
      b = this.bot,
      w = this.window,
      previous = b.run,
      version = b.spec.version;
    const spec = structuredClone(b.spec),
      { constraint, judgment } = compile(spec);
    const run = {
      id: id(),
      botId: b.id,
      specVersion: version,
      slot: w.slot,
      day: w.today,
      trigger,
      status: 'running',
      stage: STAGES[0],
      startedAt: this.now().toISOString(),
      attempts: previous?.slot === w.slot ? (previous.attempts || 0) + 1 : 1,
      errors: [],
      steps: [],
      wallet: `bot:${b.id}`,
      cost: 0,
    };
    b.run = run;
    svc.s.runs.unshift(run);
    const abort = new AbortController();
    svc.controllers.set(`bot:${b.id}`, abort);
    const timer = setTimeout(() => abort.abort('timeout'), this.timeoutMs);
    const gate = new Gate(svc),
      signal = abort.signal;
    const ctx = { service: svc, spec, constraint, judgment, window: w, run, signal, gate };
    const step = async (index, fn) => {
      signal.throwIfAborted();
      currentExecution().assertLive();
      run.stage = STAGES[index];
      svc.progressChanged?.();
      const start = Date.now();
      let ok = false;
      try {
        const value = await bounded(fn, signal);
        signal.throwIfAborted();
        currentExecution().assertLive();
        ok = true;
        return value;
      } finally {
        run.steps.push({ stage: STAGES[index], ms: Date.now() - start, ok });
      }
    };
    try {
      svc.changed();
      const delivery = await gate.runAs(b.id, run, async () => {
        const candidates = await step(0, () => this.kind.collect(spec, ctx));
        const filtered = await step(1, () => this.kind.filter(candidates, ctx));
        const raw = await step(2, () => this.kind.judge(filtered, ctx));
        const verified = await step(3, () => this.kind.verify(raw, filtered, ctx));
        const rendered = await step(4, () => this.kind.render(verified, ctx));
        return step(5, () => {
          if (
            !rendered ||
            typeof rendered.title !== 'string' ||
            !rendered.payload ||
            typeof rendered.payload !== 'object'
          )
            throw Error('产出格式不正确');
          const delivery = {
            id: id(),
            botId: b.id,
            runId: run.id,
            specVersion: version,
            slot: w.slot,
            day: w.today,
            schema: constraint.schema,
            title: clean(rendered.title, 200),
            payload: structuredClone(rendered.payload),
            status: 'pending',
            visibility: b.status === 'probation' ? 'archive' : 'show',
            createdAt: this.now().toISOString(),
          };
          return delivery;
        });
      });
      signal.throwIfAborted();
      if (
        b.spec.version !== version ||
        !['active', 'probation'].includes(b.status) ||
        b.permissions !== 'propose' ||
        b.restoreNeedsApproval
      )
        throw Error('交付前员工状态或版本已改变');
      svc.s.deliveries.unshift(delivery);
      run.deliveryId = delivery.id;
      run.status = run.errors.length ? 'partial' : 'complete';
      run.stage = '产出已交付，等待本人决定';
    } catch (error) {
      run.status = signal.aborted
        ? signal.reason === 'timeout'
          ? 'timeout'
          : signal.reason === 'quit'
            ? 'interrupted'
            : 'cancelled'
        : 'failed';
      run.stage = signal.aborted ? '运行已停止' : clean(error.message, 400);
      run.errors.push({
        stage: run.steps.at(-1)?.stage || run.stage,
        message: clean(error.message, 400),
      });
      run.retryAt = new Date(Number(this.now()) + 15 * 60000).toISOString();
    } finally {
      clearTimeout(timer);
      svc.controllers.delete(`bot:${b.id}`);
      run.finishedAt = this.now().toISOString();
      const rows = svc.store.ledger?.().filter((row) => row.run_id === run.id) || [];
      run.cost = rows.reduce(
        (sum, row) => sum + (row.status === 'reserved' ? row.reserved : row.cost),
        0,
      );
      b.stats = {
        ...b.stats,
        runs: (b.stats?.runs || 0) + 1,
        lastRunAt: run.finishedAt,
        lastStatus: run.status,
      };
      svc.changed();
      svc.flush?.();
    }
    if (run.deliveryId)
      svc.notify?.({ type: 'delivery-ready', botId: b.id, deliveryId: run.deliveryId });
    return run;
  }
}
module.exports = { BotController, STAGES, bounded };
