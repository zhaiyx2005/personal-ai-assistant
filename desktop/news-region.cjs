function newsRegion(value) {
  return value === '国内' || value === '国际' ? value : '未分类';
}
module.exports = { newsRegion };
