import http from '@/service/request';

/** 知识库集合 */
export interface Collection {
  collection_id: number;
  name: string;
  description?: string | null;
  embedding_model?: string;
  chunk_size?: number;
  chunk_overlap?: number;
  org_id?: number | null;
  created_by?: number | null;
  ctime?: string;
}

export interface CollectionForm {
  name: string;
  description?: string;
  embedding_model?: string;
  chunk_size?: number;
  chunk_overlap?: number;
}

export interface PageResult<T> {
  total: number;
  records: T[];
}

/** 集合列表。分页是 page(1 起)/size —— 与 RBAC 的 current 不同，别混。 */
export const listCollections = (params?: { page?: number; size?: number }) =>
  http.get<PageResult<Collection>>('/rag/collections', params as Record<string, unknown>);

export const createCollection = (body: CollectionForm) =>
  http.post<Collection>('/rag/collections', body);

export const updateCollection = (id: number, body: Partial<CollectionForm>) =>
  http.put<Collection>(`/rag/collections/${id}`, body);

export const deleteCollection = (id: number) =>
  http.delete(`/rag/collections/${id}`);
