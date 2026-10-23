const test = require('node:test');
const assert = require('node:assert/strict');
const { Service } = require('../desktop/service.cjs');
const { freshState } = require('../desktop/core.cjs');
function fixture() {
  let saves = 0,
    notifications = 0,
    saved;
  const store = {
    state: freshState(),
    save() {
      saves++;
      saved = structuredClone(this.state);
    },
    view() {
      return { state: this.state };
    },
  };
  const svc = new Service(store, {}, () => notifications++);
  return { svc, store, counts: () => ({ saves, notifications, saved }) };
}
test('20次进度更新合并保存，flush立即持久化并清理计时器', async () => {
  const { svc, counts } = fixture();
  const initial = counts().saves;
  for (let i = 0; i < 20; i++) {
    svc.s.newsMeta.stage = i;
    svc.progressChanged();
  }
  assert.equal(counts().saves, initial);
  await new Promise((resolve) => setTimeout(resolve, 450));
  assert.equal(counts().saves, initial + 1);
  assert.equal(counts().notifications, 1);
  assert.equal(counts().saved.newsMeta.stage, 19);
  svc.progressChanged();
  svc.flush();
  assert.equal(counts().saves, initial + 2);
  assert.equal(svc.progressTimer, null);
});
test('用户业务改动20次均立即保存，并吸收待保存进度', async () => {
  const { svc, counts } = fixture();
  const initial = counts().saves;
  svc.progressChanged();
  for (let i = 0; i < 20; i++) {
    await svc.action('profile.save', { name: `本人${i}` });
    assert.equal(counts().saved.profile.name, `本人${i}`);
  }
  assert.equal(counts().saves, initial + 20);
  assert.equal(svc.progressTimer, null);
  svc.flush();
  assert.equal(counts().saves, initial + 20);
});
