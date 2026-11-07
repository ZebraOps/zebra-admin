import http from '../../request';

export type GitDeployType = 'local' | 'cloud';
export type GitPlatform = 'gitlab' | 'github' | 'gitee' | 'gitea' | 'other';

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
