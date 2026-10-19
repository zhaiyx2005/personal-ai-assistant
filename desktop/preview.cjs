// Local development preview uses the same domain service and SQLite storage as desktop.
// It never reads desktop credentials and exposes no native file/system operations.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Store } = require('./store.cjs');
const { AI } = require('./ai.cjs');
const { Service } = require('./service.cjs');
const { Media } = require('./media.cjs');
(async () => {
  const store = await Store.open(path.resolve('work/preview-data'));
  store.state.settings.autoRefresh = false;
  store.save();
  const ai = new AI(store, () => ''),
    media = new Media(store, {
      vendor: path.resolve('work/preview-data/tools'),
      cookies: async () => '',
    });
  const service = new Service(store, ai, null, media);
  const token = crypto.randomBytes(24).toString('hex');
  const root = path.resolve('dist');
  const server = http.createServer(async (req, res) => {
    try {
      if (req.headers.host !== '127.0.0.1:4173') {
        res.writeHead(403);
        return res.end();
      }
      if (req.url === '/preview-bridge.js') {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        return res.end(
          `window.assistant={invoke:async(action,payload={})=>{const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Preview-Token':${JSON.stringify(token)}},body:JSON.stringify({action,payload})});return r.json()},onChange:()=>()=>{}};`,
        );
      }
      if (req.url === '/api' && req.method === 'POST') {
        if (
          req.headers.origin !== 'http://127.0.0.1:4173' ||
          req.headers['x-preview-token'] !== token
        ) {
          res.writeHead(403);
          return res.end();
        }
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 2e6) {
            res.writeHead(413);
            return res.end();
          }
        }
        const { action, payload } = JSON.parse(body);
        let data;
        if (action === 'system.info')
          data = {
            keyConfigured: false,
            mediaInstalled: false,
            dataDir: '开发预览独立数据目录',
            version: '0.1.0 · 开发预览',
            platform: 'preview',
          };
        else if (
          action === 'key.save' ||
          action === 'key.test' ||
          action === 'media.install' ||
          action === 'external.open' ||
          action.startsWith('file.') ||
          action.startsWith('source.l') ||
          action.startsWith('source.c') ||
          action.startsWith('data.')
        )
          throw Error('此操作请使用Windows桌面客户端');
        else data = await service.action(action, payload);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({ ok: true, data }));
      }
      const file = path.resolve(
        root,
        decodeURIComponent(new URL(req.url, 'http://127.0.0.1:4173').pathname).replace(
          /^\/+/,
          '',
        ) || 'index.html',
      );
      if (!file.startsWith(root + path.sep)) {
        res.writeHead(403);
        return res.end();
      }
      const mime = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.woff2': 'font/woff2',
      };
      res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
      if (file.endsWith('index.html'))
        return res.end(
          fs
            .readFileSync(file, 'utf8')
            .replace('<body>', '<body><script src="/preview-bridge.js"></script>'),
        );
      fs.createReadStream(file)
        .on('error', () => {
          res.writeHead(404);
          res.end();
        })
        .pipe(res);
    } catch (e) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
  });
  server.listen(4173, '127.0.0.1', () => console.log('Preview ready http://127.0.0.1:4173'));
})();
