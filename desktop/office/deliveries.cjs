const { chooseReport } = require('./news-report.cjs');
const { record } = require('./audit.cjs');
const { newsRegion } = require('../news-region.cjs');
const { currentExecution } = require('./context.cjs');
const { id, clean, publicUrl } = require('../core.cjs');
function atomic(service, mutate) {
  const state = service.s;
  // State is a JSON object graph, with shared in-memory run references. Keep the
  // original nodes and property descriptors so rollback never detaches a live job.
  const nodes = [],
    seen = new WeakSet();
  const capture = (node) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    const properties = Object.getOwnPropertyDescriptors(node);
    nodes.push({ node, properties });
    for (const property of Object.values(properties))
      if ('value' in property) capture(property.value);
  };
  capture(state);
  try {
    const result = mutate();
    record(service, currentExecution()?.action || 'office.mutate', 'applied');
    service.changed();
    return result;
  } catch (error) {
    service.store.state = state;
    for (const { node, properties } of nodes) {
      for (const key of Reflect.ownKeys(node))
        if (!Object.hasOwn(properties, key)) Reflect.deleteProperty(node, key);
      Object.defineProperties(node, properties);
    }
    throw error;
  }
}
function decide(service, p, handlers = {}) {
  if (!['accept', 'reject'].includes(p.decision)) throw Error('决定需为accept或reject');
  const prior = service.s.reviews.find(
    (r) => r.targetId === p.id && r.targetVersion === p.specVersion,
  );
  if (prior) {
    if (prior.decision !== p.decision) throw Error('该产出已作出相反决定');
    return structuredClone(prior.result);
  }
  const d = service.s.deliveries.find((x) => x.id === p.id);
  if (!d || d.specVersion !== p.specVersion) throw Error('产出不存在或版本已变化');
  if (d.status !== 'pending') throw Error('产出已经处理');
  const run = service.s.runs.find((x) => x.id === d.runId);
  if (
    d.botId &&
    (!run ||
      run.botId !== d.botId ||
      run.specVersion !== d.specVersion ||
      !['complete', 'partial'].includes(run.status))
  )
    throw Error('产出运行依据不完整');
  return atomic(service, () => {
    let result = { deliveryId: d.id, decision: p.decision, added: 0 };
    if (p.decision === 'accept') {
      if (d.schema === 'news.items.v1') {
        if (!Array.isArray(d.payload?.items)) throw Error('新闻产出格式不正确');
        const items = d.payload.items.map((x) => {
          if (
            !x ||
            !clean(x.title, 240) ||
            !clean(x.evidence, 2000) ||
            !clean(x.summary, 1200) ||
            !Number.isFinite(Date.parse(x.publishedAt))
          )
            throw Error('新闻产出缺少核验依据');
          return {
            ...x,
            id: id(),
            url: publicUrl(x.url),
            source: clean(x.source, 100),
            day: d.day,
            deliveryId: d.id,
            region: newsRegion(x.region),
            fetchedAt: d.createdAt,
          };
        });
        const existing = new Set(service.s.news.map((x) => x.url));
        for (const item of items)
          if (!existing.has(item.url)) {
            service.s.news.unshift(item);
            existing.add(item.url);
            result.added++;
          }
        const owner = service.s.bots.find(
          (bot) => bot.id === d.botId && bot.legacySource === 'morning-news' && bot.takeoverAt,
        );
        if (owner)
          service.s.newsMeta.morningReport = chooseReport(
            service.s,
            service.s.newsMeta.morningReport,
            {
              ...structuredClone(d.payload),
              day: d.day,
              createdAt: d.createdAt,
              deliveryId: d.id,
              botId: d.botId,
              specVersion: d.specVersion,
              runStartedAt: run.startedAt,
              partial: run.status === 'partial',
            },
          );
      } else if (handlers[d.schema]) result = { ...result, ...handlers[d.schema](d) };
      else throw Error('该输出格式尚不支持采纳');
    }
    d.status = p.decision === 'accept' ? 'accepted' : 'rejected';
    d.decidedAt = new Date().toISOString();
    service.s.reviews.push({
      id: id(),
      targetId: d.id,
      targetVersion: d.specVersion,
      decision: p.decision,
      token: `delivery:${d.id}:${d.specVersion}`,
      result: structuredClone(result),
      createdAt: d.decidedAt,
    });
    const bot = service.s.bots.find((x) => x.id === d.botId);
    if (bot) {
      const key = p.decision === 'accept' ? 'accepted' : 'rejected';
      bot.stats = { ...bot.stats, [key]: (bot.stats?.[key] || 0) + 1 };
    }
    return result;
  });
}
module.exports = { decide, atomic };
