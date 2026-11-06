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
  k8s_cluster_id: number;
  k8s_namespace?: string;
  jenkins_job_name: string;
  harbor_project: string;
  image_name: string;
  deployment_name?: string;
}

export const createDeployTask = (data: CreateDeployTaskRequest) =>
  http.post<{ task_id: number }>('/cicd/api/deploys', data);

export const getDeployTask = (id: number) =>
  http.get<DeployTask>(`/cicd/api/deploys/${id}`);

/** 服务端分页列表（发布中心用，不再依赖 sessionStorage 里的任务 id） */
export const fetchDeployTasks = (params: DeployTaskListParams) =>
  http.get<{ total: number; records: DeployTask[] }>('/cicd/api/deploys', { params });

/** 任务状态时间线，用于详情抽屉 */
export const fetchDeployTaskEvents = (id: number) =>
  http.get<DeployTaskEvent[]>(`/cicd/api/deploys/${id}/events`);

/** 以历史任务为模板重新发布（C18）：新建一条任务，原记录不变 */
export const redeployDeployTask = (id: number) =>
  http.post<DeployTask>(`/cicd/api/deploys/${id}/redeploy`, {});

/** 构建日志（C19）：优先 Jenkins console，取不到时退回本地日志文件 */
export const fetchDeployTaskLogs = (id: number) =>
  http.get<{ log: string; source: string }>(`/cicd/api/deploys/${id}/logs`);
