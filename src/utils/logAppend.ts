/**
 * 日志增量拼接：去掉和已有内容重叠的那几行。
 *
 * 为什么需要：K8s 的 SinceSeconds 精度只到「秒」，两次轮询正好跨秒时，
 * 同一秒内产生的行会被重复拉回来一次。节点容器日志用时间戳 --since 语义更准，
 * 但跨秒边界同样可能出现一行重叠。这里按「尾部/头部最大重叠行数」去重，
 * 比"按时间戳过滤"更简单，也不依赖日志格式。
 */
export function appendLogDedup(prev: string, add: string, maxOverlap = 50): string {
  if (!add || !add.trim()) return prev;
  if (!prev) return add;

  const prevLines = prev.split('\n');
  const addLines = add.split('\n');
  const limit = Math.min(maxOverlap, prevLines.length, addLines.length);

  let overlap = 0;
  for (let k = limit; k > 0; k -= 1) {
    if (prevLines.slice(-k).join('\n') === addLines.slice(0, k).join('\n')) {
      overlap = k;
      break;
    }
  }

  const rest = addLines.slice(overlap).join('\n');
  if (!rest) return prev;
  return `${prev}${prev.endsWith('\n') ? '' : '\n'}${rest}`;
}
