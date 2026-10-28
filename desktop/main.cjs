const { retainedBudget } = require('./office/restore.cjs');
const { assertAction, fromRenderer } = require('./contracts.cjs');
const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
  safeStorage,
  session,
  protocol,
  net,
  nativeImage,
  Notification,
  Tray,
  Menu,
  powerMonitor,
} = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const crypto = require('node:crypto');
const { Store } = require('./store.cjs');
const { AI } = require('./ai.cjs');
const { Service } = require('./service.cjs');
const { MorningRuntime, backgroundState } = require('./morning-runtime.cjs');
const { Media } = require('./media.cjs');
const { day, id, publicUrl, safeRestore } = require('./core.cjs');
const { readDocument, scanProject } = require('./files.cjs');
const {
  configuredDataDirectory,
  validateDestination,
  copyDataDirectory,
  saveDataDirectory,
  relocateLearningFiles,
} = require('./storage.cjs');
protocol.registerSchemesAsPrivileged([
  { scheme: 'assistant', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
if (process.env.ASSISTANT_DATA_DIR)
  app.setPath('userData', path.resolve(process.env.ASSISTANT_DATA_DIR));
const configurationRoot = app.getPath('userData');
let win,
  store,
  service,
  key = '',
  media,
  morningRuntime;
let storageBusy = false,
  activeActions = 0,
  storageChoice = null;
const browsers = new Map();
const notify = (m) => {
  if (win && !win.isDestroyed()) win.webContents.send('assistant:changed', m);
  if (m.type === 'morning-ready' || m.type === 'delivery-ready') morningRuntime?.push(m);
};
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
const sourceSession = (source) =>
  session.fromPartition(`persist:source-${source.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 70)}`);
function harden(ses) {
  ses.setPermissionRequestHandler((_, permission, callback) => callback(false));
  ses.on('will-download', (event) => event.preventDefault());
}
async function cookiesFor(url) {
  const host = new URL(url).hostname;
  const source = store.state.sources.find(
    (s) => s.domain && (host === s.domain || host.endsWith('.' + s.domain)),
  );
  if (!source) return '';
  const cookies = await sourceSession(source).cookies.get({ url });
  return (
    '# Netscape HTTP Cookie File\n' +
    cookies
      .map(
        (c) =>
          `${c.domain}\t${c.domain.startsWith('.') ? 'TRUE' : 'FALSE'}\t${c.path}\t${c.secure ? 'TRUE' : 'FALSE'}\t${Math.floor(c.expirationDate || Date.now() / 1000 + 3600)}\t${c.name}\t${c.value}`,
      )
      .join('\n')
  );
}
function getSource(sourceId) {
  const s = store.state.sources.find((x) => x.id === sourceId);
  if (!s) throw Error('来源不存在');
  return s;
}
async function loginSource(sourceId) {
  const source = getSource(sourceId);
  const url = publicUrl(source.url || `https://${source.domain}`);
  let browser = browsers.get(sourceId);
  if (browser && !browser.isDestroyed()) {
    browser.show();
    return { ok: true };
  }
  const ses = sourceSession(source);
  harden(ses);
  browser = new BrowserWindow({
    width: 1140,
    height: 820,
    title: `${source.name} · 登录与浏览`,
    autoHideMenuBar: true,
    webPreferences: {
      session: ses,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });
  browsers.set(sourceId, browser);
  browser.webContents.setWindowOpenHandler(({ url }) => {
    try {
      browser.loadURL(publicUrl(url));
    } catch {}
    return { action: 'deny' };
  });
  browser.webContents.on('will-navigate', (e, url) => {
    try {
      publicUrl(url);
    } catch {
      e.preventDefault();
    }
  });
  await browser.loadURL(url);
  return { ok: true };
}
async function captureSource(sourceId) {
  const source = getSource(sourceId),
    browser = browsers.get(sourceId);
  if (!browser || browser.isDestroyed()) throw Error('请先打开来源窗口并进入要保存的页面');
  const url = publicUrl(browser.webContents.getURL());
  const value = await browser.webContents.executeJavaScript(
    `({title:document.title,body:(document.querySelector('article')||document.querySelector('main')||document.body).innerText.slice(0,50000)})`,
  );
  const entry = {
    id: id(),
    sourceId,
    source: source.name,
    url,
    title: String(value.title).slice(0, 300),
    body: String(value.body).slice(0, 50000),
    basis: '已登录页面可见文字，视频音画未读取',
    status: 'read',
    isVideo: /bilibili.com\/video|douyin.com\/video/.test(url),
    category: source.category,
    fetchedAt: new Date().toISOString(),
    saved: false,
  };
  if (entry.isVideo) {
    entry.preview = entry.body.slice(0, 3000);
    entry.body = '';
    entry.status = 'link';
    entry.basis = '仅页面元数据，视频内容待分析';
  }
  store.state.contents.unshift(entry);
  return service.changed();
}
async function installMedia() {
  const target = path.join(store.folder, 'tools');
  await fsp.mkdir(target, { recursive: true });
  const base = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';
  const sums = await fetch(base + 'SHA2-256SUMS', { signal: AbortSignal.timeout(30000) });
  if (!sums.ok) throw Error('无法获取媒体组件校验文件');
  const text = await sums.text();
  const expected = text
    .split('\n')
    .find((x) => /\s+\*?yt-dlp\.exe\r?$/.test(x))
    ?.split(/\s+/)[0];
  if (!/^[a-f0-9]{64}$/i.test(expected || '')) throw Error('校验文件中没有有效的Windows组件校验值');
  const r = await fetch(base + 'yt-dlp.exe', { signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw Error('媒体组件下载失败');
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.length > 80_000_000) throw Error('媒体组件大小异常');
  const actual = crypto.createHash('sha256').update(bytes).digest('hex');
  if (actual !== expected) throw Error('媒体组件校验失败，未安装');
  await fsp.writeFile(path.join(target, 'yt-dlp.exe'), bytes);
  return { ok: true, hash: actual };
}
async function desktopAction(name, p) {
  assertAction(name, p);
  switch (name) {
    case 'system.info':
      return {
        keyConfigured: !!key,
        mediaInstalled:
          fs.existsSync(path.join(store.folder, 'tools', 'yt-dlp.exe')) ||
          fs.existsSync(path.join(media.vendor, 'yt-dlp.exe')),
        dataDir: store.folder,
        profileDir: configurationRoot,
        version: app.getVersion(),
        platform: process.platform,
        background: process.argv.includes('--background'),
        morning: morningRuntime?.info(),
      };
    case 'settings.save': {
      const result = await service.action(name, p);
      morningRuntime?.sync();
      return result;
    }
    case 'storage.choose': {
      if (service.controllers.size) throw Error('请先完成或取消正在运行的更新，再更改存储位置。');
      const chosen = await dialog.showOpenDialog(win, {
        title: '选择存放数据的空文件夹',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (chosen.canceled) return null;
      const destination = await validateDestination(store.folder, chosen.filePaths[0]);
      storageChoice = { path: destination, token: crypto.randomBytes(24).toString('hex') };
      return storageChoice;
    }
    case 'storage.relocate': {
      if (!storageChoice || p.token !== storageChoice.token || p.path !== storageChoice.path)
        throw Error('请先选择新的数据目录。');
      if (service.controllers.size || activeActions > 1)
        throw Error('还有更新或文件处理正在运行，请结束后再迁移。');
      storageBusy = true;
      let nextStore;
      try {
        service.flush();
        store.save();
        const copied = await copyDataDirectory(store.folder, storageChoice.path);
        nextStore = await Store.open(copied.directory);
        relocateLearningFiles(nextStore.state, store.folder, copied.directory);
        const next = servicesFor(nextStore);
        await next.media.cleanup();
        await saveDataDirectory(configurationRoot, copied.directory);
        const previous = store;
        store = nextStore;
        media = next.media;
        service = next.service;
        storageChoice = null;
        try {
          previous.db.close();
        } catch {}
        notify({ type: 'state' });
        return { dataDir: store.folder, copiedFiles: copied.files };
      } catch (e) {
        if (nextStore && nextStore !== store)
          try {
            nextStore.db.close();
          } catch {}
        throw Error(`未切换数据目录，原目录继续使用。${e.message} 目标目录可能保留已复制文件。`, {
          cause: e,
        });
      } finally {
        storageBusy = false;
      }
    }
    case 'storage.open': {
      const error = await shell.openPath(store.folder);
      if (error) throw Error(error);
      return { ok: true };
    }
    case 'key.save': {
      const value = String(p.key || '').trim();
      if (value && !/^sk-[\w-]{10,300}$/.test(value)) throw Error('API Key格式不正确');
      if (value && !safeStorage.isEncryptionAvailable())
        throw Error('Windows加密不可用，未保存密钥');
      const file = path.join(store.folder, 'api-key.bin');
      if (value) fs.writeFileSync(file, safeStorage.encryptString(value));
      else if (fs.existsSync(file)) fs.unlinkSync(file);
      key = value;
      service.balanceLedger.invalidate();
      return { keyConfigured: !!key };
    }
    case 'key.test': {
      await service.ai.json('API连接测试', '返回JSON {"ok":true}。', { maxTokens: 20 });
      return { ok: true };
    }
    case 'external.open':
      await shell.openExternal(publicUrl(p.url));
      return { ok: true };
    case 'source.login':
      return loginSource(p.id);
    case 'source.capture':
      return captureSource(p.id);
    case 'media.install':
      return installMedia();
    case 'media.transcribe':
      return media.voice(p.bytes);
    case 'file.document': {
      const result = await dialog.showOpenDialog(win, {
        title: '选择简历或字幕文档',
        properties: ['openFile'],
        filters: [
          { name: '可读取文档', extensions: ['pdf', 'docx', 'txt', 'md', 'srt', 'vtt', 'json'] },
        ],
      });
      if (result.canceled) return null;
      const doc = await readDocument(result.filePaths[0]);
      if (p.kind === 'subtitle') return doc;
      const resume = {
        id: id(),
        ...doc,
        version: String(p.version || `v${store.state.resumes.length + 1}`).slice(0, 40),
        createdAt: new Date().toISOString(),
      };
      store.state.resumes.push(resume);
      service.changed();
      return resume;
    }
    case 'file.project': {
      const result = await dialog.showOpenDialog(win, {
        title: '选择只读分析的项目目录',
        properties: ['openDirectory'],
      });
      if (result.canceled) return null;
      const project = { id: id(), ...(await scanProject(result.filePaths[0])) };
      store.state.projects.push(project);
      service.changed();
      return project;
    }
    case 'file.screenshot': {
      const result = await dialog.showOpenDialog(win, {
        title: '选择招聘通知截图',
        properties: ['openFile'],
        filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      });
      if (result.canceled) return null;
      const file = result.filePaths[0];
      if (fs.statSync(file).size > 15_000_000) throw Error('图片超过15MB');
      let img = nativeImage.createFromPath(file);
      if (img.isEmpty()) throw Error('图片无法读取');
      const size = img.getSize();
      if (size.width > 1280 || size.height > 1280) {
        const ratio = Math.min(1280 / size.width, 1280 / size.height);
        img = img.resize({
          width: Math.max(1, Math.round(size.width * ratio)),
          height: Math.max(1, Math.round(size.height * ratio)),
        });
      }
      return {
        name: path.basename(file),
        image: `data:image/jpeg;base64,${img.toJPEG(78).toString('base64')}`,
      };
    }
    case 'file.textbook': {
      const result = await dialog.showOpenDialog(win, {
        title: '选择教材、讲义或习题文件',
        properties: ['openFile'],
        filters: [{ name: '可读取文档', extensions: ['pdf', 'docx', 'txt', 'md'] }],
      });
      if (result.canceled) return null;
      const doc = await readDocument(result.filePaths[0], {
        limit: 300000,
        maxBytes: 60_000_000,
      });
      const subject = service.requireLearn(p.subjectId);
      const material = await service.addMaterial(subject, {
        name: doc.name,
        text: doc.text,
        kind: '文件',
        license: '本地文件',
      });
      service.changed();
      return { material: { id: material.id, name: material.name, chars: material.chars } };
    }
    case 'learn.pdf': {
      const subject = service.requireLearn(p.subjectId);
      const lesson = subject.lessons.find((x) => x.id === p.lessonId);
      if (!lesson) throw Error('课程不存在');
      if (!lesson.files?.htmlCompact || !lesson.files?.htmlLoose) {
        await service.writeLessonFiles(subject, lesson);
        service.changed();
      }
      const render = async (source, target) => {
        const printer = new BrowserWindow({
          show: false,
          webPreferences: { sandbox: true, contextIsolation: true, javascript: false },
        });
        try {
          service.learningPath(source);
          service.learningPath(target);
          await printer.loadFile(source);
          const pdf = await printer.webContents.printToPDF({
            printBackground: true,
            preferCSSPageSize: true,
          });
          fs.writeFileSync(target, pdf);
          return target;
        } finally {
          printer.destroy();
        }
      };
      lesson.files.pdfCompact = await render(
        lesson.files.htmlCompact,
        path.join(lesson.files.dir, `${lesson.code}-紧凑版.pdf`),
      );
      lesson.files.pdfLoose = await render(
        lesson.files.htmlLoose,
        path.join(lesson.files.dir, `${lesson.code}-宽松版.pdf`),
      );
      service.changed();
      return lesson.files;
    }
    case 'learn.openFolder': {
      const subject = service.requireLearn(p.subjectId);
      const dir = service.learnDir(subject);
      const error = await shell.openPath(dir);
      if (error) throw Error(error);
      return { ok: true, dir };
    }
    case 'learn.openFile': {
      const target = service.learningPath(path.resolve(String(p.path || '')));
      if (!fs.existsSync(target)) throw Error('文件不存在，可能需要重新生成');
      const error = await shell.openPath(target);
      if (error) throw Error(error);
      return { ok: true };
    }
    case 'data.export': {
      service.flush();
      const r = await dialog.showSaveDialog(win, {
        title: '导出本地数据备份（不含密钥和登录信息）',
        defaultPath: `个人助手备份-${day()}.json`,
        filters: [{ name: 'JSON备份', extensions: ['json'] }],
      });
      if (r.canceled) return null;
      fs.writeFileSync(
        r.filePath,
        JSON.stringify({ ...store.state, exportedAt: new Date().toISOString() }, null, 2),
        'utf8',
      );
      return { ok: true };
    }
    case 'data.import': {
      if (service.controllers.size) throw Error('请先取消正在运行的更新再恢复');
      const r = await dialog.showOpenDialog(win, {
        title: '从备份恢复本地资料',
        properties: ['openFile'],
        filters: [{ name: 'JSON备份', extensions: ['json'] }],
      });
      if (r.canceled) return null;
      const file = r.filePaths[0];
      if (fs.statSync(file).size > 30_000_000) throw Error('备份超过30MB');
      store.syncMonth();
      const originalState = JSON.stringify(store.state);
      const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
      const keepWallets = retainedBudget(store.state, backup);
      const restored = safeRestore(backup, {
        currentState: store.state,
        dataRoot: store.folder,
      });
      const confirm = await dialog.showMessageBox(win, {
        type: 'question',
        buttons: ['取消', '恢复备份'],
        defaultId: 0,
        cancelId: 0,
        message: '恢复将替换当前资料、任务和求职记录。',
        detail: `恢复后月度上限为 ¥${restored.org.budgetTotal.toFixed(2)}，本月已花和预留沿用本机账本。旧月额度将按此配置应用于当前月，不带入旧结转。余额需重新获取，恢复的员工需重新确认后运行。当前数据库保留自动备份，密钥和登录不变。本机已完成审批及其生效记录保留，不重新执行。${keepWallets ? '备份缺少本机后来完成的财政或发薪决定，本次保留当前组织预算及钱包分配。' : '本次使用预览的备份预算配置。'}学习文件绝对路径缓存会清除，课程可在当前目录本地重建。`,
      });
      if (confirm.response !== 1) return null;
      if (
        service.controllers.size ||
        activeActions > 1 ||
        JSON.stringify(store.state) !== originalState
      )
        throw Error('确认期间资料发生变化或有任务运行，请重新选择备份并确认');
      fs.copyFileSync(
        store.file,
        path.join(store.folder, 'before-restore-' + Date.now() + '.sqlite'),
      );
      store.state = restored;
      return service.changed();
    }
    default:
      return service.action(name, p);
  }
}
function servicesFor(targetStore) {
  const ai = new AI(targetStore, () => key);
  const targetMedia = new Media(targetStore, {
    vendor: app.isPackaged
      ? path.join(process.resourcesPath, 'media-tools')
      : path.resolve(__dirname, '../vendor'),
    cookies: cookiesFor,
    notify,
  });
  return { media: targetMedia, service: new Service(targetStore, ai, notify, targetMedia) };
}
app
  .whenReady()
  .then(async () => {
    app.setAppUserModelId('local.personal.assistant');
    if (process.argv.includes('--smoke') && !process.env.ASSISTANT_DATA_DIR)
      throw Error('冒烟测试必须通过 ASSISTANT_DATA_DIR 指定隔离数据目录');
    globalThis.fetch = net.fetch.bind(net);
    store = await Store.open(configuredDataDirectory(configurationRoot));
    if (process.argv.includes('--smoke')) {
      store.state.settings.autoRefresh = false;
      store.state.newsMeta.day = day();
    }
    const keyfile = path.join(store.folder, 'api-key.bin');
    try {
      if (fs.existsSync(keyfile)) key = safeStorage.decryptString(fs.readFileSync(keyfile));
    } catch {
      key = '';
    }
    const services = servicesFor(store);
    media = services.media;
    service = services.service;
    await media.cleanup();
    if (
      process.argv.includes('--background') &&
      !process.argv.includes('--smoke') &&
      !backgroundState(store.state).enabled
    ) {
      app.quit();
      return;
    }
    const root = path.resolve(__dirname, '../dist');
    protocol.handle('assistant', (request) => {
      const relative =
        decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, '') || 'index.html';
      const file = path.resolve(root, relative);
      if (file !== root && !file.startsWith(root + path.sep))
        return new Response('Forbidden', { status: 403 });
      return net.fetch(pathToFileURL(file).href);
    });
    const localSession = session.defaultSession;
    localSession.setPermissionRequestHandler((wc, permission, callback) =>
      callback(permission === 'media' && wc === win?.webContents),
    );
    win = new BrowserWindow({
      show: !process.argv.includes('--smoke') && !process.argv.includes('--background'),
      width: 1512,
      height: 970,
      minWidth: 980,
      minHeight: 680,
      title: '个人助手',
      icon: path.join(__dirname, 'assets/icon.png'),
      backgroundColor: '#111315',
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        backgroundThrottling: !process.argv.includes('--smoke'),
        offscreen: process.argv.includes('--smoke'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e, url) => {
      if (!url.startsWith('assistant://app/')) e.preventDefault();
    });
    ipcMain.handle('assistant:action', async (event, name, payload = {}) => {
      if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame)
        throw Error('不可信的调用来源');
      if (storageBusy) return { ok: false, error: '正在迁移本地数据，请稍候。' };
      activeActions++;
      try {
        const result = await fromRenderer(
          event,
          win.webContents,
          String(name),
          payload,
          desktopAction,
        );
        if (
          [
            'bot.approve',
            'bot.pause',
            'bot.resume',
            'bot.promote',
            'secretary.configure',
            'data.import',
            'storage.relocate',
          ].includes(name)
        )
          morningRuntime?.sync();
        return { ok: true, data: result };
      } catch (e) {
        return { ok: false, error: String(e.message || e).slice(0, 1200) };
      } finally {
        activeActions--;
      }
    });
    if (process.env.ASSISTANT_DEV_URL === 'http://127.0.0.1:5173')
      await win.loadURL(process.env.ASSISTANT_DEV_URL);
    else await win.loadURL('assistant://app/');
    morningRuntime = new MorningRuntime(
      { app, Tray, Menu, Notification, powerMonitor },
      {
        getService: () => service,
        getWindow: () => win,
        storageBusy: () => storageBusy,
        send: notify,
        testMode: process.argv.includes('--smoke'),
      },
    );
    morningRuntime.start();
    notify({ type: 'state' });
    if (process.argv.includes('--smoke')) {
      const folder = path.resolve(store.folder, 'smoke-results');
      fs.mkdirSync(folder, { recursive: true });
      win.webContents.on('render-process-gone', (_e, details) =>
        fs.writeFileSync(path.join(folder, 'renderer-crash.json'), JSON.stringify(details)),
      );
      setTimeout(async () => {
        try {
          const diagnostics = await win.webContents.executeJavaScript(
            `({title:document.title,theme:document.documentElement.dataset.theme,loaded:!!document.querySelector('h1'),text:document.body.innerText.slice(0,1800),width:innerWidth,scrollWidth:document.documentElement.scrollWidth})`,
          );
          fs.writeFileSync(
            path.join(folder, 'renderer.json'),
            JSON.stringify(diagnostics, null, 2),
          );
          if (!diagnostics.loaded) throw Error('桌面界面未完成加载');
          await service.action('settings.save', { theme: 'dark', autoRefresh: false });
          await new Promise((r) => setTimeout(r, 400));
          fs.writeFileSync(
            path.join(folder, 'desktop-dark.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          await service.action('settings.save', { theme: 'light' });
          await new Promise((r) => setTimeout(r, 700));
          fs.writeFileSync(
            path.join(folder, 'desktop-light.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          const jump = async (selector, text) => {
            await win.webContents.executeJavaScript(
              `(() => { const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find((b) => b.textContent.includes(${JSON.stringify(text)})); if (!button) throw Error('找不到冒烟测试导航：' + ${JSON.stringify(text)}); button.click(); })()`,
            );
            await new Promise((r) => setTimeout(r, 500));
            if (await win.webContents.executeJavaScript(`!!document.querySelector('.fatal')`))
              throw Error(`页面渲染失败：${text}`);
          };
          await jump('.sidebar-bottom button', '设置');
          fs.writeFileSync(
            path.join(folder, 'page-settings.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          await jump('.tabs button', '能力自评');
          fs.writeFileSync(
            path.join(folder, 'page-gaps.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          await jump('nav button', '昨日晨报');
          fs.writeFileSync(
            path.join(folder, 'page-morning.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          await jump('.head-actions button', '晨报设置');
          if (
            !(await win.webContents.executeJavaScript(
              `document.body.innerText.includes('08:00 昨日晨报')`,
            ))
          )
            throw Error('晨报设置入口未打开正确的设置页');
          fs.writeFileSync(
            path.join(folder, 'page-morning-settings.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          await jump('nav button', '简报');
          fs.writeFileSync(
            path.join(folder, 'page-brief.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          await jump('nav button', '学习');
          for (const theme of ['dark', 'light']) {
            await service.action('settings.save', { theme });
            for (let attempt = 0; attempt < 30; attempt++) {
              if (
                await win.webContents.executeJavaScript(
                  `document.documentElement.dataset.theme === ${JSON.stringify(theme)}`,
                )
              )
                break;
              if (attempt === 29) throw Error(`学习页未切换到 ${theme} 主题`);
              await new Promise((r) => setTimeout(r, 100));
            }
            await win.webContents.executeJavaScript(`document.fonts.ready.then(() => true)`);
            fs.writeFileSync(
              path.join(folder, `page-learn-${theme}.png`),
              (await win.webContents.capturePage()).toPNG(),
            );
          }
          if (process.argv.includes('--learn-check')) {
            const files = await win.webContents.executeJavaScript(`(async () => {
              const snapshot = await window.assistant.invoke('snapshot');
              if (!snapshot.ok) throw Error(snapshot.error);
              const subject = snapshot.data.state.subjects[0];
              const lesson = subject?.lessons[0];
              if (!lesson) throw Error('学习验收需要预先准备隔离课程样例');
              const result = await window.assistant.invoke('learn.pdf', {subjectId:subject.id,lessonId:lesson.id});
              if (!result.ok) throw Error(result.error);
              return result.data;
            })()`);
            fs.writeFileSync(
              path.join(folder, 'learning-check.json'),
              JSON.stringify(files, null, 2),
            );
            for (const key of ['pdfCompact', 'pdfLoose']) {
              if (!fs.readFileSync(files[key]).subarray(0, 5).equals(Buffer.from('%PDF-')))
                throw Error(`无效的学习 PDF：${key}`);
            }
            for (const [label, name] of [
              ['今日课程', 'lesson'],
              ['知识清单', 'knowledge'],
              ['备考计划', 'plan'],
              ['错题本', 'mistakes'],
              ['教材', 'materials'],
            ]) {
              await jump('.learn-main .tabs button', label);
              if (
                !(await win.webContents.executeJavaScript(
                  `document.querySelector('.learn-main [role="tab"][aria-selected="true"]')?.textContent.includes(${JSON.stringify(label)}) === true`,
                ))
              )
                throw Error(`学习 tab 未选中：${label}`);
              fs.writeFileSync(
                path.join(folder, `page-learn-${name}.png`),
                (await win.webContents.capturePage()).toPNG(),
              );
            }
          }
          await jump('nav button', '今日');
          if (process.argv.includes('--learn-check')) {
            for (const [index, region] of ['国内', '国际', '未分类'].entries()) {
              await jump('.news-tabs button', region);
              if (
                !(await win.webContents.executeJavaScript(
                  `document.querySelector('.news-grid')?.textContent.includes('分类验收${index}') === true`,
                ))
              )
                throw Error(`新闻分类不可见：${region}`);
            }
          }
          if (process.argv.includes('--asr-check')) {
            const started = Date.now();
            const asr = await media.tempJob((dir) =>
              media.transcribe(
                process.env.ASSISTANT_AUDIO_FIXTURE,
                dir,
                AbortSignal.timeout(540000),
                'english',
              ),
            );
            fs.writeFileSync(
              path.join(folder, 'asr.json'),
              JSON.stringify({ seconds: (Date.now() - started) / 1000, ...asr }, null, 2),
            );
            console.log('ASR check passed', asr.text);
          }
          for (const page of ['收件箱', '团队']) {
            await jump('nav button', page);
            fs.writeFileSync(
              path.join(folder, page === '收件箱' ? 'page-inbox.png' : 'page-team.png'),
              (await win.webContents.capturePage()).toPNG(),
            );
          }
          await jump('nav button', '收件箱');
          await jump('.delivery-list button', '隔离验收交付');
          fs.writeFileSync(
            path.join(folder, 'page-inbox-detail.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          for (const title of ['今日', '求职中心', '目标与计划', '面试练习', '团队'])
            await jump('nav button', title);
          await jump('.head-actions button', '手写说明书');
          const fields = await win.webContents.executeJavaScript(
            `document.querySelectorAll('.modal input,.modal select,.modal textarea,.modal button').length`,
          );
          if (fields < 10) throw Error('说明书表单未打开');
          for (let index = 0; index < fields + 2; index++) {
            win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
            win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
            await new Promise((resolve) => setTimeout(resolve, 5));
            if (
              !(await win.webContents.executeJavaScript(
                `!!document.activeElement.closest('.modal')`,
              ))
            )
              throw Error('说明书表单键盘焦点逃出弹窗');
          }
          await new Promise((resolve) => setTimeout(resolve, 600));
          const editor = await win.webContents.executeJavaScript(
            `({visible:document.querySelector('.modal').getBoundingClientRect().height>100,fields:document.querySelectorAll('.modal input').length,rect:document.querySelector('.modal').getBoundingClientRect().toJSON(),overlay:document.querySelector('.overlay').getBoundingClientRect().toJSON(),style:getComputedStyle(document.querySelector('.overlay')).position,top:document.elementFromPoint(innerWidth/2,innerHeight/2)?.outerHTML.slice(0,300)})`,
          );
          if (!editor.visible) throw Error('说明书表单不可见');
          fs.writeFileSync(path.join(folder, 'editor.json'), JSON.stringify(editor));
          fs.writeFileSync(
            path.join(folder, 'page-team-editor.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          await win.webContents.executeJavaScript(
            `document.querySelector('.modal header button').click()`,
          );
          await jump('nav button', '账本');
          for (const theme of ['dark', 'light']) {
            await service.action('settings.save', { theme });
            await new Promise((resolve) => setTimeout(resolve, 300));
            fs.writeFileSync(
              path.join(folder, `page-ledger-${theme}.png`),
              (await win.webContents.capturePage()).toPNG(),
            );
          }
          win.setMinimumSize(360, 600);
          win.setContentSize(390, 844);
          await new Promise((resolve) => setTimeout(resolve, 350));
          const ledgerWidth = await win.webContents.executeJavaScript(
            `({width:innerWidth,scroll:document.documentElement.scrollWidth,unknown:document.body.innerText.includes('未知'),overflow:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth).map(e=>({tag:e.tagName,cls:e.className,right:e.getBoundingClientRect().right,width:e.getBoundingClientRect().width})).slice(0,15)})`,
          );
          fs.writeFileSync(path.join(folder, 'ledger-width.json'), JSON.stringify(ledgerWidth));
          fs.writeFileSync(
            path.join(folder, 'ledger-before-check.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          if (
            ledgerWidth.width !== 390 ||
            ledgerWidth.scroll > ledgerWidth.width ||
            !ledgerWidth.unknown
          )
            throw Error('账本窄屏或未知余额显示错误');
          fs.writeFileSync(
            path.join(folder, 'page-ledger-narrow.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
          for (const page of ['收件箱', '团队', '今日']) {
            await win.webContents.executeJavaScript(
              `document.querySelector('[aria-label="打开导航"]').click()`,
            );
            await jump('nav button', page);
            const width = await win.webContents.executeJavaScript(
              `({width:innerWidth,scroll:document.documentElement.scrollWidth})`,
            );
            if (width.width !== 390 || width.scroll > width.width)
              throw Error('页面窄屏溢出：' + page);
            fs.writeFileSync(
              path.join(
                folder,
                page === '收件箱'
                  ? 'page-inbox-narrow.png'
                  : page === '团队'
                    ? 'page-team-narrow.png'
                    : 'page-today-narrow.png',
              ),
              (await win.webContents.capturePage()).toPNG(),
            );
          }
          console.log('Desktop smoke passed');
          app.quit();
        } catch (e) {
          console.error(e);
          fs.writeFileSync(path.join(folder, 'error.txt'), String(e.stack));
          app.exit(1);
        }
      }, 4000);
    }
  })
  .catch((e) => {
    if (process.argv.includes('--smoke')) {
      console.error(e);
      app.exit(1);
      return;
    }
    dialog.showErrorBox('个人助手启动失败', String(e.message));
    app.quit();
  });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  service?.flush();
  morningRuntime?.stop();
  for (const controller of service?.controllers.values() || []) controller.abort('quit');
});
