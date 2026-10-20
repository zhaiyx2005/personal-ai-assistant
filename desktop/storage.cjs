const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const locationFile = (root) => path.join(root, 'storage-location.json');
const normalize = (value) => (process.platform === 'win32' ? value.toLowerCase() : value);
const within = (child, parent) =>
  normalize(child) === normalize(parent) ||
  normalize(child).startsWith(normalize(parent + path.sep));
const durableFile = (name) =>
  /^(assistant\.sqlite(?:\.bak)?|api-key\.bin|before-(?:restore|migrate)-[^/\\]+\.sqlite)$/.test(
    name,
  );

function configuredDataDirectory(root) {
  const file = locationFile(root);
  if (!fs.existsSync(file)) return root;
  let config;
  try {
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw Error('数据目录配置无法读取，请保留原文件并修复 storage-location.json。');
  }
  if (
    config.version !== 1 ||
    typeof config.dataDir !== 'string' ||
    !path.isAbsolute(config.dataDir)
  )
    throw Error('数据目录配置无效。');
  if (!fs.existsSync(path.join(config.dataDir, 'assistant.sqlite')))
    throw Error(`数据目录暂时不可访问：${config.dataDir}。请连接对应磁盘后重新打开。`);
  return fs.realpathSync(config.dataDir);
}

async function validateDestination(source, destination) {
  if (typeof destination !== 'string' || !path.isAbsolute(destination))
    throw Error('请选择有效的绝对目录。');
  const from = await fsp.realpath(source);
  const to = await fsp.realpath(destination);
  if (!(await fsp.stat(to)).isDirectory()) throw Error('目标位置必须是文件夹。');
  if (within(to, from) || within(from, to))
    throw Error('新目录不能与当前目录相同，也不能位于当前目录内部或其父目录。');
  if ((await fsp.readdir(to)).length) throw Error('请选择一个空文件夹，避免覆盖已有文件。');
  const probe = path.join(to, `.assistant-write-check-${crypto.randomUUID()}`);
  await fsp.writeFile(probe, '', { flag: 'wx' });
  await fsp.unlink(probe);
  return to;
}

async function dataEntries(source) {
  const root = await fsp.realpath(source);
  const files = [];
  async function collect(relative) {
    const absolute = path.resolve(root, relative);
    if (!within(absolute, root)) throw Error('数据路径越过当前目录。');
    const stat = await fsp.lstat(absolute);
    if (stat.isSymbolicLink()) throw Error(`数据中含有目录链接，迁移未执行：${relative}`);
    if (stat.isDirectory()) {
      for (const name of await fsp.readdir(absolute)) await collect(path.join(relative, name));
    } else if (stat.isFile()) files.push({ relative, size: stat.size });
  }
  for (const name of await fsp.readdir(root)) {
    if (durableFile(name) || ['models', 'tools', 'learning'].includes(name)) await collect(name);
  }
  if (!files.some((f) => f.relative === 'assistant.sqlite'))
    throw Error('当前数据库不存在，未切换数据目录。');
  return { root, files };
}

async function copyDataDirectory(source, destination) {
  const to = await validateDestination(source, destination);
  const { root, files } = await dataEntries(source);
  for (const file of files) {
    const target = path.resolve(to, file.relative);
    if (!within(target, to)) throw Error('迁移目标路径无效。');
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.copyFile(path.join(root, file.relative), target, fs.constants.COPYFILE_EXCL);
    if ((await fsp.stat(target)).size !== file.size) throw Error(`迁移校验失败：${file.relative}`);
  }
  // Critical records and encrypted credentials must match byte for byte before switching.
  for (const file of files.filter((f) => durableFile(f.relative))) {
    const sourceHash = crypto
      .createHash('sha256')
      .update(await fsp.readFile(path.join(root, file.relative)))
      .digest('hex');
    const targetHash = crypto
      .createHash('sha256')
      .update(await fsp.readFile(path.join(to, file.relative)))
      .digest('hex');
    if (sourceHash !== targetHash) throw Error(`迁移校验失败：${file.relative}`);
  }
  return { directory: to, files: files.length, bytes: files.reduce((sum, f) => sum + f.size, 0) };
}

async function saveDataDirectory(root, dataDir) {
  const target = locationFile(root);
  const temporary = path.join(root, `.storage-location-${crypto.randomUUID()}.tmp`);
  try {
    await fsp.writeFile(temporary, JSON.stringify({ version: 1, dataDir }, null, 2), {
      flag: 'wx',
    });
    await fsp.rename(temporary, target);
  } finally {
    await fsp.unlink(temporary).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
  }
}

function relocateLearningFiles(state, from, to) {
  const learningRoot = path.resolve(from, 'learning');
  const relocated = (value) =>
    typeof value === 'string' && path.isAbsolute(value) && within(path.resolve(value), learningRoot)
      ? path.join(to, path.relative(from, value))
      : value;
  for (const subject of state.subjects || []) {
    for (const lesson of subject.lessons || []) {
      for (const [key, value] of Object.entries(lesson.files || {})) {
        lesson.files[key] = relocated(value);
      }
    }
    for (const map of subject.maps || []) map.file = relocated(map.file);
  }
}

module.exports = {
  configuredDataDirectory,
  validateDestination,
  copyDataDirectory,
  saveDataDirectory,
  relocateLearningFiles,
};
