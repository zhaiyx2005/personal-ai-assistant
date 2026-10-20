const test = require('node:test');
const assert = require('node:assert/strict');
const geometry = import('../src/timeAllocation.mjs');

test('six-hour day preserves planned time after completing tasks', async () => {
  const { timeAllocation } = await geometry;
  const tasks = [90, 60, 60, 30, 30, 30].map((minutes, i) => ({
    id: String(i),
    minutes,
    status: i === 0 ? 'done' : 'planned',
  }));
  const result = timeAllocation(tasks, 360);
  assert.equal(result.scheduled, 300);
  assert.equal(result.remaining, 60);
  assert.equal(result.completed, 90);
  assert.equal(
    result.segments.reduce((sum, s) => sum + s.sweep, 0),
    300,
  );
  assert.equal(result.endAngle, 210);
});

test('over-budget day fits all tasks in one turn and retains the budget boundary', async () => {
  const { timeAllocation } = await geometry;
  const result = timeAllocation([{ minutes: 300 }, { minutes: 180 }], 360);
  assert.equal(result.scheduled, 480);
  assert.equal(result.remaining, -120);
  assert.equal(
    result.segments.reduce((sum, s) => sum + s.sweep, 0),
    360,
  );
  assert.equal(result.budgetAngle, 180);
});

test('empty day has no phantom progress and tiny task arcs remain valid', async () => {
  const { timeAllocation, orbitArc } = await geometry;
  const empty = timeAllocation([], 360);
  assert.equal(empty.segments.length, 0);
  assert.equal(empty.remaining, 360);
  assert.equal(empty.completed, 0);
  for (const task of [{ minutes: 1 }, { minutes: 1440 }]) {
    const result = timeAllocation([task], 360);
    const segment = result.segments[0];
    assert.ok(segment.sweep > 0 && segment.sweep <= 360);
    assert.ok(!/NaN|Infinity/.test(orbitArc(segment.start, segment.sweep)));
  }
});

test('coordinate axes increase urgency to the right and importance upward', async () => {
  const { TASK_QUADRANTS } = await geometry;
  assert.deepEqual(
    TASK_QUADRANTS.map(({ important, urgent }) => [important, urgent]),
    [
      [true, false],
      [true, true],
      [false, false],
      [false, true],
    ],
  );
});
