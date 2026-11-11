import http from '../../request';

export interface ImageRegistry {
  id: number;
  name: string;
  url: string;
  /** 集群内可达地址：部署清单里用的 registry（留空则与 url 相同） */
  pull_url?: string;
  /** 构建机推送地址（如 localhost:5000），留空则与 url 相同 */
  push_url?: string;
  username?: string;
  description?: string;
  createdAt?: string;
}

export const fetchImageRegistries = (params?: Record<string, unknown>) =>
  http.get<{ total: number; records: ImageRegistry[] }>('/cicd/api/image-registries', params);

export const createImageRegistry = (data: { name: string; url: string; pull_url?: string; push_url?: string; username?: string; password?: string; description?: string }) =>
  http.post<ImageRegistry>('/cicd/api/image-registries', data);

export const updateImageRegistry = (id: number, data: Partial<ImageRegistry>) =>
  http.put<ImageRegistry>(`/cicd/api/image-registries/${id}`, data);

export const deleteImageRegistry = (id: number) =>
  http.delete(`/cicd/api/image-registries/${id}`);
