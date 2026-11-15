import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Collapse, Drawer, Empty, Form, Input, Select, Space, Spin, Tag, Typography, message } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import ReactMarkdown from 'react-markdown';
import * as queryApi from '@/service/api/knowledge/query';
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

export default function KnowledgeSearch() {
  const [form] = Form.useForm<{ question: string; collection_ids?: number[]; top_k: number }>();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<queryApi.QueryResult | null>(null);
  const [asked, setAsked] = useState('');
  const [collections, setCollections] = useState<Collection[]>([]);
  const [collLoading, setCollLoading] = useState(true);
  const [collError, setCollError] = useState('');
  const [docOpen, setDocOpen] = useState(false);
  const [docDetail, setDocDetail] = useState<docsApi.Document | null>(null);
  const [docLoading, setDocLoading] = useState(false);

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

  const ask = async () => {
    const values = await form.validateFields();
    if (!values.question?.trim()) return;
    setLoading(true);
    setAsked(values.question.trim());
    try {
      const res = await queryApi.askKnowledge({
        question: values.question.trim(),
        collection_ids: values.collection_ids?.length ? values.collection_ids : undefined,
        top_k: values.top_k ?? 10,
      });
      setResult(res);
    } catch (e: unknown) {
      const msg = (e as { message?: string })?.message || '检索失败';
      message.error(msg);
      setResult(null);
    } finally {
      setLoading(false);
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

  return (
    <div style={{ padding: 16 }}>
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
        {loading ? (
          <Card><Spin tip="检索中，模型生成答案通常需要几秒…"><div style={{ height: 120 }} /></Spin></Card>
        ) : !result ? (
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
          <Card
            title="答案"
            extra={
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                出处 {result.sources?.length ?? 0} 条 · #{result.query_id}
              </Typography.Text>
            }
          >
            <div style={{ maxHeight: '40vh', overflowY: 'auto', fontSize: 14, lineHeight: 1.75 }}>
              <ReactMarkdown>{result.answer || '未检索到相关内容'}</ReactMarkdown>
            </div>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 12, marginBottom: 0 }}>
              原始问题：{asked}
            </Typography.Paragraph>
          </Card>
        )}
      </div>

      {result?.sources?.length ? (
        <Card title={`出处（${result.sources.length}）`} style={{ marginTop: 16 }} size="small">
          <Collapse
            defaultActiveKey={result.sources.slice(0, 3).map((_, i) => String(i))}
            items={result.sources.map((src, i) => ({
              key: String(i),
              label: (
                <Space wrap size={6}>
                  <Typography.Text strong>
                    {src.title || (src.doc_id ? `已删除（#${src.doc_id}）` : '未知文档')}
                  </Typography.Text>
                  {src.doc_type ? <Tag>{DOC_TYPE_LABEL[src.doc_type] || src.doc_type}</Tag> : null}
                  {src.collection_id ? <Tag color="blue">{collName[src.collection_id] || `集合 #${src.collection_id}`}</Tag> : null}
                  {typeof src.chunk_index === 'number' ? <Tag color="default">片段 {src.chunk_index}</Tag> : null}
                </Space>
              ),
              children: (
                <div>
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
    </div>
  );
}
