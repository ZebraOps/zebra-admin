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
  query_id: number;
}

export interface QueryRequest {
  question: string;
  collection_ids?: number[];
  doc_types?: string[];
  top_k?: number;
}

/** 知识检索：问题进、答案 + 出处出。耗时为模型生成时间，可能十几秒，前端要给 loading。 */
export const askKnowledge = (body: QueryRequest) =>
  http.post<QueryResult>('/rag/query', body);
