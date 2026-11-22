import { httpRaw as http } from '../../request';

/** ZebraAlert 告警（独立服务 4127，经网关 /alert 转发） */
export interface AlertRow {
  id: number;
  name: string;
  severity: 'P0' | 'P1' | 'P2';
  signal_kind?: string;
  entity_kind?: string;
  entity_id?: string;
  source_ref?: Record<string, string>;
  status: 'firing' | 'resolved';
  service: string;
  environment: string;
  summary: string;
  description: string;
  labels: Record<string, string>;
  annotations: Record<string, string>;
  starts_at: string;
  ends_at: string | null;
  last_seen_at: string;
  repeat_count: number;
  ack_at: string | null;
  ack_by: string | null;
  silenced_until: string | null;
  escalated_at: string | null;
  notified_at: string | null;
  related_changes: RelatedChange[];
  events?: { kind: string; actor: string; at: string }[];
  notifications?: { channel: string; status: string; error: string; at: string }[];
  playbook_runs?: PlaybookRun[];
}

export interface RelatedChange {
  task_id: number;
  status: string;
  deployment: string;
  version: string;
  environment: string;
  project: string;
  at: string;
}

export interface AlertStats {
  open: number;
  unacked: number;
  silenced: number;
  open_by_severity: Record<string, number>;
  last_24h: { severity: string; firing: number; resolved: number; total: number; avg_duration_s: number | null }[];
}

export interface AlertQuery {
  status?: 'firing' | 'resolved';
  severity?: 'P0' | 'P1' | 'P2';
  service?: string;
  limit?: number;
}

export const listAlerts = (params: AlertQuery = {}) =>
  http.get<{ items: AlertRow[] }>('/alert/api/alerts', params as Record<string, unknown>);

export const getAlert = (id: number) => http.get<AlertRow>(`/alert/api/alerts/${id}`);

export const ackAlert = (id: number, actor = 'ops') =>
  http.post<{ ok: boolean; ack_by: string }>(`/alert/api/alerts/${id}/ack`, { actor });

export const silenceAlert = (id: number, minutes = 60, reason = '', actor = 'ops') =>
  http.post<{ ok: boolean; silenced_until: string }>(`/alert/api/alerts/${id}/silence`, {
    minutes,
    reason,
    actor
  });

export const getAlertStats = () => http.get<AlertStats>('/alert/api/stats');

export interface PlaybookRow {
  id: number;
  name: string;
  match: { severity?: string[]; service?: string; signal_kind?: string; name_contains?: string; environment?: string };
  job_name: string;
  cooldown_minutes: number;
  enabled: boolean;
  last_fired_at: string | null;
  fired_24h: number;
}

export interface PlaybookRun {
  playbook: string;
  job_name: string;
  status: string;
  error: string;
  at: string;
}

export const listPlaybooks = () => http.get<{ items: PlaybookRow[] }>('/alert/api/playbooks');

export const createPlaybook = (body: Record<string, unknown>) =>
  http.post<PlaybookRow>('/alert/api/playbooks', body);

export const deletePlaybook = (id: number) =>
  http.delete<{ ok: boolean }>(`/alert/api/playbooks/${id}`);

export interface NoiseRow {
  service: string | null;
  name: string;
  severity: string;
  occurrences: number;
  total_signals: number;
  total_flips: number;
  ever_flapping: boolean;
  [key: string]: any;
}

export function getNoise(hours = 24) {
  // 注意：httpRaw.get(url, params) 第二个参数就是 query 本身，别再包一层 { params }
  // 包错时后端收到 params[hours]=24 → 422 → Promise.all 整体失败 → 整页空白（踩过）
  return http.get<{ items: NoiseRow[] }>('/alert/api/noise', { hours });
}

export interface MappingRow {
  id?: number;
  name: string;
  description?: string;
  source_kind?: string;
  mapping: Record<string, unknown>;
  enabled?: boolean;
  updated_at?: string;
}

export interface MappingTestRow {
  name: string;
  severity: string;
  service: string;
  environment: string;
  entity_kind: string;
  entity_id: string;
  status: string;
  summary: string;
  fingerprint: string;
}

export interface MappingTestResult {
  count: number;
  normalized: MappingTestRow[];
}

export const listMappings = () => http.get<{ items: MappingRow[] }>('/alert/api/mappings');

export const putMapping = (body: { name: string; description?: string; mapping: Record<string, unknown> }) =>
  http.put<MappingRow>('/alert/api/mappings', body);

export const deleteMapping = (name: string) => http.delete<{ ok: boolean }>(`/alert/api/mappings/${name}`);

/** 试映射：给真实样本看翻译结果，不落库 */
export const testMapping = (name: string, payload: Record<string, unknown>) =>
  http.post<MappingTestResult>(`/alert/api/mappings/${name}/test`, payload);

export interface AlertMetrics {
  window_hours: number;
  total: number;
  suppressed_ratio: number;
  flapping_ratio: number;
  short_lived_ratio: number;
  avg_repeat: number;
  mtta_minutes: number;
  mttr_minutes: number;
  by_service: { service: string; count: number; flapping: number; avg_repeat: number }[];
}

/** 告警质量度量：数量看不出「准不准」，这组指标才行 */
export const getMetrics = (hours = 24) => http.get<AlertMetrics>('/alert/api/metrics', { hours });
