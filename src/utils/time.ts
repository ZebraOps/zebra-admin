/**
 * 时间展示工具。
 *
 * 后端 time.Time 的零值会序列化成 0001-01-01T00:00:00Z，
 * 直接渲染会让人以为"这条记录创建于公元 1 年"——统一显示成「—」。
 */
export const fmtTime = (v?: string): string => {
  if (!v || v.startsWith('0001')) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
