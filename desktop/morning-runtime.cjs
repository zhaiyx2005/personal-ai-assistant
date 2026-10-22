const path = require('node:path');

class MorningRuntime {
  constructor(electron, { getService, getWindow, storageBusy, send, testMode = false }) {
    Object.assign(this, { electron, getService, getWindow, storageBusy, send, testMode });
    this.tray = null;
    this.notification = null;
    this.quitting = false;
    this.onResume = () => this.tick();
    this.startupError = '';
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
    const settings = this.getService().s.settings;
    if (settings.morningNewsEnabled && !this.tray) {
      this.tray = new Tray(path.join(__dirname, 'assets/icon.ico'));
      this.tray.setToolTip('个人助手 · 每天08:00生成昨日晨报');
      this.tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: '查看昨日晨报', click: () => this.show() },
          { label: '打开个人助手', click: () => this.show('today') },
          { type: 'separator' },
          { label: '退出（停止自动晨报）', click: () => app.quit() },
        ]),
      );
      this.tray.on('double-click', () => this.show());
    } else if (!settings.morningNewsEnabled && this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
    this.startupError = '';
    if (app.isPackaged && process.platform === 'win32') {
      try {
        app.setLoginItemSettings({
          openAtLogin: !!(settings.morningNewsEnabled && settings.morningNewsAutoStart),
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
    if (this.testMode) return;
    this.sync();
    this.getWindow().on('close', (event) => {
      if (!this.quitting && this.tray) {
        event.preventDefault();
        this.getWindow().hide();
      }
    });
    this.electron.powerMonitor.on('resume', this.onResume);
    this.timer = setInterval(() => this.tick(), 30000);
    this.timer.unref();
    this.tick();
  }
  tick() {
    if (this.quitting || this.storageBusy()) return;
    this.getService()
      .morningNews.tick()
      .catch((e) => {
        this.getService().s.newsMeta.morningSchedulerError = String(e.message).slice(0, 300);
        this.getService().changed();
      });
  }
  push(message) {
    if (this.testMode) return;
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
    clearInterval(this.timer);
    this.electron.powerMonitor.removeListener('resume', this.onResume);
    this.tray?.destroy();
    this.tray = null;
  }
}

module.exports = { MorningRuntime };
