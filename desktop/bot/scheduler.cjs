function legacyOwner(state) {
  return state.bots.find((bot) => bot.legacySource === 'morning-news' && bot.takeoverAt);
}
function eligible(bot) {
  return (
    ['active', 'probation'].includes(bot.status) &&
    ['read', 'propose'].includes(bot.permissions) &&
    !bot.restoreNeedsApproval
  );
}
function freshBalance(org, now = Date.now()) {
  const at = Date.parse(org.realBalanceAt);
  return typeof org.realBalance === 'number' &&
    Number.isFinite(org.realBalance) &&
    org.realBalance >= 0 &&
    Number.isFinite(at) &&
    now >= at &&
    now - at < 86400000 &&
    !org.realBalanceError
    ? org.realBalance
    : null;
}
class Scheduler {
  constructor({ getService, storageBusy = () => false, now = () => new Date() }) {
    Object.assign(this, { getService, storageBusy, now });
  }
  async tick() {
    if (this.storageBusy()) return;
    const svc = this.getService();
    const balance = freshBalance(svc.s.org, Number(this.now()));
    if (balance !== null && balance < 3) return;
    const work = [];
    if (!legacyOwner(svc.s) && svc.s.settings.morningNewsEnabled)
      work.push(Promise.resolve().then(() => svc.morningNews.tick()));
    for (const bot of svc.s.bots.filter(eligible))
      if (bot.permissions === 'propose')
        work.push(Promise.resolve().then(() => svc.botController(bot.id).tick()));
    if (svc.s.org.secretary?.enabled)
      work.push(
        Promise.resolve().then(() => require('../office/secretary.cjs').tick(svc, this.now())),
      );
    return Promise.allSettled(work);
  }
}
module.exports = { Scheduler, legacyOwner, eligible, freshBalance };
