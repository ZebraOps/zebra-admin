import http from '@/service/request';

export interface AuditLog {
  id: number;
  user: string;
  action: string;
  target_kind: string;
  target: string;
  cluster_id: number;
  server_id: number;
  namespace: string;
  detail: string;
  result: string;
  client_ip: string;
  created_at: string;
}

export interface AuditQuery {
  page?: number;
  size?: number;
  user?: string;
  action?: string;
  cluster_id?: number;
  server_id?: number;
}

export const listAuditLogs = (params?: AuditQuery) =>
  http.get<{ records: AuditLog[]; total: number }>('/cicd/api/audit-logs', params as Record<string, unknown>);

export const listAuditActions = () => http.get<string[]>('/cicd/api/audit-logs/actions');
