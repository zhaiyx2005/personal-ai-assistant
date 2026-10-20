export const TASK_QUADRANTS = [
  { key: 'important-later', label: '重要不紧急', hint: '持续推进', important: true, urgent: false },
  { key: 'important-now', label: '重要且紧急', hint: '优先完成', important: true, urgent: true },
  {
    key: 'optional-later',
    label: '不紧急不重要',
    hint: '留给以后',
    important: false,
    urgent: false,
  },
  { key: 'optional-now', label: '紧急不重要', hint: '集中处理', important: false, urgent: true },
];

// A full turn represents the budget, or the entire scheduled day when it is over budget.
// Completing a task does not free its time: the day's planned allocation stays visible.
export function timeAllocation(tasks, budget) {
  const safeBudget = Number.isFinite(budget) && budget > 0 ? budget : 0;
  const rows = tasks.filter((t) => Number.isFinite(t.minutes) && t.minutes > 0);
  const scheduled = rows.reduce((sum, t) => sum + t.minutes, 0);
  const scale = Math.max(safeBudget, scheduled, 1);
  let cursor = -90;
  const segments = rows.map((task) => {
    const start = cursor;
    const sweep = (task.minutes / scale) * 360;
    cursor += sweep;
    return { task, start, sweep, end: cursor };
  });
  return {
    scheduled,
    budget: safeBudget,
    remaining: safeBudget - scheduled,
    completed: rows.filter((t) => t.status === 'done').reduce((sum, t) => sum + t.minutes, 0),
    scale,
    segments,
    budgetAngle: (safeBudget / scale) * 360 - 90,
    endAngle: cursor,
  };
}

export function orbitPoint(angle, radius = 98) {
  const radians = (angle * Math.PI) / 180;
  return { x: 160 + radius * Math.cos(radians), y: 133 + radius * Math.sin(radians) };
}

export function orbitArc(start, sweep) {
  const gap = Math.min(1.2, sweep * 0.12);
  const from = orbitPoint(start + gap / 2);
  const to = orbitPoint(start + sweep - gap / 2);
  return `M ${from.x} ${from.y} A 98 98 0 ${sweep - gap > 180 ? 1 : 0} 1 ${to.x} ${to.y}`;
}

export const hoursLabel = (minutes) => Number((minutes / 60).toFixed(1)).toLocaleString('zh-CN');
