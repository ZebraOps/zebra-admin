import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, Collapse, Drawer, Empty, Form, Input, Progress, Select, Space, Spin, Table, Tabs, Tag, Typography, message } from 'antd';
import { BugOutlined, DislikeOutlined, LikeOutlined, SearchOutlined } from '@ant-design/icons';
import ReactMarkdown from 'react-markdown';
import * as queryApi from '@/service/api/knowledge/query';
import KnowledgeQuality from './quality';
import * as docsApi from '@/service/api/knowledge/documents';
import * as collApi from '@/service/api/knowledge/collections';
import type { Source } from '@/service/api/knowledge/query';
import type { Collection } from '@/service/api/knowledge/collections';

const TOP_K_OPTIONS = [
  { label: '快（5 条）', value: 5 },
  { label: '标准（10 条）', value: 10 },
  { label: '细（20 条）', value: 20 },
];

const DOC_TYPE_LABEL: Record<string, string> = {
  sop: 'SOP',
  incident: '故障复盘',
  guide: '操作指南',
  best_practice: '最佳实践',
};

/** 相似度配色：≥0.5 绿、≥0.25 黄、其余灰。余弦相似度，越大越像。 */
const scoreColor = (v: number) => (v >= 0.5 ? 'var(--zb-success)' : v >= 0.25 ? 'var(--zb-warning)' : 'var(--zb-text-3)');

export default function KnowledgeSearch() {
  const [form] = Form.useForm<{ question: string; collection_ids?: number[]; top_k: number }>();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<queryApi.QueryResult | null>(null);
  // 反馈状态按 query_id 记：换了问题必须重置，否则会显示上一条的「已反馈」
  const [feedback, setFeedback] = useState<{ queryId: number; rating: 1 | -1 } | null>(null);
  const [streamId, setStreamId] = useState<number | null>(null);
  const [streamUsage, setStreamUsage] = useState<queryApi.QueryUsage | null>(null);
  const [fbCases, setFbCases] = useState<queryApi.FeedbackCase[] | null>(null);
  const [fbOpen, setFbOpen] = useState(false);
  // 流式：答案边生成边显示；sources 先到，用户能立刻看出在查什么
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [streamFirstAt, setStreamFirstAt] = useState<number | null>(null);
  const [sources, setSources] = useState<queryApi.Source[]>([]);
  const [refused, setRefused] = useState(false);
  const ctrlRef = useRef<AbortController | null>(null);

  // 展示用的统一视图：流式过程中 result 还是空的，但已经有 sources 和逐字答案了。
  // 这样渲染逻辑不用写两套（一次性返回 / 流式），少一半分支就少一半 bug。
  const view = useMemo<queryApi.QueryResult | null>(() => {
    if (result) return result;
    if (!streaming && !streamText && sources.length === 0) return null;
    return {
      answer: streamText,
      sources,
      refused,
      query_id: streamId ?? 0,
      usage: streamUsage ?? undefined,
    } as queryApi.QueryResult;
  }, [result, streaming, streamText, sources, refused, streamId, streamUsage]);
  const [asked, setAsked] = useState('');
  const [collections, setCollections] = useState<Collection[]>([]);
  const [collLoading, setCollLoading] = useState(true);
  const [collError, setCollError] = useState('');
  const [docOpen, setDocOpen] = useState(false);
  const [docDetail, setDocDetail] = useState<docsApi.Document | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  // 召回调试：只检索不生成，看相似度
  const [debugForm] = Form.useForm<{ q: string; collection_id?: number; top_k: number }>();
  const [debugLoading, setDebugLoading] = useState(false);
  const [debug, setDebug] = useState<queryApi.DebugResult | null>(null);

  const openFbCases = async () => {
    setFbCases(null);
    setFbOpen(true);
    try {
      const res = await queryApi.getFeedbackCases(-1, 100);
      setFbCases(res ?? []);
    } catch (e) {
      setFbCases([]);
      message.error('读取评测候选失败：' + ((e as Error)?.message || '未知错误'));
    }
  };

  const copyCases = async () => {
    const rows = (fbCases ?? []).map((c) => ({
      question: c.question,
      expect_docs: c.expect_docs,
      note: c.comment || '',
    }));
    try {
      await navigator.clipboard.writeText(JSON.stringify(rows, null, 2));
      message.success(`已复制 ${rows.length} 条候选用例，粘进 kb-eval 的用例集后人工确认 expect_docs`);
    } catch {
      message.error('复制失败，请手动选择文本');
    }
  };

  const sendFeedback = async (queryId: number, rating: 1 | -1) => {
    try {
      await queryApi.submitQueryFeedback(queryId, rating);
      setFeedback({ queryId, rating });
      message.success(rating === 1 ? '已记录：有用' : '已记录：没用（可导出为评测候选）');
    } catch (e) {
      message.error('反馈提交失败：' + ((e as Error)?.message || '未知错误'));
    }
  };

  const loadCollections = useCallback(async () => {
    setCollLoading(true);
    setCollError('');
    try {
      const res = await collApi.listCollections({ page: 1, size: 100 });
      setCollections(res?.records ?? []);
    } catch (e: unknown) {
      // 403 不是「没有知识库」，而是「没被分配任何集合」——两种情况必须分开报
      const msg = (e as { message?: string })?.message || '';
      setCollError(msg.includes('未被分配') ? '当前账号未被分配任何知识库集合，请联系管理员授权' : '知识库服务不可用');
    } finally {
      setCollLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCollections();
  }, [loadCollections]);

  const collName = useMemo(() => {
    const map: Record<number, string> = {};
    collections.forEach((c) => { map[c.collection_id] = c.name; });
    return map;
  }, [collections]);

  // 流式问答：先拿出处，再逐字吐答案。
  // 保留 ctrlRef 是为了切页/重新提问时能中断上一条流，避免两段答案叠在一起。
  const ask = async () => {
    const values = await form.validateFields();
    if (!values.question?.trim()) return;
    if (ctrlRef.current) ctrlRef.current.abort();
    const controller = new AbortController();
    ctrlRef.current = controller;
    const t0 = performance.now();
    setStreaming(true);
    setStreamText('');
    setStreamFirstAt(null);
    setResult(null);
    setSources([]);
    setRefused(false);
    setAsked(values.question.trim());
    let acc = '';
    let firstAt: number | null = null;
    try {
      await queryApi.askKnowledgeStream(
        {
          question: values.question.trim(),
          collection_ids: values.collection_ids?.length ? values.collection_ids : undefined,
          top_k: values.top_k ?? 10,
        },
        {
          onSources: (srcs) => setSources(srcs ?? []),
          onDelta: (text) => {
            if (firstAt === null) {
              firstAt = performance.now();
              setStreamFirstAt(Math.round((firstAt - t0) / 100) / 10);
            }
            acc += text;
            setStreamText(acc);
          },
          onRefused: (payload) => {
            setRefused(true);
            setStreamText(payload.answer || '');
          },
          onDone: (payload) => {
            setStreaming(false);
            // done 里才有 query_id 和 token 用量：反馈按钮要靠 query_id 才能落库
            if (payload?.query_id) {
              setFeedback(null);
              setStreamId(payload.query_id);
              setStreamUsage(payload.usage ?? null);
            }
          },
          onError: (msg) => { setStreaming(false); message.error(msg); },
        },
        controller.signal
      );
    } catch (e: unknown) {
      if ((e as { name?: string })?.name !== 'AbortError') {
        message.error((e as { message?: string })?.message || '检索失败');
      }
    } finally {
      setStreaming(false);
    }
  };

  const runDebug = async () => {
    const v = await debugForm.validateFields();
    if (!v.q?.trim()) return;
    setDebugLoading(true);
    try {
      // 只召回、不生成：调 top_k 时不必每次都等模型
      const res = await queryApi.debugSearch({
        q: v.q.trim(),
        collection_id: v.collection_id,
        top_k: v.top_k ?? 10,
      });
      setDebug(res);
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '召回失败');
      setDebug(null);
    } finally {
      setDebugLoading(false);
    }
  };

  const openSource = async (src: Source) => {
    if (!src.doc_id) return;
    setDocOpen(true);
    setDocLoading(true);
    setDocDetail(null);
    try {
      const doc = await docsApi.getDocument(src.doc_id);
      setDocDetail(doc);
    } catch {
      message.error('该文档已删除或无权访问');
      setDocOpen(false);
    } finally {
      setDocLoading(false);
    }
  };

  const qaPane = (
    <>
      <Card
        title={<Space><SearchOutlined /><span>知识检索</span></Space>}
        extra={
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            答案来自知识库文档，出处可点开原文
          </Typography.Text>
        }
      >
        {collError ? (
          <Alert
            type="warning"
            showIcon
            message={collError}
            style={{ marginBottom: 12 }}
            action={<Button size="small" onClick={() => void loadCollections()}>重试</Button>}
          />
        ) : null}
        <Form form={form} layout="vertical" initialValues={{ top_k: 10 }}>
          <Form.Item
            name="question"
            label="问题"
            rules={[{ required: true, message: '先输入一个问题' }]}
          >
            <Input.TextArea
              autoSize={{ minRows: 2, maxRows: 5 }}
              placeholder="例如：服务重启的标准步骤是什么？"
              onPressEnter={(e) => {
                if (!e.shiftKey) {
                  e.preventDefault();
                  void ask();
                }
              }}
            />
          </Form.Item>
          <Space wrap align="end">
            <Form.Item name="collection_ids" label="集合" style={{ minWidth: 260, marginBottom: 0 }}>
              <Select
                mode="multiple"
                allowClear
                loading={collLoading}
                placeholder="默认全部集合"
                options={collections.map((c) => ({ label: c.name, value: c.collection_id }))}
              />
            </Form.Item>
            <Form.Item name="top_k" label="召回" style={{ width: 160, marginBottom: 0 }}>
              <Select options={TOP_K_OPTIONS} />
            </Form.Item>
            <Form.Item style={{ marginBottom: 0 }}>
              <Button type="primary" icon={<SearchOutlined />} loading={loading} onClick={() => void ask()}>
                检索
              </Button>
            </Form.Item>
          </Space>
        </Form>
      </Card>

      <div style={{ marginTop: 16 }}>
        {loading || (streaming && !streamText) ? (
          <Card><Spin tip="检索中，模型生成答案通常需要几秒…"><div style={{ height: 120 }} /></Spin></Card>
        ) : !view ? (
          <Card>
            <Empty
              description={
                collections.length === 0 && !collError
                  ? '知识库里还没有文档，先到「文档管理」录入，或让管理员导入 SOP'
                  : '输入问题开始检索'
              }
            />
          </Card>
        ) : (
          <>
            {view.refused ? (
              <Alert
                type="warning"
                showIcon
                message="知识库里没有相关内容，已拒绝作答"
                description={
                  <span>
                    最相关片段的相似度只有 {((view.best_score ?? 0) * 100).toFixed(0)}%，低于阈值 ——
                    为避免给出编造的操作步骤，这里不生成答案。可以补充相关文档，或换一种问法。
                  </span>
                }
              />
            ) : null}
            <Card
              style={{ marginTop: view.refused ? 16 : 0 }}
              title={view.refused ? '服务端说明' : '答案'}
              extra={
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  出处 {view.sources?.length ?? 0} 条
                  {view.query_id ? ` · #${view.query_id}` : ''}
                  {streamFirstAt !== null ? ` · 首字 ${streamFirstAt}s` : ''}
                  {streaming ? ' · 生成中…' : ''}
                  {view.usage?.total_tokens ? ` · ${view.usage.total_tokens} tokens` : ''}
                </Typography.Text>
              }
              actions={[
                <Typography.Text key="fb-hint" type="secondary" style={{ fontSize: 12 }}>
                  {feedback?.queryId === view.query_id
                    ? (feedback.rating === 1 ? '已记为「有用」，谢谢' : '已记为「没用」，导出到「评测候选」后可补充入集')
                    : '这条回答对你有用吗？'}
                </Typography.Text>,
                <Button
                  key="up"
                  size="small"
                  type={feedback?.queryId === view.query_id && feedback.rating === 1 ? 'primary' : 'text'}
                  icon={<LikeOutlined />}
                  disabled={!view.query_id || streaming}
                  onClick={() => view.query_id && void sendFeedback(view.query_id, 1)}
                >有用</Button>,
                <Button
                  key="down"
                  size="small"
                  type={feedback?.queryId === view.query_id && feedback.rating === -1 ? 'primary' : 'text'}
                  danger={feedback?.queryId === view.query_id && feedback.rating === -1}
                  icon={<DislikeOutlined />}
                  disabled={!view.query_id || streaming}
                  onClick={() => view.query_id && void sendFeedback(view.query_id, -1)}
                >没用</Button>,
              ]}
            >
              <div style={{ maxHeight: '40vh', overflowY: 'auto', fontSize: 14, lineHeight: 1.75 }}>
                <ReactMarkdown>{view.answer || '未检索到相关内容'}</ReactMarkdown>
              </div>
              <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 12, marginBottom: 0 }}>
                原始问题：{asked}
              </Typography.Paragraph>
            </Card>
          </>
        )}
      </div>

      {view?.sources?.length ? (
        <Card title={`出处（${view.sources.length}）`} style={{ marginTop: 16 }} size="small">
          <Collapse
            defaultActiveKey={view.sources.slice(0, 3).map((_, i) => String(i))}
            items={view.sources.map((src, i) => ({
              key: String(i),
              label: (
                <Space wrap size={6}>
                  <Typography.Text strong>
                    {src.title || (src.doc_id ? `已删除（#${src.doc_id}）` : '未知文档')}
                  </Typography.Text>
                  {src.doc_type ? <Tag>{DOC_TYPE_LABEL[src.doc_type] || src.doc_type}</Tag> : null}
                  {src.collection_id ? <Tag color="blue">{collName[src.collection_id] || `集合 #${src.collection_id}`}</Tag> : null}
                  {typeof src.chunk_index === 'number' ? <Tag color="default">片段 {src.chunk_index}</Tag> : null}
                  {typeof src.score === 'number' ? (
                    <Tag color={src.score >= 0.5 ? 'green' : src.score >= 0.25 ? 'gold' : 'default'}>
                      相似度 {(src.score * 100).toFixed(0)}%
                    </Tag>
                  ) : null}
                  {src.via === 'keyword' ? <Tag color="purple">关键词命中</Tag> : null}
                  {src.via === 'both' ? <Tag color="geekblue">语义+关键词</Tag> : null}
                </Space>
              ),
              children: (
                <div>
                  {src.heading_path ? (
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      位置：{String(src.heading_path)}
                    </Typography.Text>
                  ) : null}
                  <Typography.Paragraph style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>
                    {(src.snippet || src.content || '').slice(0, 300) || '（无片段内容）'}
                  </Typography.Paragraph>
                  <Button size="small" disabled={!src.doc_id} onClick={() => void openSource(src)}>
                    查看原文
                  </Button>
                </div>
              ),
            }))}
          />
        </Card>
      ) : null}

      <Drawer
        title={docDetail?.title || '原文'}
        width={860}
        open={docOpen}
        onClose={() => setDocOpen(false)}
        destroyOnClose
      >
        <Spin spinning={docLoading}>
          {docDetail ? (
            <>
              <Space wrap style={{ marginBottom: 12 }}>
                <Tag>{DOC_TYPE_LABEL[docDetail.doc_type] || docDetail.doc_type}</Tag>
                <Tag color="default">{docDetail.status}</Tag>
                {docDetail.collection_id ? <Tag color="blue">{collName[docDetail.collection_id] || `集合 #${docDetail.collection_id}`}</Tag> : null}
              </Space>
              <div style={{ fontSize: 14, lineHeight: 1.8 }}>
                <ReactMarkdown>{docDetail.content}</ReactMarkdown>
              </div>
            </>
          ) : null}
        </Spin>
      </Drawer>
    </>
  );

  const debugPane = (
    <>
      <Card
        title={<Space><BugOutlined /><span>召回调试</span></Space>}
        extra={
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            只做向量检索、不调用模型 —— 用来回答「为什么这条没被召回」
          </Typography.Text>
        }
      >
        <Form form={debugForm} layout="inline" initialValues={{ top_k: 10 }}>
          <Form.Item name="q" rules={[{ required: true, message: '输入要检索的内容' }]} style={{ flex: 1, minWidth: 280 }}>
            <Input placeholder="输入一句话，看它会召回哪些片段" onPressEnter={() => void runDebug()} allowClear />
          </Form.Item>
          <Form.Item name="collection_id">
            <Select
              allowClear
              placeholder="全部集合"
              style={{ width: 180 }}
              options={collections.map((c) => ({ label: c.name, value: c.collection_id }))}
            />
          </Form.Item>
          <Form.Item name="top_k">
            <Select style={{ width: 150 }} options={TOP_K_OPTIONS} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" loading={debugLoading} onClick={() => void runDebug()}>召回</Button>
          </Form.Item>
        </Form>
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 8, marginBottom: 0 }}>
          相似度 = 1 − 余弦距离（0–100%）。调大 top_k 后仍然不出现，说明问题不在条数，而在语料或切片。
        </Typography.Paragraph>
      </Card>

      <Card
        style={{ marginTop: 16 }}
        title={debug ? `命中 ${debug.hits.length} 条` : '命中列表'}
        extra={debug ? (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            耗时 {debug.took_ms} ms · top_k={debug.top_k}
          </Typography.Text>
        ) : null}
      >
        {!debug ? (
          <Empty description="输入内容后点「召回」" />
        ) : debug.hits.length === 0 ? (
          <Alert
            type="warning"
            showIcon
            message="一条都没召回"
            description="先确认这个集合里确实有已切片的文档（文档管理 → 切片 看有没有块），再看相似度是不是全都太低。"
          />
        ) : (
          <Table
            rowKey={(r) => `${r.doc_id}-${r.chunk_index}`}
            size="small"
            dataSource={debug.hits}
            scroll={{ x: 'max-content' }}
            pagination={false}
            columns={[
              {
                // 最终排名 = 后端返回顺序（向量/关键词/rerank 综合的结果）
                title: '#', width: 50,
                render: (_: unknown, __: unknown, i: number) => i + 1,
              },
              {
                title: '相似度', dataIndex: 'score', width: 180,
                // 不再默认按相似度降序：加了 rerank 之后最终顺序由重排分决定，
                // 表格默认跟着后端顺序走，相似度只作为可点排序的参考列
                sorter: (a, b) => a.score - b.score,
                render: (v: number) => (
                  <Space size={6}>
                    <Progress
                      percent={Math.round(v * 100)}
                      size="small"
                      strokeColor={scoreColor(v)}
                      style={{ width: 90 }}
                      showInfo={false}
                    />
                    <Typography.Text style={{ fontSize: 12 }}>{(v * 100).toFixed(1)}%</Typography.Text>
                  </Space>
                ),
              },
              { title: '文档', dataIndex: 'title', width: 240, ellipsis: true },
              { title: '集合', dataIndex: 'collection_id', width: 130, render: (v?: number) => (v ? collName[v] || `#${v}` : '-') },
              { title: '片段', dataIndex: 'chunk_index', width: 80, render: (v?: number) => (typeof v === 'number' ? `#${v}` : '-') },
              {
                title: '命中路径', dataIndex: 'via', width: 110,
                render: (v?: string) => (v === 'both' ? <Tag color="geekblue">双路</Tag>
                  : v === 'keyword' ? <Tag color="purple">关键词</Tag>
                    : v === 'vector' ? <Tag>向量</Tag> : '-'),
              },
              { title: '标题路径', dataIndex: 'heading_path', width: 200, ellipsis: true, render: (v?: string) => v || '-' },
              {
                title: '重排分', dataIndex: 'rerank_score', width: 90,
                render: (v?: number) => (typeof v === 'number' ? v.toFixed(2) : '—'),
              },
              { title: '字数', dataIndex: 'chars', width: 90 },
              { title: '内容预览', dataIndex: 'preview', ellipsis: { showTitle: true } },
            ]}
          />
        )}
      </Card>
    </>
  );

  return (
    <div>
      <Drawer
        title="差评 → 评测候选"
        width={720}
        open={fbOpen}
        onClose={() => setFbOpen(false)}
        extra={<Button size="small" onClick={() => void copyCases()} disabled={!fbCases?.length}>复制 JSON</Button>}
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="这些是用户标了「没用」的真实提问"
          description="expect_docs 是当时系统引用的文档，导出后请人工确认「期望文档到底该是哪篇」再入集——自动入集会污染 Recall 指标。"
        />
        {fbCases === null ? <Spin /> : fbCases.length === 0 ? (
          <Empty description="还没有差评，或者还没人用过反馈按钮" />
        ) : (
          <Table
            rowKey="query_id"
            size="small"
            scroll={{ x: 'max-content' }}
            pagination={{ pageSize: 10 }}
            dataSource={fbCases}
            columns={[
              { title: '#', dataIndex: 'query_id', width: 70 },
              { title: '提问', dataIndex: 'question', ellipsis: true },
              {
                title: '当时引用', dataIndex: 'expect_docs', width: 220,
                render: (v: string[]) => (v?.length ? v.join('、') : '—'),
              },
              { title: '备注', dataIndex: 'comment', width: 160, ellipsis: true, render: (v?: string) => v || '—' },
            ]}
          />
        )}
      </Drawer>

      <Tabs
        defaultActiveKey="qa"
        tabBarExtraContent={
          <Button size="small" icon={<DislikeOutlined />} onClick={() => void openFbCases()}>
            评测候选
          </Button>
        }
        items={[
          { key: 'qa', label: '问答', children: qaPane },
          { key: 'quality', label: '质量', children: <KnowledgeQuality /> },
          { key: 'debug', label: '召回调试', children: debugPane },
        ]}
      />
    </div>
  );
}
