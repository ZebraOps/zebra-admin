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
  /** 本次回答的模型用量（流式与非流式都返回） */
  usage?: QueryUsage;
}

/** 模型用量：用来核对成本，也用来解释「为什么这次回答慢」 */
export interface QueryUsage {
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  total_tokens?: number | null;
  model?: string;
  stream?: boolean;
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

/**
 * 流式问答（SSE）。
 *
 * 为什么不用 axios：axios 的浏览器适配不做流式读取，拿不到「逐字出现」的效果。
 * 这里用 fetch + ReadableStream 手工解 SSE，事件与服务端约定：
 *   sources → 出处（先给，用户能立刻看到在查什么）
 *   delta   → 文本片段
 *   refused → 拒答（没有资料）
 *   done    → 结束（带 query_id）
 *   error   → 失败
 */
export interface StreamHandlers {
  onSources?: (sources: Source[]) => void;
  onDelta?: (text: string) => void;
  onRefused?: (payload: { answer?: string; best_score?: number }) => void;
  onDone?: (payload: { query_id?: number | null; usage?: QueryUsage }) => void;
  onError?: (message: string) => void;
}

export const askKnowledgeStream = async (
  body: QueryRequest,
  handlers: StreamHandlers,
  signal?: AbortSignal
) => {
  const token = (window.localStorage.getItem('zebra_admin_token') || '').replace(/^"|"$/g, '');
  const resp = await fetch('/rag/query/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body),
    signal
  });
  if (!resp.ok || !resp.body) {
    handlers.onError?.(`HTTP ${resp.status}`);
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  // SSE 用空行分隔事件；这里用 String.fromCharCode(10) 而不是字面量，避免被转义搞坏
  const NL = String.fromCharCode(10);
  const SEP = NL + NL;
  let buf = '';

  const dispatch = (event: string, data: string) => {
    let payload: any = {};
    try { payload = data ? JSON.parse(data) : {}; } catch { return; }
    if (event === 'sources') handlers.onSources?.(payload.sources || []);
    else if (event === 'delta') handlers.onDelta?.(payload.text || '');
    else if (event === 'refused') handlers.onRefused?.(payload);
    else if (event === 'done') handlers.onDone?.(payload);
    else if (event === 'error') handlers.onError?.(payload.message || '生成失败');
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx = buf.indexOf(SEP);
    while (idx >= 0) {
      const raw = buf.slice(0, idx);
      buf = buf.slice(idx + SEP.length);
      let event = 'message';
      const dataLines: string[] = [];
      raw.split(NL).forEach((line) => {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
      });
      dispatch(event, dataLines.join(NL));
      idx = buf.indexOf(SEP);
    }
  }
};

/** 问答反馈：rating 1=有用 -1=没用。query_id 来自流式 done 事件 */
export const submitQueryFeedback = (queryId: number, rating: 1 | -1, comment?: string) =>
  http.post<{ query_id: number; rating: number }>(`/rag/query/${queryId}/feedback`, { rating, comment });

export interface FeedbackCase {
  query_id: number;
  question: string;
  answer: string;
  rating: number;
  comment?: string | null;
  expect_docs: string[];
  tokens?: { prompt?: number | null; completion?: number | null };
  asked_at?: string | null;
}

/** 把反馈导出成评测用例候选（差评默认） */
export const getFeedbackCases = (rating: 1 | -1 = -1, limit = 50) =>
  http.get<FeedbackCase[]>('/rag/query/feedback/cases', { params: { rating, limit } });

export const getFeedbackStats = () =>
  http.get<{ total_queries: number; rated: number; up: number; down: number; up_rate: number | null; tokens_total: number; tokens_avg: number | null }>(
    '/rag/query/feedback/stats',
  );

/** 质量看板：按天聚合 */
export interface DailyMetric {
  day: string;
  queries: number;
  refused: number;
  refused_rate: number | null;
  avg_top_score: number | null;
  avg_hits: number | null;
  p50_ms: number | null;
  p95_ms: number | null;
  tokens: number;
  up: number;
  down: number;
}

export interface MetricsWindow {
  queries: number;
  refused_rate: number | null;
  avg_top_score: number | null;
  p95_ms: number | null;
}

export interface MetricsSummary {
  window_days: number;
  current: MetricsWindow;
  previous: MetricsWindow;
  delta: { refused_rate: number | null; avg_top_score: number | null; p95_ms: number | null };
  total_rows: number;
}

export const getDailyMetrics = (days = 14) => http.get<DailyMetric[]>('/rag/metrics/daily', { params: { days } });
export const getMetricsSummary = (days = 7) => http.get<MetricsSummary>('/rag/metrics/summary', { params: { days } });
