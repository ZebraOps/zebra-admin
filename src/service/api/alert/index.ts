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
  suppressed_by?: number | null;
  suppressed_by_name?: string | null;
  suppressed_children?: number;
  related_topology?: {
    node?: string;
    node_title?: string;
    state?: string;
    checked_at?: string;
    impact_count?: number;
    affected_direct?: string[];
    affected?: string[];
    depends_on?: string[];
  } | null;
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

/** 批量确认：单次上限 200（后端也拦）——「全选确认」等于把告警系统关掉 */
export const ackBatch = (ids: number[], actor = 'ops') =>
  http.post<{ ok: boolean; updated: number[]; missing: number[] }>('/alert/api/alerts/ack-batch', { ids, actor });

/** 批量静默：只停推送，不改状态；恢复通知仍会发 */
export const silenceBatch = (ids: number[], minutes = 60, reason = '', actor = 'ops') =>
  http.post<{ ok: boolean; updated: number[]; missing: number[]; silenced_until: string }>(
    `/alert/api/alerts/silence-batch?minutes=${minutes}&reason=${encodeURIComponent(reason)}`,
    { ids, actor }
  );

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

export interface MappingDraft {
  items_path: string;
  fields: Record<string, string>;
  labels_path: string;
  severity_map: Record<string, string>;
  defaults: Record<string, unknown>;
}

export interface InferFound {
  target: string;
  path: string;
  why: string;
}

export interface InferResult {
  draft: MappingDraft;
  found: InferFound[];
  warnings: string[];
  item_count: number;
  kind: string;
}

export interface PreviewResult {
  item_count: number;
  count: number;
  normalized: MappingTestRow[];
  note: string;
}

/** 接入向导第一步：从真实样例推断映射草案（不落库） */
export const inferMapping = (body: { source_kind: string; sample: unknown }) =>
  http.post<InferResult>('/alert/api/mappings/infer', body);

/** 接入向导第二步：用还没保存的草案试跑，看会生成什么告警 */
export const previewMapping = (body: { mapping: Record<string, unknown>; sample: unknown }) =>
  http.post<PreviewResult>('/alert/api/mappings/preview', body);

export interface NoiseDraft {
  matchers: { name: string; value: string; isRegex: boolean }[];
  matched: number;
  bucket: number;
  open_ids: number[];
  note: string;
}

/** 噪声行 → 静默草案（会统计命中多少条）。不落库。 */
export const noiseSilenceDraft = (body: { service: string; name: string; hours?: number; scope?: 'alert' | 'service' }) =>
  http.post<NoiseDraft>('/alert/api/noise/silence-draft', body);

/** 全局静默：按 labels 匹配，到期自动失效 */
export const createSilence = (body: {
  matchers: { name: string; value: string; isRegex: boolean }[];
  minutes: number;
  reason?: string;
  actor?: string;
}) => http.post<{ ok: boolean; id: number; ends_at: string }>('/alert/api/silences', body);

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

export interface ChannelRow {
  id?: number;
  name: string;
  kind: string;
  config: Record<string, unknown>;
  description?: string;
  enabled?: boolean;
  updated_at?: string;
}

export interface RouteRow {
  id?: number;
  name: string;
  priority: number;
  matcher: Record<string, unknown>;
  channel_names: string[];
  enabled?: boolean;
  updated_at?: string;
}

export type PeriodUnit = 'hour' | 'day' | 'week' | 'month';

export interface RotationRow {
  id?: number;
  name: string;
  members: string[];
  timezone?: string;
  start_date?: string;
  period_hours?: number;
  period_unit?: PeriodUnit;
  period_count?: number;
  workdays_only?: boolean;
  handoff_time?: string;
  today?: {
    member: string;
    index: number;
    members: string[];
    date?: string;
    override?: boolean;
    reason?: string;
    shift_index?: number;
    shift_start?: string;
    shift_end?: string;
  };
}

export interface OverrideRow {
  id: number;
  rotation_name: string;
  member: string;
  start_at: string;
  end_at: string;
  reason?: string;
}

export interface RoutePreview {
  matched_route: string;
  channels: string[];
  oncall: string;
  rotation: string;
}

export const listChannels = () => http.get<{ items: ChannelRow[] }>('/alert/api/channels');
export const putChannel = (b: { name: string; kind: string; config: Record<string, unknown>; description?: string }) =>
  http.put<ChannelRow>('/alert/api/channels', b);
export const deleteChannel = (name: string) => http.delete<{ ok: boolean }>(`/alert/api/channels/${name}`);

export const listRoutes = () => http.get<{ items: RouteRow[] }>('/alert/api/routes');
export const putRoute = (b: { name: string; priority: number; matcher: Record<string, unknown>; channel_names: string[] }) =>
  http.put<RouteRow>('/alert/api/routes', b);
export const deleteRoute = (name: string) => http.delete<{ ok: boolean }>(`/alert/api/routes/${name}`);
export const previewRoute = (payload: Record<string, unknown>) =>
  http.post<RoutePreview>('/alert/api/routes/preview', payload);

export const listOncall = () =>
  http.get<{ items: RotationRow[]; overrides: OverrideRow[] }>('/alert/api/oncall');
export const putOncall = (b: {
  name: string;
  members: string[];
  start_date?: string;
  period_hours?: number;
  period_unit?: PeriodUnit;
  period_count?: number;
  workdays_only?: boolean;
  handoff_time?: string;
}) => http.put<RotationRow>('/alert/api/oncall', b);
export const deleteOncall = (name: string) => http.delete<{ ok: boolean }>(`/alert/api/oncall/${name}`);

export const listOverrides = (rotation_name?: string) =>
  http.get<{ items: OverrideRow[] }>('/alert/api/oncall/overrides', rotation_name ? { rotation_name } : undefined);
export const createOverride = (b: {
  rotation_name: string;
  member: string;
  start_at: string;
  end_at: string;
  reason?: string;
  /** reject = 时段冲突 409（默认）；replace = 清掉重叠的换班再写 */
  on_conflict?: 'reject' | 'replace';
}) =>
  http.post<OverrideRow>('/alert/api/oncall/overrides', b);
export const deleteOverride = (id: number) => http.delete<{ ok: boolean }>(`/alert/api/oncall/overrides/${id}`);

export interface CalendarShift {
  member: string;
  override: boolean;
  start: string;   // 裁到区间后的开始
  end: string;
  origin_start?: string; // 这一班真正的开始（跨夜班次用它判断属哪天）
  origin_end?: string;   // 这一班真正的结束（显示用，不按天裁剪）
}

export interface CalendarDay {
  date: string;
  member: string;
  override: boolean;
  multi_shift: boolean;
  working_day?: boolean;
  day_kind?: string;   // weekend | holiday | workday | ''
  holiday?: string;
  shifts: CalendarShift[];
}

/** 值班日历：把每个班次铺到日/周/月三个维度上 */
export const oncallCalendar = (rotation: string, start: string, end: string) =>
  http.get<{ rotation: string; period_hours: number; handoff_time: string; members: string[]; days: CalendarDay[] }>(
    '/alert/api/oncall/calendar',
    { rotation, start, end }
  );

/** 直接改班：给某天或某个时段指定人（覆盖轮换） */
export const assignOncall = (b: { rotation_name: string; member: string; date?: string; start_at?: string; end_at?: string }) =>
  http.put<{ ok: boolean; removed: number }>('/alert/api/oncall/assign', b);

/** 通道健康度：每通道 24h 成功率（skipped 不算失败） */
export interface ChannelHealth {
  channel: string;
  total: number;
  sent: number;
  failed: number;
  skipped: number;
  attempted: number;
  success_rate: number | null;
  last_at?: string;
  last_failed_at?: string;
  last_error?: string;
}

export const channelsHealth = (hours = 24) =>
  http.get<{
    hours: number;
    items: ChannelHealth[];
    summary: { channels: number; attempted: number; failed: number; worst: ChannelHealth | null };
  }>('/alert/api/channels/health', { hours });

/** 按小时分桶的告警趋势（新触发 / 已恢复） */
export interface TrendPoint {
  label: string;
  ts: string;
  fired: number;
  resolved: number;
}

export const metricsSeries = (hours = 24) =>
  http.get<{ hours: number; points: TrendPoint[] }>('/alert/api/metrics/series', { hours });

/** 联系人绑定：值班人 → 通道外部 ID（飞书 open_id 等） */
export interface ContactRow {
  id?: number;
  name: string;
  channel: string;
  external_id: string;
  note?: string;
  enabled?: boolean;
}

export const listContacts = () => http.get<{ items: ContactRow[] }>('/alert/api/contacts');
export const putContact = (b: ContactRow) => http.put<ContactRow>('/alert/api/contacts', b);
export const deleteContact = (name: string, channel = 'feishu') =>
  http.delete<{ ok: boolean }>(`/alert/api/contacts/${encodeURIComponent(name)}?channel=${channel}`);
export const lookupContact = (name: string, channel = 'feishu') =>
  http.get<{ name: string; channel: string; external_id: string; bound: boolean }>(
    '/alert/api/contacts/lookup',
    { name, channel }
  );

/** 节假日 / 调休上班：工作日值班靠它判断哪天不换人 */
export interface HolidayRow {
  day: string;
  name?: string;
  kind: 'holiday' | 'workday';
  note?: string;
}

export const listHolidays = (from?: string, to?: string) =>
  http.get<{ items: HolidayRow[]; count: number; holidays: number; workdays: number }>(
    '/alert/api/oncall/holidays',
    { from, to }
  );
export const putHoliday = (b: HolidayRow) => http.put<HolidayRow>('/alert/api/oncall/holidays', b);

/** 批量写入节假日/调休：一次导入一段日期，不做 N 次 PUT */
export const putHolidaysBatch = (b: { items: HolidayRow[]; overwrite?: boolean }) =>
  http.post<{ ok: boolean; written: number; skipped: number; total: number }>('/alert/api/oncall/holidays/batch', b);
export const deleteHoliday = (day: string) =>
  http.delete<{ ok: boolean }>(`/alert/api/oncall/holidays/${day}`);

/** 事件聚合（L4）：一次故障 = 一个事件，告警是它的成员 */
export interface IncidentRow {
  id: number;
  title: string;
  service: string;
  environment: string;
  severity: string;
  alert_count: number;
  open_count: number;
  first_seen_at: string;
  last_seen_at: string;
  alerts?: Array<{ id: number; name: string; status: string; severity: string; entity_id: string }>;
}

export const listIncidents = (status = 'open', limit = 50) =>
  http.get<{ items: IncidentRow[]; count: number }>('/alert/api/incidents', { status, limit });

export const closeIncident = (id: number) =>
  http.post<IncidentRow>(`/alert/api/incidents/${id}/close`, {});
