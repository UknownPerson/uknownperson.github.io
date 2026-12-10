// 检查脚本共用的小工具：分片（SHARD=i/n，多进程并行）、抽样（STRIDE=k，每 k 个取 1 个）。
// 快速档由 scripts/check.sh 用环境变量收窄矩阵，完整档不设这些变量，行为和以前一样。
exports.pick = (list) => {
  const stride = +(process.env.STRIDE || 1);
  const [i, n] = (process.env.SHARD || '0/1').split('/').map(Number);
  return list.filter((_, k) => k % stride === 0).filter((_, k) => k % n === i);
};
exports.num = (name, d) => (process.env[name] ? +process.env[name] : d);
