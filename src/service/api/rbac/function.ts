import http from '../../request';

export interface FunctionItem {
  func_id: number;
  func_name: string;
  uri?: string;
  status?: string;
  method_type?: string;
  group?: string;
  group_id: number;
  ctime?: string;
  utime?: string;
}

export interface FunctionForm {
  func_name: string;
  uri?: string;
  status?: string;
  method_type?: string;
  group_id: number;
}

export const fetchFunctions = (params?: Record<string, unknown>) =>
  http.get<{ total: number; records: FunctionItem[] }>('/rbac/functions', params);

export const createFunction = (data: FunctionForm) =>
  http.post<FunctionItem>('/rbac/functions', data);

export const updateFunction = (id: number, data: Partial<FunctionForm>) =>
  http.put<FunctionItem>(`/rbac/functions/${id}`, data);

export const deleteFunction = (id: number) =>
  http.delete(`/rbac/functions/${id}`);

export interface SyncFunctionItem {
  func_name: string;
  uri: string;
  method_type: string;
  group_name: string;
}

export interface SyncFunctionResult {
  created: number;
  updated: number;
  skipped: number;
}

export const syncFunctions = (items: SyncFunctionItem[]) =>
  http.post<SyncFunctionResult>('/rbac/functions/sync', items);

// ZebraCICD 的运行时路由清单（同步功能用，避免手写清单失真）
export const fetchCicdRoutes = () =>
  http.get<Array<{ func_name: string; uri: string; method_type: string; group_name: string }>>(
    '/cicd/api/meta/routes'
  );
