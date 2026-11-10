import http from '../../request';

export type GitDeployType = 'local' | 'cloud';
export type GitPlatform = 'gitlab' | 'github' | 'gitee' | 'gitea' | 'other';

/** 后端 provider 真正实现了接口的四个平台：浏览项目 / 列分支 / 导入 / 整站同步都走同一套。
 *  前端凡是按平台过滤或置灰的地方都用这个常量，别各自硬编码 'gitlab'。 */
export const SUPPORTED_GIT_PLATFORMS: GitPlatform[] = ['gitlab', 'github', 'gitee', 'gitea'];

export interface GitServer {
  id?: number;
  name: string;
  deploy_type: GitDeployType;
  platform: GitPlatform;
  api_url: string;
  web_url?: string;
  username?: string;
  /** 只在提交时携带；列表接口永远返回空 */
  token?: string;
  has_token?: boolean;
  default_branch?: string;
  insecure_skip_verify?: boolean;
  description?: string;
  status?: string;
  last_test_at?: string;
  last_test_ok?: boolean;
  last_test_msg?: string;
}

export interface GitProbeResult {
  ok: boolean;
  message: string;
  latency_ms: number;
  account?: string;
  api_url: string;
}

export const fetchGitServers = (params?: Record<string, unknown>) =>
  http.get<{ total: number; records: GitServer[] }>('/cicd/api/git-servers', params);

export const createGitServer = (data: GitServer) =>
  http.post<GitServer>('/cicd/api/git-servers', data);

export const updateGitServer = (id: number, data: Partial<GitServer>) =>
  http.put<GitServer>(`/cicd/api/git-servers/${id}`, data);

export const deleteGitServer = (id: number) =>
  http.delete(`/cicd/api/git-servers/${id}`);

/** 测试已保存的配置（结果会写回该行的最近测试） */
export const testGitServer = (id: number) =>
  http.post<GitProbeResult>(`/cicd/api/git-servers/${id}/test`, {});

/** 表单里还没保存时先测一把：token 留空且带 id 的，后端用库里已存的令牌 */
export const testGitServerDraft = (data: GitServer & { id?: number }) =>
  http.post<GitProbeResult>('/cicd/api/git-servers/test', data);

/** 从该站点同步项目到「项目管理 → 项目列表」（按站点内项目 ID 认领，幂等） */
export interface SyncReposResult {
  fetched: number;
  created: number;
  updated: number;
  skipped: number;
  details?: string[];
}

export const syncGitServerRepos = (id: number) =>
  http.post<SyncReposResult>(`/cicd/api/git-servers/${id}/sync-repos`, {});

/** 站点里的项目（导入用，服务端分页 + 关键字搜索） */
export interface RemoteProject {
  external_id: number;
  name: string;
  path: string;
  full_path: string;
  description: string;
  http_url: string;
  default_branch: string;
  imported: boolean;
}

export const fetchGitProjects = (
  serverId: number,
  params: { search?: string; page?: number; size?: number },
) => http.get<{ records: RemoteProject[]; total: number; page: number; size: number }>(
  `/cicd/api/git-servers/${serverId}/projects`, params,
);

/** 把选中的站点项目导入项目列表（已存在的按项目路径更新元信息） */
/** 单个项目详情：新建仓库时选完项目自动带出地址/名称/语言等 */
export interface GitProjectDetail {
  full_path: string;
  name: string;
  e_name: string;
  http_url: string;
  ssh_url: string;
  description: string;
  default_branch: string;
  language: string;
  external_id: number;
}

export const fetchGitProject = (serverId: number, path: string) =>
  http.get<GitProjectDetail>(`/cicd/api/git-servers/${serverId}/project`, { path });

export const importGitProjects = (serverId: number, projectPaths: string[]) =>
  http.post<SyncReposResult>(`/cicd/api/git-servers/${serverId}/import-repos`, { project_paths: projectPaths });
