const { id } = require('../core.cjs');
const { currentExecution } = require('./context.cjs');
function record(service, action, outcome) {
  const ctx = currentExecution() || { actor: 'boss' };
  // No parameters, prompt, response, error text or credentials are persisted.
  const name = /^[a-z][a-z0-9.]{0,63}$/.test(action || '') ? action : 'invalid.action';
  const entry = {
    id: id(),
    actor: ctx.actor || 'boss',
    botId: ctx.botId || '',
    runId: ctx.runId || '',
    action: name,
    outcome,
    at: new Date().toISOString(),
  };
  service.s.audit.push(entry);
  return entry;
}
module.exports = { record };
