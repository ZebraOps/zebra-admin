import http, { downloadFile } from '../../request';

/** 网关访问日志（平台审计） */
export interface AccessLog {
  id: number;
  ts: string;
  user_id: string;
  username: string;
  method: string;
  path: string;
  query: string;
  status: number;
  latency_ms: number;
  ip: string;
  user_agent: string;
  trace_id: string;
  auth_note: string;
  request_body: string;
  request_body_bytes: number;
  hit_prefix: string;
  upstream: string;
  bytes: number;
}

export interface AccessLogQuery {
  from?: string;
  to?: string;
  username?: string;
  method?: string;
  path?: string;
  keyword?: string;
  status?: number;
  status_class?: string;
  only_error?: boolean;
  trace_id?: string;
  min_latency?: number;
  page?: number;
  size?: number;
}

export interface AccessLogPage {
  records: AccessLog[];
  total: number;
  page: number;
  size: number;
  from: string;
  to: string;
}

export interface Bucket {
  name: string;
  count: number;
  errs: number;
  p95_ms: number;
}

export interface AccessLogSummary {
  hours: number;
  total: number;
  err_4xx: number;
  err_5xx: number;
  error_rate: number;
  p50_ms: number;
  p95_ms: number;
  max_ms: number;
  avg_ms: number;
  users: number;
  top_paths: Bucket[];
  top_users: Bucket[];
  statuses: { status: number; count: number }[];
  hourly: { hour: string; count: number; errs: number }[];
}

export interface RetentionInfo {
  rows: number;
  min_ts: string | null;
  max_ts: string | null;
  keep_days: number;
  keep_days_read: number;
  keep_days_write: number;
}

export const listAccessLogs = (params: AccessLogQuery) =>
  http.get<AccessLogPage>('/admin/logs', params as Record<string, unknown>);

export const getAccessLogSummary = (hours = 24) =>
  http.get<AccessLogSummary>('/admin/logs/summary', { hours });

export const getAccessLogRetention = () => http.get<RetentionInfo>('/admin/logs/retention');

/** 导出与列表同一套筛选条件的 CSV（取证用） */
export const exportAccessLogs = (params: Omit<AccessLogQuery, 'page' | 'size'>) =>
  downloadFile('/admin/logs/export', params as Record<string, unknown>);
