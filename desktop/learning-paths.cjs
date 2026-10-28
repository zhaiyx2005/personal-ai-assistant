const fs = require('node:fs');
const path = require('node:path');
function invalid() {
  return Error('学习文件路径不安全：只允许受管学习目录，禁止越界或链接');
}
function relativeParts(value) {
  if (
    typeof value !== 'string' ||
    !value ||
    /[<>:"|?*]/.test(value) ||
    [...value].some((c) => c.charCodeAt(0) < 32)
  )
    throw invalid();
  const parts = value.split(/[\\/]/);
  if (
    parts.some(
      (p) =>
        !p ||
        p === '.' ||
        p === '..' ||
        /[. ]$/.test(p) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p),
    )
  )
    throw invalid();
  return parts;
}
function validateSubject(subject) {
  if (!subject || typeof subject.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(subject.id))
    throw invalid();
  if (subject.folder) {
    const parts = relativeParts(subject.folder);
    if (parts.length !== 2 || parts[0] !== 'learning') throw invalid();
  }
  for (const material of subject.materials || []) if (material.file) relativeParts(material.file);
  for (const lesson of subject.lessons || []) {
    if (lesson.code !== undefined && !/^[a-zA-Z0-9_-]{1,50}$/.test(lesson.code)) throw invalid();
    if (lesson.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(lesson.date)) throw invalid();
  }
}
function learningPath(root, target) {
  const base = path.resolve(root),
    folder = path.join(base, 'learning'),
    file = path.resolve(target);
  if (file !== folder && !file.startsWith(folder + path.sep)) throw invalid();
  const parts = relativeParts(path.relative(base, file));
  let current = base;
  for (const part of parts) {
    current = path.join(current, part);
    try {
      if (fs.lstatSync(current).isSymbolicLink()) throw invalid();
    } catch (error) {
      if (error.code === 'ENOENT') break;
      throw error;
    }
  }
  return file;
}
function materialPath(root, dir, file) {
  return learningPath(root, path.join(dir, ...relativeParts(file)));
}
module.exports = { validateSubject, learningPath, materialPath };
