const HOUR = 3600000;
function taskWindow(
  now = new Date(),
  schedule = { type: 'daily', at: '08:00', graceMinutes: 240 },
  sinceHours = 24,
  legacy = false,
) {
  const shifted = new Date(Number(now) + 8 * HOUR);
  const today = shifted.toISOString().slice(0, 10);
  const end = Date.parse(`${today}T00:00:00+08:00`);
  const [hour, minute] = schedule.at.split(':').map(Number);
  const elapsed = shifted.getUTCHours() * 60 + shifted.getUTCMinutes() - hour * 60 - minute;
  const weekday = shifted.getUTCDay() || 7;
  return {
    today,
    date: new Date(end - 16 * HOUR).toISOString().slice(0, 10),
    searchAfter: new Date(end - (sinceHours + 16) * HOUR).toISOString().slice(0, 10),
    start: end - sinceHours * HOUR,
    end,
    slot: `${today}@${schedule.at}`,
    due:
      schedule.type !== 'manual' &&
      elapsed >= 0 &&
      (legacy || elapsed <= schedule.graceMinutes) &&
      (schedule.type !== 'weekly' || schedule.days.includes(weekday)),
  };
}
module.exports = { taskWindow };
