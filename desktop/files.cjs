const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { clean } = require('./core.cjs');
async function readDocument(file, options = {}) {
  const maxBytes = options.maxBytes || 15_000_000;
  const limit = options.limit || 60000;
  const stat = await fs.stat(file);
  if (stat.size > maxBytes)
    throw Error(`文档超过${Math.round(maxBytes / 1_000_000)}MB，请选择较小文件`);
  const ext = path.extname(file).toLowerCase();
  const buffer = await fs.readFile(file);
  let text;
  if (ext === '.pdf') {
    const { PDFParse } = require('pdf-parse');
    const parser = new PDFParse({ data: buffer });
    try {
      text = (await parser.getText()).text;
    } finally {
      await parser.destroy();
    }
  } else if (ext === '.docx') text = (await require('mammoth').extractRawText({ buffer })).value;
  else if (['.txt', '.md', '.srt', '.vtt', '.json'].includes(ext)) text = buffer.toString('utf8');
  else throw Error('支持PDF、DOCX、TXT、Markdown和字幕文件');
  if (!text?.trim()) throw Error('文档中没有可读取文字，扫描件请通过截图识别或粘贴文字');
  return {
    name: path.basename(file),
    text: clean(text, limit),
    hash: crypto.createHash('sha256').update(buffer).digest('hex'),
  };
}
const IGNORE = new Set([
  'node_modules',
  '.git',
  '.env',
  '.aws',
  '.ssh',
  '.codex',
  '.agents',
  'dist',
  'build',
  'target',
  '.venv',
  'venv',
  '__pycache__',
  '.next',
  '.cache',
  'vendor',
  'coverage',
]);
const EXT = new Set([
  '.py',
  '.java',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.md',
  '.toml',
  '.yaml',
  '.yml',
  '.json',
  '.sql',
  '.go',
  '.rs',
  '.c',
  '.cpp',
  '.cs',
  '.html',
  '.css',
]);
const SECRET_FIELD =
  /((?:["'](?:api[_-]?key|client[_-]?secret|secret(?:[_-]?key)?|password|passwd|access[_-]?token|refresh[_-]?token|auth(?:orization)?[_-]?token|private[_-]?key)["']|\b(?:api[_-]?key|client[_-]?secret|secret(?:[_-]?key)?|password|passwd|access[_-]?token|refresh[_-]?token|auth(?:orization)?[_-]?token|private[_-]?key)\b)\s*[:=]\s*)("(?:\\.|[^"\\])*(?:"|$)|'(?:\\.|[^'\\])*(?:'|$)|`(?:\\.|[^`\\])*(?:`|$)|[^\s,;}\]#]+)/gi;
function redactSecrets(text) {
  const mask = (value) => value.replace(/[^\r\n]+/g, '[凭据已屏蔽]');
  return String(text ?? '')
    .replace(SECRET_FIELD, (_match, prefix, value) => prefix + '"' + mask(value) + '"')
    .replace(
      /\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16})\b/g,
      '[凭据已屏蔽]',
    )
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]{8,}=*/gi, '$1[凭据已屏蔽]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, mask);
}
async function scanProject(root) {
  root = await fs.realpath(root);
  const files = [];
  let total = 0,
    skipped = 0;
  async function walk(dir, depth) {
    if (depth > 6 || files.length >= 60 || total >= 70000) return;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      if (
        IGNORE.has(e.name) ||
        e.name.startsWith('.env') ||
        /secret|credential|id_rsa|\.pem$|lock\.json|lock\.yaml/i.test(e.name)
      ) {
        skipped++;
        continue;
      }
      const full = path.join(dir, e.name);
      if (e.isSymbolicLink()) {
        skipped++;
        continue;
      }
      const actual = await fs.realpath(full);
      if (actual !== root && !actual.startsWith(root + path.sep)) {
        skipped++;
        continue;
      }
      if (e.isDirectory()) {
        await walk(full, depth + 1);
        continue;
      }
      if (!EXT.has(path.extname(e.name)) || files.length >= 60 || total >= 70000) continue;
      const stat = await fs.stat(full);
      if (stat.size > 150000) {
        skipped++;
        continue;
      }
      let body = await fs.readFile(full, 'utf8');
      body = redactSecrets(body).slice(0, Math.min(10000, 70000 - total));
      total += body.length;
      files.push({
        path: path.relative(root, full).split(path.sep).join('/'),
        hash: crypto.createHash('sha256').update(body).digest('hex'),
        body: body
          .split('\n')
          .map((line, i) => `${i + 1}: ${line}`)
          .join('\n'),
      });
    }
  }
  await walk(root, 0);
  return {
    root,
    name: path.basename(root),
    files,
    characters: total,
    skipped,
    createdAt: new Date().toISOString(),
  };
}
module.exports = { readDocument, scanProject, redactSecrets };
