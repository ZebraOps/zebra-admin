import http from '@/service/request';

/** 文档类型：与 RAG 的校验枚举一致 */
export type DocType = 'incident' | 'sop' | 'guide' | 'best_practice';
/**
 * 状态：注意库里除了 schema 允许的三个值，还会有 pipeline 写进去的 `processed`。
 * 前端按实际值展示，不要只认三个——否则那批文档在列表里没有徽标可显示。
 */
export type DocStatus = 'draft' | 'processing' | 'processed' | 'published' | 'archived';

export interface Document {
  doc_id: number;
  title: string;
  content: string;
  doc_type: DocType | string;
  status: DocStatus | string;
  severity?: string | null;
  affected_systems?: string[] | null;
  tags?: string[] | null;
  org_id?: number | null;
  collection_id?: number | null;
  created_by?: number | null;
  ctime?: string;
  utime?: string;
}

export interface DocumentForm {
  title: string;
  content: string;
  doc_type: DocType;
  status?: DocStatus;
  severity?: string | null;
  affected_systems?: string[];
  tags?: string[];
  collection_id?: number | null;
}

export interface DocumentQuery {
  page?: number;
  size?: number;
  doc_type?: string;
  status?: string;
  severity?: string;
  collection_id?: number;
}

export interface PageResult<T> {
  total: number;
  records: T[];
}

/** 文档列表。**没有关键字搜索**（后端只支持类型/状态/级别/集合过滤）。 */
export const listDocuments = (params?: DocumentQuery) =>
  http.get<PageResult<Document>>('/rag/documents', params as Record<string, unknown>);

export const getDocument = (id: number) =>
  http.get<Document>(`/rag/documents/${id}`);

export const createDocument = (body: DocumentForm) =>
  http.post<Document>('/rag/documents', body);

/** 部分更新：只传要改的字段 */
export const updateDocument = (id: number, body: Partial<DocumentForm>) =>
  http.put<Document>(`/rag/documents/${id}`, body);

export const deleteDocument = (id: number) =>
  http.delete(`/rag/documents/${id}`);
