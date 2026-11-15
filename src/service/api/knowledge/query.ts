import http from '@/service/request';

/** 检索出处：RAG 返回的 sources 元素，字段可能随版本变化，这里只约束常用的几个 */
export interface Source {
  doc_id?: number;
  title?: string;
  doc_type?: string;
  collection_id?: number;
  chunk_index?: number;
  score?: number;
  content?: string;
  snippet?: string;
  /** 其余字段原样保留，出处展示只依赖上面几个 */
  [key: string]: unknown;
}

export interface QueryResult {
  answer: string;
  sources: Source[];
  /** 拒答：所有片段都低于相似度阈值，服务端没调模型 */
  refused?: boolean;
  /** 拒答时的最高相似度（0–1），用来提示「差多少」 */
  best_score?: number | null;
  query_id: number;
}

export interface QueryRequest {
  question: string;
  collection_ids?: number[];
  doc_types?: string[];
  top_k?: number;
  /** 相似度下限覆盖，仅调试/评测用；不传走服务端配置 */
  min_score?: number;
}

/** 知识检索：问题进、答案 + 出处出。耗时为模型生成时间，可能十几秒，前端要给 loading。 */
export const askKnowledge = (body: QueryRequest) =>
  http.post<QueryResult>('/rag/query', body);

/** 召回调试：只检索不生成，返回相似度（1 - 余弦距离），用来解释「为什么这条没召回」 */
export interface DebugHit {
  doc_id: number;
  title: string;
  collection_id?: number | null;
  chunk_index?: number;
  /** 余弦相似度，0–1，越大越像 */
  score: number;
  chars: number;
  preview: string;
}

export interface DebugResult {
  question: string;
  took_ms: number;
  top_k: number;
  hits: DebugHit[];
}

export const debugSearch = (params: { q: string; collection_id?: number; top_k?: number }) =>
  http.get<DebugResult>('/rag/search', params as Record<string, unknown>);