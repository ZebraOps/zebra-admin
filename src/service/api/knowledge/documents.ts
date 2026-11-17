import http from '@/service/request';

/** 文档类型：与 RAG 的校验枚举一致 */
export type DocType = 'incident' | 'sop' | 'guide' | 'best_practice';
/**
 * 状态：注意库里除了 schema 允许的三个值，还会有 pipeline 写进去的 `processed`。
 * 前端按实际值展示，不要只认三个——否则那批文档在列表里没有徽标可显示。
 */
// 后端枚举只有这四个（原 processed 已废弃）；processing 是历史遗留值，仅用于展示兼容
export type DocStatus = 'draft' | 'published' | 'archived' | 'failed' | 'processing' | 'processed';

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
  /** 关键字：标题或正文包含（P2 新增，后端 ILIKE） */
  q?: string;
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

/** 上传文件并立即切片入库（PDF / MD / TXT / DOCX）。返回切片数。 */
export const uploadDocument = (file: File, opts: { collection_id: number; doc_type?: string; title?: string; status?: string }) => {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('collection_id', String(opts.collection_id));
  fd.append('doc_type', opts.doc_type || 'sop');
  if (opts.title) fd.append('title', opts.title);
  fd.append('status', opts.status || 'published');
  return http.post<{ doc_id: number; title: string; chunks: number; chars: number; status: string }>('/rag/documents/upload', fd);
};

/** 重新切片入库：发布时调用，否则「发布」只是改了状态，检索不到 */
export const processDocument = (id: number) =>
  http.post<{ doc_id: number; chunks: number }>(`/rag/documents/${id}/process`);

/** 某文档的切片清单：用来解释「录进去了为什么搜不到」 */
export interface ChunkInfo {
  chunk_id: number;
  chunk_index: number;
  chars: number;
  has_embedding: boolean;
  preview: string;
}

export const listChunks = (docId: number) =>
  http.get<ChunkInfo[]>(`/rag/documents/${docId}/chunks`);

export const getChunk = (docId: number, chunkId: number) =>
  http.get<{ chunk_id: number; chunk_index: number; content: string; chars: number; has_embedding: boolean }>(
    `/rag/documents/${docId}/chunks/${chunkId}`,
  );

/** ZIP 批量导入：只认 md/txt/pdf/docx，单文件失败不影响整批 */
export interface ZipResult {
  total: number; ok: number; chunks: number;
  results: { file: string; ok: boolean; doc_id?: number; chunks?: number; chars?: number; error?: string }[];
}

export const uploadZip = (file: File, opts: { collection_id: number; doc_type?: string }) => {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('collection_id', String(opts.collection_id));
  fd.append('doc_type', opts.doc_type || 'sop');
  return http.post<ZipResult>('/rag/documents/upload-zip', fd);
};

/** 版本快照：列表项不带正文（列表页不需要几百 KB 的正文） */
export interface DocumentVersionItem {
  version: number;
  source: 'create' | 'update' | 'backfill' | 'restore' | string;
  change_note?: string | null;
  title?: string | null;
  status?: string | null;
  collection_id?: number | null;
  chars: number;
  created_by?: string | null;
  created_at?: string | null;
}

export interface DocumentVersionDetail extends DocumentVersionItem {
  content: string;
  doc_type?: string | null;
  severity?: string | null;
  tags?: string[] | null;
}

/** 版本历史（倒序，最新在前） */
export const fetchDocumentVersions = (docId: number) =>
  http.get<DocumentVersionItem[]>(`/rag/documents/${docId}/versions`);

/** 某个版本的完整内容 */
export const fetchDocumentVersion = (docId: number, version: number) =>
  http.get<DocumentVersionDetail>(`/rag/documents/${docId}/versions/${version}`);

/** 回滚到某个版本（会重新切片，并新增一条 restore 快照） */
export const restoreDocumentVersion = (docId: number, version: number) =>
  http.post<Document>(`/rag/documents/${docId}/versions/${version}/restore`, {});
