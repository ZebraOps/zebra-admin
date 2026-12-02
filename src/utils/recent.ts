/**
 * 最近访问的页面（命令面板的"最近"分组用）
 *
 * 只存路径，最多 6 条，最新在前。存本地而不是后端：这是"我刚看过什么"，
 * 换台机器从零开始反而更符合直觉，也没必要为它加一张表。
 */
const KEY = 'zb-recent-pages';
const MAX = 6;

export function recordRecent(path: string) {
  if (!path || path === '/' || path.startsWith('/login')) return;
  try {
    const cur = readRecent().filter((p) => p !== path);
    localStorage.setItem(KEY, JSON.stringify([path, ...cur].slice(0, MAX)));
  } catch {
    /* 无痕模式写不进去：功能退化为"没有最近"，不该影响主流程 */
  }
}

export function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
