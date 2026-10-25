const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { freshState } = require('../desktop/core.cjs');
const { MorningRuntime } = require('../desktop/morning-runtime.cjs');
function fixture(t, { packaged = false } = {}) {
  const state = freshState(),
    messages = [],
    login = [];
  const window = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    isMinimized: () => false,
    show() {},
    focus() {},
    hide() {},
  });
  class Tray extends EventEmitter {
    setToolTip(text) {
      this.tooltip = text;
    }
    setContextMenu(menu) {
      this.menu = menu;
    }
    destroy() {
      this.destroyed = true;
    }
  }
  const app = {
    isPackaged: packaged,
    quit() {},
    setLoginItemSettings(value) {
      login.push(value);
    },
    getLoginItemSettings() {
      return { openAtLogin: true, executableWillLaunchAtLogin: true };
    },
  };
  const electron = {
    app,
    Tray,
    Menu: { buildFromTemplate: (items) => items },
    Notification: { isSupported: () => true },
    powerMonitor: new EventEmitter(),
  };
  const svc = { s: state, morningNews: { tick: async () => {} }, changed() {} };
  const runtime = new MorningRuntime(electron, {
    getService: () => svc,
    getWindow: () => window,
    storageBusy: () => true,
    send: (m) => messages.push(m),
  });
  t.after(() => runtime.stop());
  return { state, messages, login, window, electron, runtime, svc };
}
test('托盘接管后菜单和双击使用当前入口，不保留创建时的旧晨报', (t) => {
  const f = fixture(t);
  f.runtime.sync();
  const tray = f.runtime.tray;
  tray.menu[0].click();
  assert.equal(f.messages.at(-1).page, 'morning');
  f.state.bots = [
    {
      id: 'a',
      status: 'active',
      permissions: 'propose',
      legacySource: 'morning-news',
      takeoverAt: 'signed',
    },
  ];
  f.runtime.sync();
  assert.equal(f.runtime.tray, tray);
  assert.equal(tray.menu[0].label, '查看员工产出');
  tray.menu[0].click();
  assert.equal(f.messages.at(-1).page, 'inbox');
  tray.emit('double-click');
  assert.equal(f.messages.at(-1).page, 'inbox');
});
test('运行时重复start不叠加timer/监听器，stop清理close并允许重新启动', (t) => {
  const f = fixture(t);
  f.runtime.start();
  const timer = f.runtime.timer;
  f.runtime.start();
  assert.equal(f.runtime.timer, timer);
  assert.equal(f.electron.powerMonitor.listenerCount('resume'), 1);
  assert.equal(f.window.listenerCount('close'), 1);
  f.runtime.stop();
  assert.equal(f.window.listenerCount('close'), 0);
  assert.equal(f.electron.powerMonitor.listenerCount('resume'), 0);
  f.runtime.start();
  assert.equal(f.runtime.quitting, false);
  assert.equal(f.window.listenerCount('close'), 1);
  assert.equal(f.electron.powerMonitor.listenerCount('resume'), 1);
});
test('恢复为未签权员工会撤销托盘和自启，秘书重新开启后使用收件箱', (t) => {
  const f = fixture(t, { packaged: true });
  f.runtime.sync();
  assert(f.runtime.tray);
  f.state.settings.morningNewsEnabled = false;
  f.state.bots = [
    { id: 'a', status: 'paused', permissions: 'propose', restoreNeedsApproval: true },
  ];
  f.runtime.sync();
  assert.equal(f.runtime.tray, null);
  if (process.platform === 'win32') assert.equal(f.login.at(-1).openAtLogin, false);
  f.state.org.secretary.enabled = true;
  f.runtime.sync();
  assert(f.runtime.tray);
  f.runtime.tray.menu[0].click();
  assert.equal(f.messages.at(-1).page, 'inbox');
});
