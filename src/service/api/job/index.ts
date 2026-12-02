import { httpRaw as http } from '../../request';

/** ZebraJob（薄调度内核，4128）——裸 JSON 接口，走 /job 前缀 */
export interface StepDef {
  type?: 'http' | 'approval';
  name?: string;
  target?: string;
  prompt?: string;
  timeout_minutes?: number;
  when?: { url: string; expect_status?: number; contains?: string };
  on_skip?: 'continue' | 'stop';
  method?: string;
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
  expect_status?: number;
  verify?: { url: string; expect_status?: number; contains?: string };
  on_failure?: 'stop' | 'continue';
  /** 失败重试次数（0–5）：只对瞬时故障生效，4xx 与验证不通过不重试 */
  retries?: number;
  /** 重试间隔秒（默认 5，上限 300），指数退避 */
  retry_backoff_s?: number;
  /**
   * 并发组：连续几步填同一个组名 = 同时打出去，组间仍串行。
   * 组里不能放审批步骤（审批要挂起整个任务）。
   */
  group?: string;
}

export interface JobRow {
  id: number;
  name: string;
  kind: 'cron' | 'interval' | 'once';
  cron: string;
  interval_s: number;
  timezone: string;
  target_type: 'http' | 'internal';
  target: string;
  method: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  steps: StepDef[];
  timeout_s: number;
  max_retries: number;
  concurrency: 'allow' | 'forbid' | 'replace';
  misfire_policy: 'skip' | 'run_once' | 'catch_up';
  severity: 'P0' | 'P1' | 'P2';
  notify_alert: boolean;
  enabled: boolean;
  owner: string;
  next_run_at: string | null;
  last_run_at: string | null;
  last_status: string;
}

export interface JobRunStep {
  index: number;
  step: string;
  status: 'success' | 'failed' | 'skipped' | 'blocked';
  /** 实际尝试次数（1 = 第一次就成，>1 表示重试过） */
  attempts?: number;
  duration_ms?: number;
  /** 并发组名；同一组的步骤是同时打出去的 */
  group?: string;
  status_code?: number | null;
  error?: string;
  attempt_errors?: string[];
}

export interface JobRunDetail {
  steps?: JobRunStep[];
  params?: Record<string, unknown>;
}

export interface JobRun {
  id: number;
  job_id: number;
  /** 执行明细：steps 里有每步的状态/尝试次数/耗时/并发组 */
  detail?: JobRunDetail;
  job_name?: string;
  instance_id: string;
  scheduled_at: string | null;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'success' | 'failed' | 'timeout' | 'skipped' | 'blocked';
  attempt: number;
  duration_ms: number | null;
  status_code: number | null;
  output: string;
  error: string;
}

export interface SchedulerStatus {
  instance: string;
  tick_seconds: number;
  workers: number;
  leader: { holder: string; expires_at: string; acquired_at: string } | null;
}

export const getStatus = () => http.get<SchedulerStatus>('/job/api/status');
export const listJobs = () => http.get<{ items: JobRow[] }>('/job/api/jobs');
export const listRuns = (limit = 50) => http.get<{ items: JobRun[] }>('/job/api/runs', { limit });
export const getJobRuns = (id: number, limit = 20) =>
  http.get<{ items: JobRun[] }>(`/job/api/jobs/${id}/runs`, { limit });
export const createJob = (body: Record<string, unknown>) =>
  http.post<JobRow>('/job/api/jobs', body);
export const deleteJob = (id: number) => http.delete<{ ok: boolean }>(`/job/api/jobs/${id}`);
export const runNow = (id: number) => http.post<Record<string, unknown>>(`/job/api/jobs/${id}/run`);
export const updateJob = (id: number, body: Record<string, unknown>) =>
  http.patch<JobRow>(`/job/api/jobs/${id}`, body);

export interface ApprovalRow {
  approver_group?: string[];
  route_name?: string;
  route_rule_id?: number;
  min_approvals?: number;
  vote_count?: number;
  votes?: { actor: string; approve: boolean; reason?: string }[];
  id: number;
  job_id: number;
  job_name: string;
  run_id: number;
  step_index: number;
  step_name: string;
  prompt: string;
  requested_at: string;
  expires_at: string;
}

export const listApprovals = (status = 'pending') =>
  http.get<{ items: ApprovalRow[] }>('/job/api/approvals', { status });

export const decideApproval = (id: number, approve: boolean, actor = 'admin', reason = '') =>
  http.post<{ ok: boolean; approval: { id: number; status: string }; resume: Record<string, unknown> }>(
    `/job/api/approvals/${id}/decide`,
    { approve, actor, reason }
  );

export interface RiskPreview {
  score: number;
  level: 'low' | 'medium' | 'high';
  required: number;
  steps: { index: number; name: string; score: number; reasons: string[] }[];
}

/** 风险自检：按步骤算「审批最少几人」。声明值只能加严，不能放宽。 */
export const previewRisk = (body: { steps: unknown[] }) => http.post<RiskPreview>('/job/api/risk/preview', body);

/** 审批按业务域路由：什么操作归谁批 */
export interface ApprovalRule {
  id?: number;
  name: string;
  priority: number;
  enabled?: boolean;
  match: { host?: string; keyword?: string; job_name?: string; method?: string };
  approvers: string[];
  /** >0 时抬升最少审批人数（只能加严） */
  min_approvals?: number;
  note?: string;
}

export interface RulePreview {
  matched: boolean;
  rule: string;
  approvers: string[];
  min_approvals: number;
}

export const listApprovalRules = () =>
  http.get<{ items: ApprovalRule[]; count: number }>('/job/api/approval-rules');
export const saveApprovalRule = (b: ApprovalRule) =>
  http.put<ApprovalRule>('/job/api/approval-rules', b);
export const deleteApprovalRule = (name: string) =>
  http.delete<{ ok: boolean }>(`/job/api/approval-rules/${encodeURIComponent(name)}`);
export const previewApprovalRule = (b: { job_name: string; target: string; method: string; step_name: string }) =>
  http.post<RulePreview>('/job/api/approval-rules/preview', b);
