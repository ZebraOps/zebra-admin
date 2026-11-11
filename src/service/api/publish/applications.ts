import http from '../../request';

export interface Application {
  id: number;
  repo_id?: number;
  c_name: string;
  e_name: string;
  listen_port?: number;
  health_check_type?: string;
  health_check_url?: string;
  /** 期望状态码：空 = 200-299；可写 200 / 200-299 / 200,204 */
  health_check_expected_status?: string;
  /** 响应体必须包含的字符串（用于 /readyz 返回 {"status":"ok"} 这类约定） */
  health_check_body_contains?: string;
  /** 健康检查请求头，每行 Key: Value */
  health_check_headers?: string;
  description?: string;
  deployment_count?: number;
  /** 镜像名（不含 tag） */
  image_name?: string;
  /** Harbor 项目 */
  harbor_project?: string;
  /** 发布前置阻断项：仓库没模板 / 没 Harbor 项目 / 没镜像名。空数组 = 可发布 */
  publish_blockers?: string[];
  created_at?: string;
  updated_at?: string;
}

type PageResult<T> = { total: number; records: T[] };

export const fetchApplications = (params?: Record<string, unknown>) =>
  http.get<PageResult<Application>>('/cicd/api/applications', params);

export const createApplication = (data: Omit<Application, 'id' | 'created_at' | 'updated_at' | 'deployment_count'>) =>
  http.post<Application>('/cicd/api/applications', data);

export const updateApplication = (id: number, data: Partial<Application>) =>
  http.put<Application>(`/cicd/api/applications/${id}`, data);

export const deleteApplication = (id: number) =>
  http.delete(`/cicd/api/applications/${id}`);

/** 应用部署配置（应用 + 环境 + 构建模板 + 部署模板的纱带） */
export interface ApplicationDeployment {
  id: number;
  application_id: number;
  environment_id: number;
  platform_credential_id?: number | null;
  // 发布源：tag 手选标签 / branch 手选分支 / release 按前缀自动取最新 tag
  build_source?: 'tag' | 'branch' | 'release';
  release_prefix?: string;
  description?: string;
  build_template_id?: number | null;
  deployment_template_id?: number | null;
  /** 健康检查是否覆盖全部 Pod（默认 false：只探一个） */
  health_check_all_pods?: boolean;
  /** 部署失败是否自动回滚上一成功版本（默认 false） */
  auto_rollback_on_failure?: boolean;
  /** 部署目标集群 / 命名空间（跟着「应用 × 环境」走） */
  k8s_cluster_id?: number | null;
  k8s_namespace?: string;
  /** 环境级参数覆盖（JSON 字符串，只写要改的键） */
  params_override?: string;
  created_at?: string;
  updated_at?: string;
}

export type ApplicationDeploymentRequest = Omit<ApplicationDeployment, 'id' | 'created_at' | 'updated_at'>;

/** 根据应用 ID 获取部署配置列表 */
export const listApplicationDeployments = (applicationId: number) =>
  http.get<ApplicationDeployment[]>('/cicd/api/application/template', { application_id: applicationId });

/** 根据环境 ID 获取部署配置列表 */
export const listDeploymentsByEnvironment = (environmentId: number) =>
  http.get<ApplicationDeployment[]>('/cicd/api/application/template/environment', { environment_id: environmentId });

export const getApplicationDeployment = (id: number) =>
  http.get<ApplicationDeployment>(`/cicd/api/application/template/${id}`);

export const createApplicationDeployment = (data: ApplicationDeploymentRequest) =>
  http.post<ApplicationDeployment>('/cicd/api/application/template', data);

export const updateApplicationDeployment = (id: number, data: Partial<ApplicationDeploymentRequest>) =>
  http.put<ApplicationDeployment>(`/cicd/api/application/template/${id}`, data);

export const deleteApplicationDeployment = (id: number) =>
  http.delete(`/cicd/api/application/template/${id}`);

/** 部署配置的变更历史：谁在什么时候把模板/集群/开关改成了什么 */
export interface DeploymentHistoryItem {
  id: number;
  action: 'create' | 'update' | 'copy' | 'delete';
  operator: string;
  summary: string;
  snapshot?: string;
  created_at: string;
}

export const fetchDeploymentHistory = (id: number) =>
  http.get<DeploymentHistoryItem[]>(`/cicd/api/application/template/${id}/history`);

/** 把一条部署配置复制到其它环境（已存在的环境会被跳过，不覆盖） */
export const copyApplicationDeployment = (id: number, targetEnvironmentIds: number[]) =>
  http.post<{ created: number; skipped: number[] }>(
    `/cicd/api/application/template/${id}/copy`,
    { target_environment_ids: targetEnvironmentIds },
  );
