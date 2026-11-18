import http from '../../request';

/** 审计回放：一次调用链（trace）的清单与详情 */
export interface TraceRow {
  trace_id: string;
  started_at: string | null;
  ended_at: string | null;
  agent_identity: string | null;
  status: string | null;
  goal: string | null;
  session_id: number | null;
  incident_id: number | null;
  calls: number;
  writes: number;
  verify_failed: number;
  inflight: number;
}

export interface ToolCall {
  id: number;
  created_at: string;
  step_no: number;
  tool: string;
  perm: string | null;
  risk: string;
  args: Record<string, unknown> | string | null;
  dry_run: boolean;
  approved_by: string | null;
  result: Record<string, unknown> | string | null;
  error: string | null;
  duration_ms: number | null;
  verify_status: string | null;
  exec_state: string | null;
  approval_id: number | null;
  rollback_of: number | null;
  finished_at: string | null;
}

export interface LlmCall {
  id: number;
  created_at: string;
  model: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  cost: number | null;
  latency_ms: number | null;
  status: string | null;
  error: string | null;
}

export interface ApprovalRow {
  id: number;
  created_at: string;
  tool: string;
  action: string;
  perm: string;
  risk: string;
  args: Record<string, unknown> | string | null;
  status: string;
  requested_by: string | null;
  decided_by: string | null;
  decided_at: string | null;
  executed_at: string | null;
  result: Record<string, unknown> | string | null;
  error: string | null;
  rolled_back_at: string | null;
}

export interface TraceDetail {
  trace: Record<string, unknown>;
  calls: ToolCall[];
  llm_calls: LlmCall[];
  approvals: ApprovalRow[];
}

export const listTraces = (params: Record<string, unknown>) =>
  http.get<{ items: TraceRow[] }>('/agent/api/audit/traces', params);

export const getTraceDetail = (traceId: string) =>
  http.get<TraceDetail>(`/agent/api/audit/traces/${encodeURIComponent(traceId)}`);
