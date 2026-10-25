const { Scheduler, legacyOwner, eligible } = require('./bot/scheduler.cjs');
const path = require('node:path');
function backgroundState(state) {
  const count = state.bots.filter(eligible).length + (state.org.secretary?.enabled ? 1 : 0);
  const legacy = !legacyOwner(state) && state.settings.morningNewsEnabled;
  return { count, legacy, enabled: count > 0 || legacy, page: count ? 'inbox' : 'morning' };
}

class MorningRuntime {
  constructor(electron, { getService, getWindow, storageBusy, send, testMode = false }) {
    Object.assign(this, { electron, getService, getWindow, storageBusy, send, testMode });
    this.tray = null;
    this.notification = null;
    this.quitting = false;
    this.onResume = () => this.tick();
    this.startupError = '';
    this.scheduler = new Scheduler({ getService, storageBusy });
    this.started = false;
    this.onTrayOpen = () => this.show(backgroundState(this.getService().s).page);
    this.onClose = (event) => {
      if (!this.quitting && this.tray) {
        event.preventDefault();
        this.getWindow().hide();
      }
    };
  }
  show(page = 'morning') {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    this.send({ type: 'navigate', page });
  }
  sync() {
    if (this.testMode) return;
    const { app, Tray, Menu } = this.electron;
    const state = this.getService().s;
    const settings = state.settings;
    const { count, enabled } = backgroundState(state);
    if (enabled && !this.tray) {
      this.tray = new Tray(path.join(__dirname, 'assets/icon.ico'));
      this.tray.on('double-click', this.onTrayOpen);
    } else if (!enabled && this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
    if (this.tray) {
      this.tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: count ? '查看员工产出' : '查看昨日晨报', click: this.onTrayOpen },
          { label: '打开个人助手', click: () => this.show('today') },
          { type: 'separator' },
          { label: '退出（停止自动任务）', click: () => app.quit() },
        ]),
      );
      this.tray.setToolTip(
        count ? `个人助手 · ${count} 位员工在编` : '个人助手 · 每天08:00生成昨日晨报',
      );
    }
    this.startupError = '';
    if (app.isPackaged && process.platform === 'win32') {
      try {
        app.setLoginItemSettings({
          openAtLogin: !!(enabled && settings.morningNewsAutoStart),
          path: process.execPath,
          args: ['--background'],
        });
      } catch (e) {
        this.startupError = String(e.message).slice(0, 300);
      }
    }
  }
  info() {
    const { app, Notification } = this.electron;
    let loginEnabled = false;
    if (!this.testMode && app.isPackaged && process.platform === 'win32') {
      try {
        const login = app.getLoginItemSettings({ path: process.execPath, args: ['--background'] });
        loginEnabled = !!(login.openAtLogin && login.executableWillLaunchAtLogin);
      } catch {}
    }
    return {
      notificationsSupported: Notification.isSupported(),
      loginAvailable: app.isPackaged && process.platform === 'win32',
      loginEnabled,
      startupError: this.startupError,
    };
  }
  start() {
    if (this.testMode || this.started) return;
    this.started = true;
    this.quitting = false;
    this.sync();
    this.boundWindow = this.getWindow();
    this.boundWindow.on('close', this.onClose);
    this.electron.powerMonitor.on('resume', this.onResume);
    this.timer = setInterval(() => this.tick(), 30000);
    this.timer.unref();
    this.tick();
  }
  tick() {
    if (this.quitting || this.storageBusy()) return;
    return this.scheduler.tick().catch((e) => {
      this.getService().s.newsMeta.morningSchedulerError = String(e.message).slice(0, 300);
      this.getService().changed();
    });
  }
  push(message) {
    if (this.testMode) return;
    if (message.type === 'delivery-ready') {
      const { Notification } = this.electron;
      if (!Notification.isSupported()) return;
      try {
        const notice = new Notification({
          title: '员工产出已送达',
          body: '点击查看依据，并决定是否采纳。',
        });
        this.notification = notice;
        notice.on('click', () => this.show('inbox'));
        notice.show();
      } catch {
        /* Output is already persisted; notification is best effort. */
      }
      return;
    }
    const svc = this.getService();
    const record = (status) => {
      if (svc.s.newsMeta.morningReport?.date !== message.date) return;
      svc.s.newsMeta.morningNotification = status;
      svc.changed();
    };
    const { Notification } = this.electron;
    if (!Notification.isSupported()) return record('unsupported');
    try {
      const notice = new Notification({
        title: `${message.date} 昨日新闻晨报`,
        body: message.count
          ? `已整理 ${message.count} 条新闻，点击查看摘要、来源和原文。`
          : '本轮未找到足够材料生成昨日晨报，点击查看搜索结果说明。',
        icon: path.join(__dirname, 'assets/icon.png'),
      });
      this.notification = notice;
      notice.on('show', () => record('shown'));
      notice.on('failed', (_event, error) => record(`failed: ${String(error).slice(0, 200)}`));
      notice.on('click', () => this.show());
      notice.show();
    } catch (e) {
      record(`failed: ${String(e.message).slice(0, 200)}`);
    }
  }
  stop() {
    this.quitting = true;
    this.started = false;
    this.boundWindow?.removeListener('close', this.onClose);
    this.boundWindow = null;
    clearInterval(this.timer);
    this.timer = null;
    this.electron.powerMonitor.removeListener('resume', this.onResume);
    this.tray?.destroy();
    this.tray = null;
  }
}

module.exports = { MorningRuntime, backgroundState };
