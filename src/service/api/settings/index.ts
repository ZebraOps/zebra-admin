import http, { httpRaw } from '@/service/request';

/** 单项配置。secret 项没有 value，只有 masked_value + has_value */
export interface SettingItem {
  key: string;
  group: string;
  label: string;
  type: 'text' | 'int' | 'float' | 'bool' | 'secret' | 'json';
  secret: boolean;
  description?: string | null;
  choices?: string[] | null;
  value?: string | null;
  masked_value?: string | null;
  has_value?: boolean;
  default_value?: string | null;
  /** 当前值来自哪里：平台配置 / 默认值 */
  source: string;
  /** 改了必须重启服务才生效（如僵死任务阈值） */
  restart_required?: boolean;
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface SettingGroup {
  name: string;
  items: SettingItem[];
}

export interface SettingsPayload {
  /** 每次写入 +1；服务拉到新值后也会带同一个版本号，用它证明「真的生效了」 */
  version: number;
  groups: SettingGroup[];
}

export interface SettingAudit {
  id: number;
  key: string;
  old_value?: string | null;
  new_value?: string | null;
  masked: boolean;
  actor?: string | null;
  created_at: string;
}

export const getSettings = () => http.get<SettingsPayload>('/agent/api/settings');

export const saveSettings = (items: { key: string; value: string | null }[]) =>
  http.put<{ updated: number; keys: string[]; version: number }>('/agent/api/settings', { items });

export const resetSetting = (key: string) =>
  http.post<{ key: string; version: number }>(`/agent/api/settings/${key}/reset`, {});

export const getSettingAudit = (key?: string, limit = 30) =>
  http.get<{ items: SettingAudit[] }>('/agent/api/settings/audit', { params: { key, limit } });

/** RAG 服务自报的生效状态：配置版本号 / 向量模型一致性 / 待重建切片数 */
export interface ServiceHealth {
  status: string;
  config_source?: string;
  config_version?: number | null;
  config_error?: string | null;
  embedding_model?: string;
  embedding_dim?: number;
  stale_chunks?: number;
  embedding_consistent?: boolean;
}

export const getRagHealth = () => httpRaw.get<ServiceHealth>('/rag/health');
