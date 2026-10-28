function reportDate(report) {
  const value = report?.date;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const at = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value ? value : '';
}
const stamp = (value) => (Number.isFinite(Date.parse(value)) ? Date.parse(value) : 0);
function rank(state, report) {
  const delivery = state.deliveries.find((d) => d.id === report.deliveryId);
  const run = state.runs.find((r) => r.id === delivery?.runId);
  return {
    date: reportDate(report),
    botId: report.botId || delivery?.botId || '',
    version: report.specVersion || delivery?.specVersion || 0,
    start: stamp(report.runStartedAt || run?.startedAt || report.createdAt),
    created: stamp(report.createdAt),
    id: String(report.deliveryId || ''),
  };
}
function chooseReport(state, current, candidate) {
  if (!candidate || typeof candidate !== 'object') return current;
  if (!current || typeof current !== 'object') return candidate;
  const a = rank(state, candidate),
    b = rank(state, current);
  const sameBot = a.botId && a.botId === b.botId;
  for (const key of ['date', ...(sameBot ? ['version'] : []), 'start', 'created', 'id']) {
    if (a[key] > b[key]) return candidate;
    if (a[key] < b[key]) return current;
  }
  return current;
}
module.exports = { chooseReport };
