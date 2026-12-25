import { useAuthStore } from '@/store/auth';
import { readAuthToken } from '@/utils/storage';

/** 统一获取当前登录用户名（用于审计、确认、审批与状态推进记录，杜绝硬编码 'admin'/'page'） */
export function currentActor(fallback = 'operator'): string {
  const name = useAuthStore.getState().userInfo?.userName?.trim();
  return name || fallback;
}

/** 构造带 Bearer Token 的请求头（自动兼容记住我 localStorage 与当前会话 sessionStorage） */
export function buildAuthHeaders(extra?: HeadersInit): Record<string, string> {
  const tk = readAuthToken();
  const base: Record<string, string> = {};
  if (tk) base.Authorization = `Bearer ${tk}`;
  if (extra) {
    if (extra instanceof Headers) {
      extra.forEach((v, k) => { base[k] = v; });
    } else if (Array.isArray(extra)) {
      for (const [k, v] of extra) base[k] = v;
    } else {
      Object.assign(base, extra);
    }
  }
  return base;
}

/** 控制面与智能体 JSON 请求封装：统一 401 失效跳登录与错误提取 */
export async function agentJsonFetch<T = any>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = buildAuthHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    ...(init.headers as Record<string, string> | undefined),
  });
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    useAuthStore.getState().logout();
    throw new Error('登录状态已过期，请重新登录');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (body as any)?.detail || (body as any)?.message;
    throw new Error(typeof detail === 'string' ? detail : `${url} → HTTP ${res.status}`);
  }
  return ((body as any)?.data ?? body) as T;
}
