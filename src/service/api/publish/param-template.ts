import http from '../../request';

/** 参数模板项：模板里 {{KEY}} 的取值定义 */
export interface ParamItem {
  key: string;
  label?: string;
  type?: 'string' | 'number' | 'bool';
  default?: string;
  required?: boolean;
  enum?: string[];
  description?: string;
}

/** 参数模板：一组可复用的键值（构建参数 / 部署参数） */
export interface ParamTemplate {
  id: number;
  name: string;
  kind: 'build' | 'deployment';
  description?: string;
  items: ParamItem[];
  creator?: string;
  updater?: string;
  created_at?: string;
  updated_at?: string;
}

type PageResult<T> = { total: number; records: T[] };

export const fetchParamTemplates = (params?: Record<string, unknown>) =>
  http.get<PageResult<ParamTemplate>>('/cicd/api/param-templates', params);

export const fetchParamTemplate = (id: number) =>
  http.get<ParamTemplate>(`/cicd/api/param-templates/${id}`);

export const createParamTemplate = (data: Omit<ParamTemplate, 'id' | 'created_at' | 'updated_at' | 'creator' | 'updater'>) =>
  http.post<ParamTemplate>('/cicd/api/param-templates', data);

export const updateParamTemplate = (id: number, data: Partial<ParamTemplate>) =>
  http.put<ParamTemplate>(`/cicd/api/param-templates/${id}`, data);

export const deleteParamTemplate = (id: number) =>
  http.delete(`/cicd/api/param-templates/${id}`);

/** 参数模板的历史版本（每次修改前自动快照） */
export interface ParamTemplateHistoryRow {
  id: number;
  template_id: number;
  version: number;
  name: string;
  item_count: number;
  operator: string;
  note: string;
  created_at: string;
}

export const fetchParamTemplateHistory = (id: number) =>
  http.get<ParamTemplateHistoryRow[]>(`/cicd/api/param-templates/${id}/history`);

export const restoreParamTemplate = (id: number, historyId: number) =>
  http.post<ParamTemplate>(`/cicd/api/param-templates/${id}/history/${historyId}/restore`, {});
