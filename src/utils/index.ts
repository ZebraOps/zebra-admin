import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format date with dayjs */
export function formatDate(date: string | Date, format = 'YYYY-MM-DD HH:mm:ss'): string {
  import('dayjs').then(({ default: dayjs }) => dayjs(date).format(format));
  // sync fallback
  const d = new Date(date);
  return d.toLocaleString('zh-CN');
}

/** Get query params from URL */
export function getQueryParams(): Record<string, string> {
  const params: Record<string, string> = {};
  const search = window.location.search.slice(1);
  search.split('&').forEach(pair => {
    const [key, value] = pair.split('=');
    if (key) params[decodeURIComponent(key)] = decodeURIComponent(value || '');
  });
  return params;
}

/**
 * 计数类数字加千分位：19000 → 19,000。
 *
 * **只给"数量"用**，不要套在 ID、时间戳、版本号、端口上——那些数字里的分隔符
 * 是语义的一部分，加了逗号会被读错（1.0.0 变 1.000、20000 端口变 20,000）。
 * 判断标准：这个数字会不会被人一眼数出量级（条数、次数、字节、QPS）？会，才用。
 */
export function fmtCount(v: unknown): string {
  const n = typeof v === 'number' ? v : Number(v);
  if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return String(v ?? '—');
  return n.toLocaleString('zh-CN');
}
