const { chooseReport } = require('./news-report.cjs');
const financial = new Set(['salary.plan.v1', 'overtime.v1']);
function retainedBudget(current, imported) {
  if (!current) return false;
  return (current.reviews || []).some((review) => {
    const delivery = current.deliveries?.find(
      (d) => d.id === review.targetId && d.specVersion === review.targetVersion,
    );
    const affectsMoney =
      review.decision === 'approve' ||
      (review.decision === 'accept' &&
        (financial.has(delivery?.schema) ||
          review.result?.allocated ||
          review.result?.amount !== undefined));
    return (
      affectsMoney &&
      !(imported.reviews || []).some(
        (r) => r.token === review.token && r.decision === review.decision,
      )
    );
  });
}
function reconcile(state, current, imported) {
  if (!current) return;
  const replace = (key, value, match = (x) => x.id === value.id) => {
    state[key] = [...state[key].filter((x) => !match(x)), structuredClone(value)];
  };
  const terminal = new Set(),
    accepted = new Set(),
    botIds = new Set();
  for (const review of current.reviews || []) {
    if (review.decision === 'approve' && review.result?.botId) botIds.add(review.result.botId);
    if (!['accept', 'reject'].includes(review.decision)) continue;
    const match = (d) => d.id === review.targetId && d.specVersion === review.targetVersion;
    const canonical = current.deliveries?.find(match) || state.deliveries.find(match);
    if (!canonical) continue;
    const delivery = {
      ...canonical,
      status: review.decision === 'accept' ? 'accepted' : 'rejected',
      decidedAt: review.createdAt,
    };
    replace('deliveries', delivery, match);
    terminal.add(delivery.id);
    if (review.decision === 'accept') accepted.add(delivery.id);
    if (delivery.botId) botIds.add(delivery.botId);
    if (
      delivery.schema === 'staff.draft.v1' &&
      review.decision === 'accept' &&
      review.result?.botId
    )
      botIds.add(review.result.botId);
    const run = current.runs?.find((r) => r.id === delivery.runId);
    if (run) replace('runs', run);
  }
  if (retainedBudget(current, imported))
    for (const bot of current.bots || [])
      if (Object.hasOwn(current.org.wallets, `bot:${bot.id}`)) botIds.add(bot.id);
  for (const bot of current.bots || []) if (botIds.has(bot.id)) replace('bots', bot);
  const news = structuredClone((current.news || []).filter((n) => accepted.has(n.deliveryId)));
  const urls = new Set(news.map((n) => n.url));
  state.news = [
    ...news,
    ...state.news.filter((n) => !terminal.has(n.deliveryId) && !urls.has(n.url)),
  ];
  const report = current.newsMeta?.morningReport;
  state.newsMeta.morningReport = structuredClone(
    chooseReport(state, state.newsMeta.morningReport, report),
  );
}
module.exports = { retainedBudget, reconcile };
