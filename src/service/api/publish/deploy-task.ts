import http from '../../request';

export interface DeployTask {
  id: number;
  project_id: number;
  env_id: number;
  git_ref?: string;
  image_tag?: string;
  status?: string;
  /** 最近一次状态说明/失败原因（C13 起由后端落库，页面直接展示） */
  message?: string;
  /** 本次发布对应的 Jenkins 构建号（C19：取构建日志用） */
  jenkins_build_number?: number;
  /** 批量发布：同批次共用 batch_id，按 batch_seq 串行执行 */
  batch_id?: string;
  batch_seq?: number;
  batch_on_failure?: 'stop' | 'continue';
  k8s_cluster_id?: number;
  k8s_namespace?: string;
  jenkins_job_name?: string;
  harbor_project?: string;
  image_name?: string;
  deployment_name?: string;
  log_path?: string;
  started_at?: string;
  finished_at?: string;
  created_at?: string;
  updated_at?: string;
  /** 发起人（网关身份） */
  operator?: string;
  /** 本次部署改动的 K8s 资源（JSON 字符串） */
  changes?: string;
  /** 非 0 表示这是一次回滚，值是源任务 id */
  rollback_from?: number;
  /** 这次发布实际生效的构建参数快照（JSON 字符串，键值对） */
  build_params?: string;
  /** 这次发布实际生效的部署参数快照（JSON 字符串，键值对） */
  deploy_params?: string;
  /** 回滚任务跳过 Jenkins 构建 */
  skip_build?: boolean;
}

export interface DeployTaskEvent {
  id: number;
  task_id: number;
  /** 迁移前状态，第一笔创建事件为空串 */
  from: string;
  /** 迁移后状态 */
  to: string;
  message: string;
  created_at: string;
}

export interface DeployTaskListParams {
  status?: string;
  project_id?: number;
  env_id?: number;
  page?: number;
  size?: number;
}

export interface CreateDeployTaskRequest {
  project_id: number;
  env_id: number;
  git_ref: string;
  /** 集群/命名空间可由部署配置带出；传了就以传的为准 */
  k8s_cluster_id?: number;
  k8s_namespace?: string;
  deployment_name?: string;
}

export const createDeployTask = (data: CreateDeployTaskRequest) =>
  http.post<{ task_id: number }>('/cicd/api/deploys', data);

export const getDeployTask = (id: number) =>
  http.get<DeployTask>(`/cicd/api/deploys/${id}`);

/** 服务端分页列表（发布中心用，不再依赖 sessionStorage 里的任务 id） */
export const fetchDeployTasks = (params: DeployTaskListParams) =>
  // http.get 的第二个参数直接就是 query；之前包了一层 { params }，
  // 结果后端收到的是 params[page]=1 这种，分页和筛选一直是静默失效的。
  http.get<{ total: number; records: DeployTask[] }>('/cicd/api/deploys', { ...params } as Record<string, unknown>);

/** 任务状态时间线，用于详情抽屉 */
export const fetchDeployTaskEvents = (id: number) =>
  http.get<DeployTaskEvent[]>(`/cicd/api/deploys/${id}/events`);

/** 以历史任务为模板重新发布（C18）：新建一条任务，原记录不变 */
export const redeployDeployTask = (id: number) =>
  http.post<DeployTask>(`/cicd/api/deploys/${id}/redeploy`, {});

/** 构建日志（C19）：优先 Jenkins console，取不到时退回本地日志文件 */
export const fetchDeployTaskLogs = (id: number) =>
  http.get<{ log: string; source: string }>(`/cicd/api/deploys/${id}/logs`);

/** 发布前参数解析：应用 × 环境 → Jenkins 任务、模板、镜像 */
export interface DeployPreflight {
  application_id: number;
  application_name: string;
  repo_id: number;
  repo_name: string;
  env_id: number;
  env_name: string;
  config_id: number;
  build_source: string;
  // 发布源为 release 时的 tag 前缀（后端据此自动取最新标签）
  release_prefix?: string;
  build_template_id: number;
  build_template_name: string;
  jenkins_job_name: string;
  deployment_template_id: number;
  deployment_template_name: string;
  k8s_cluster_id: number;
  k8s_cluster_name: string;
  k8s_namespace: string;
  harbor_project: string;
  image_name: string;
  deployment_name: string;
  ready: boolean;
  /** 阻断项：不补齐就发不出去 */
  blockers: string[];
  /** 提示项：能发，但用的是回退配置 */
  warnings: string[];
}

export const fetchDeployPreflight = (applicationId: number, envId: number) =>
  // 注意：本项目的 http.get 第二个参数就是 query 本身，不要再包一层 { params }
  http.get<DeployPreflight>('/cicd/api/deploys/preflight', {
    application_id: applicationId,
    env_id: envId,
  });

/** 上一个成功版本（一键回滚的目标）；没有则返回 null */
export const fetchPreviousSuccess = (id: number) =>
  http.get<DeployTask | null>(`/cicd/api/deploys/${id}/previous-success`);

/** 一键回滚：target='previous' 回滚到上一个成功版本，否则回到该任务自身的镜像 */
export const rollbackDeployTask = (id: number, target: 'previous' | 'self' = 'previous') =>
  http.post<DeployTask>(`/cicd/api/deploys/${id}/rollback?target=${target}`, {});

export interface DeployPreviewChange {
  kind: string;
  namespace?: string;
  name: string;
  action: string;
  before?: string;
  after?: string;
}

export interface DeployPreview {
  changes: DeployPreviewChange[];
  warnings: string[];
  preview_tag: string;
  /** 渲染后的最终 YAML（改模板前先看这个） */
  manifest?: string;
  /** 模板里写了但变量表没有的占位符 */
  unresolved?: string[];
}

/** 发布前预览：服务端渲染模板 + 对 Deployment 做 dry-run，不改集群 */
export const previewDeploy = (params: {
  project_id: number;
  env_id: number;
  k8s_cluster_id?: number;
  k8s_namespace?: string;
  deployment_name?: string;
  image_tag?: string;
}) => http.post<DeployPreview>('/cicd/api/deploys/preview', params);

export interface DeployVersion {
  id: number;
  image_tag: string;
  operator: string;
  jenkins_build_number: number;
  finished_at: string;
}

/** 同应用同环境的历史成功版本（回滚到任意版本用） */
export const fetchDeployVersions = (id: number) =>
  http.get<DeployVersion[]>(`/cicd/api/deploys/${id}/versions`);

/** 取消进行中的任务（协作式：worker 在阶段边界退出） */
/** 选完应用+环境后，按部署配置的构建源拉分支或标签 */
export interface GitRefOption {
  name: string;
  default?: boolean;
  commit?: string;
}

export const fetchGitRefs = (
  applicationId: number,
  envId: number,
  opts?: { kind?: 'branch' | 'tag'; search?: string },
) => http.get<{ kind: 'branch' | 'tag'; refs: GitRefOption[] }>('/cicd/api/deploys/git-refs', {
  application_id: applicationId,
  env_id: envId,
  ...(opts?.kind ? { kind: opts.kind } : {}),
  ...(opts?.search ? { search: opts.search } : {}),
});

/** 批量发布：多个应用发到同一环境，按给定顺序串行执行 */
export interface BatchRequest {
  env_id: number;
  application_ids: number[];
  on_failure?: 'stop' | 'continue';
  git_ref?: string;
}

export interface BatchSummary {
  total: number;
  success: number;
  failed: number;
  running: number;
  waiting: number;
}

export interface BatchDetail {
  batch_id: string;
  tasks: DeployTask[];
  summary: BatchSummary;
}

export const createDeployBatch = (data: BatchRequest) =>
  http.post<{ batch_id: string; task_ids: number[]; count: number }>('/cicd/api/deploys/batch', data);

export const fetchDeployBatch = (batchId: string) =>
  http.get<BatchDetail>(`/cicd/api/deploys/batch/${batchId}`);

/** 从失败处重试：只重跑没成功的任务，已上线的不动 */
export const retryDeployBatch = (batchId: string, fromSeq?: number) =>
  http.post<{ retried: number; first_task_id: number }>(`/cicd/api/deploys/batch/${batchId}/retry`, { from_seq: fromSeq ?? 0 });

/** 调整批次顺序（仅未成功的任务可调） */
export const reorderDeployBatch = (batchId: string, taskIds: number[]) =>
  http.post<{ message: string }>(`/cicd/api/deploys/batch/${batchId}/reorder`, { task_ids: taskIds });

export const cancelDeployBatch = (batchId: string) =>
  http.post<{ cancelled: number }>(`/cicd/api/deploys/batch/${batchId}/cancel`, {});

export const cancelDeployTask = (id: number) =>
  http.post<{ task_id: number; status: string }>(`/cicd/api/deploys/${id}/cancel`, {});

/** 内容级差异：本次发布的渲染快照 vs 上一次成功发布（apply 之前就存下来了） */
export interface ReleaseDiffRow {
  kind: string;
  namespace: string;
  name: string;
  action: 'created' | 'updated' | 'removed' | string;
  before?: string;
  after?: string;
}

export const fetchReleaseDiff = (id: number) =>
  http.get<{ task_id: number; changes: ReleaseDiffRow[]; count: number }>(
    `/cicd/api/deploys/${id}/diff`
  );

/** 生产发布审批：待审批列表 / 批准 / 拒绝 */
export interface DeployApproval {
  id: number;
  task_id: number;
  requested_by: string;
  requested_at: string;
  expires_at: string;
  decided_by?: string;
  decided_at?: string | null;
  decision: 'pending' | 'approved' | 'rejected' | 'expired' | string;
  reason?: string;
}

export const fetchApprovals = (status?: string) =>
  http.get<{ approvals: DeployApproval[]; count: number }>(
    '/cicd/api/approvals',
    status ? { status } : undefined
  );

export const fetchTaskApproval = (id: number) =>
  http.get<DeployApproval | null>(`/cicd/api/deploys/${id}/approval`);

export const approveTask = (id: number) =>
  http.post<{ task_id: number; approved: boolean }>(`/cicd/api/deploys/${id}/approve`, {});

export const rejectTask = (id: number, reason: string) =>
  http.post<{ task_id: number; approved: boolean }>(`/cicd/api/deploys/${id}/reject`, { reason });

/** 测试通知：按当前配置真发一条到飞书群，失败原因原样返回 */
export const testNotify = () =>
  http.post<{ sent: boolean }>('/cicd/api/notify/test', {});
