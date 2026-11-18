import http from '../../request';

export interface LinuxMachine {
  id: number;
  name: string;
  description?: string;
  host: string;
  port: number;
  username: string;
  auth_type?: string;
  password?: string;
  private_key?: string;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

type PageResult<T> = { total: number; records: T[] };

export interface DockerContainer {
  id: string;
  names: string[];
  image: string;
  command?: string;
  status: string;
  ports?: string;
  labels?: string;
  created_at?: string;
}

export const fetchLinuxMachines = (params?: Record<string, unknown>) =>
  http.get<PageResult<LinuxMachine>>('/cicd/api/linux-machines', params);

export const fetchLinuxMachineById = (id: number) =>
  http.get<LinuxMachine>(`/cicd/api/linux-machines/${id}`);

export const createLinuxMachine = (data: Omit<LinuxMachine, 'id' | 'created_at' | 'updated_at'>) =>
  http.post<LinuxMachine>('/cicd/api/linux-machines', data);

export const updateLinuxMachine = (id: number, data: Partial<LinuxMachine>) =>
  http.put<LinuxMachine>(`/cicd/api/linux-machines/${id}`, data);

export const deleteLinuxMachine = (id: number) =>
  http.delete(`/cicd/api/linux-machines/${id}`);

/** 测试 Linux 主机 SSH 连通性 */
export const testLinuxConnection = (id: number) =>
  http.post<{ message: string }>(`/cicd/api/linux-machines/${id}/connect`);

/** 获取主机上的 Docker 容器列表 */
export const listLinuxContainers = (id: number) =>
  http.get<DockerContainer[]>(`/cicd/api/linux-machines/${id}/containers`);

/** 在容器中执行命令 */
export const execContainerCommand = (serverId: number, containerId: string, command: string) =>
  http.post<{ output: string; error?: string }>(
    `/cicd/api/servers/${serverId}/containers/${containerId}/exec`,
    { command }
  );

/** 容器日志（docker logs --tail） */
export const fetchContainerLogs = (
  machineId: number,
  containerId: string,
  opts?: { tail?: number; since?: number }
) =>
  http.get<{ content: string; since: number }>(
    `/cicd/api/linux-machines/${machineId}/containers/${containerId}/logs`,
    { tail: opts?.tail ?? 500, since: opts?.since ?? 0 }
  );


/** 主机指标（SSH 采集） */
export interface HostMetrics {
  os: string;
  uptime_sec: number;
  uptime: string;
  cores: number;
  load1: number;
  load5: number;
  load15: number;
  mem_total_bytes: number;
  mem_used_bytes: number;
  mem_avail_bytes: number;
  disk_total_bytes: number;
  disk_used_bytes: number;
  disk_free_bytes: number;
  cpu_usage_pct: number;
  container_count: number;
  error?: string;
}

export const getHostMetrics = (id: number) => http.get<HostMetrics>(`/cicd/api/linux-machines/${id}/metrics`);

/** 容器 start/stop/restart */
export const containerAction = (id: number, cid: string, action: 'start' | 'stop' | 'restart') =>
  http.post<{ output: string }>(`/cicd/api/linux-machines/${id}/containers/${encodeURIComponent(cid)}/${action}`, {});

/** 批量命令 */
export interface BatchResult {
  server_id: number;
  server_name: string;
  host: string;
  output: string;
  error?: string;
  duration_ms: number;
}

/**
 * 批量命令是两段式：先预览（不连机器），拿到一次性确认码；再带确认码执行。
 * 后端会校验「同一批机器 + 同一条命令 + 5 分钟内 + 未使用」，挡住发错机器组的手滑。
 */
export const batchCommandPreview = (serverIds: number[], command: string, timeoutS = 60) =>
  http.post<{ preview: BatchResult[]; confirm_token: string; expires_in: number; note: string }>(
    '/cicd/api/linux-machines/batch-command',
    { server_ids: serverIds, command, timeout_s: timeoutS, dry_run: true },
  );

export const batchCommand = (serverIds: number[], command: string, confirmToken: string, timeoutS = 60) =>
  http.post<BatchResult[]>('/cicd/api/linux-machines/batch-command', {
    server_ids: serverIds,
    command,
    timeout_s: timeoutS,
    confirm_token: confirmToken,
  });
