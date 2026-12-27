import { CommandButton } from '@/components/ui';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Button, Checkbox, Drawer, Dropdown, Form, Input, List, Modal, Popconfirm, Select, Space, Spin, Table, Tag, Tooltip, Typography, Upload, message,
} from 'antd';
import { HistoryOutlined } from '@ant-design/icons';
import {
  EditOutlined, DeleteOutlined, PlusOutlined, ReloadOutlined, CloudUploadOutlined,
  InboxOutlined, UploadOutlined, ProfileOutlined, MoreOutlined, HistoryOutlined as HistoryIcon,
} from '@ant-design/icons';
import { useSearchParams } from 'react-router';
import * as docsApi from '@/service/api/knowledge/documents';
import * as collApi from '@/service/api/knowledge/collections';
import { usePermission } from '@/hooks/usePermission';
import MarkdownEditor, { MarkdownView } from '@/components/MarkdownEditor';
import CodeDiff from '@/components/CodeDiff';
import usePageSize, { antdPagination } from '@/hooks/usePageSize';
import type { Collection } from '@/service/api/knowledge/collections';

const DOC_TYPES = [
  { label: 'SOP', value: 'sop' },
  { label: '故障复盘', value: 'incident' },
  { label: '操作指南', value: 'guide' },
  { label: '最佳实践', value: 'best_practice' },
];

/**
 * 状态字典按**库里的实际值**列，不是按 schema 枚举。
 * RAG 的 pipeline 会写入 `processed`，schema 却只允许 draft/published/archived；
 * 只认三个值的话，那批文档在列表里会没有徽标可显示。
 */
const DOC_STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: '草稿', color: 'default' },
  processing: { label: '处理中', color: 'processing' },
  processed: { label: '已切片(旧)', color: 'cyan' },
  failed: { label: '处理失败', color: 'red' },
  published: { label: '已发布', color: 'green' },
  archived: { label: '已归档', color: 'default' },
};

const SEVERITIES = ['P0', 'P1', 'P2', 'P3'].map((v) => ({ label: v, value: v }));

const typeLabel = (v?: string) => DOC_TYPES.find((t) => t.value === v)?.label || v || '-';

export default function KnowledgeDocuments() {
  const { hasComp } = usePermission();
  const [sp] = useSearchParams();
  const initQ = (sp.get('q') || '').trim();
  const [pageSize] = usePageSize();
  const [rows, setRows] = useState<docsApi.Document[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<docsApi.DocumentQuery>(initQ ? { q: initQ } : {});
  const [collections, setCollections] = useState<Collection[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<docsApi.Document | null>(null);
  const [form] = Form.useForm<docsApi.DocumentForm>();
  // 上传：文件 + 目标集合（集合是权限单位，必须显式选）
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadForm] = Form.useForm<{ collection_id: number; doc_type: string; title?: string }>();
  const [keyword, setKeyword] = useState(initQ);
  // 切片预览：解释「录进去了为什么搜不到」
  const [chunkDoc, setChunkDoc] = useState<docsApi.Document | null>(null);
  const [chunks, setChunks] = useState<docsApi.ChunkInfo[]>([]);
  const [chunkLoading, setChunkLoading] = useState(false);
  const [chunkDetail, setChunkDetail] = useState<{ chunk_index: number; content: string } | null>(null);
  // zip 批量导入的逐文件结果
  const [zipResult, setZipResult] = useState<docsApi.ZipResult | null>(null);
  // 版本历史
  const [versionDoc, setVersionDoc] = useState<docsApi.Document | null>(null);
  const [versions, setVersions] = useState<docsApi.DocumentVersionItem[]>([]);
  const [versionLoading, setVersionLoading] = useState(false);
  const [versionDetail, setVersionDetail] = useState<docsApi.DocumentVersionDetail | null>(null);
  // 版本对比：勾选两个版本，右抽屉里换成 diff 视图
  const [versionPick, setVersionPick] = useState<number[]>([]);
  // 版本正文默认渲染成排版好的 Markdown；要看原始文本（核对空格/符号）可切「原文」
  const [versionRaw, setVersionRaw] = useState(false);
  const [versionDiff, setVersionDiff] = useState<{
    left: docsApi.DocumentVersionDetail; right: docsApi.DocumentVersionDetail;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await docsApi.listDocuments({ ...filters, page, size: pageSize });
      setRows(res?.records ?? []);
      setTotal(res?.total ?? 0);
    } catch (e: unknown) {
      const msg = (e as { message?: string })?.message || '';
      message.error(msg.includes('未被分配') ? '当前账号未被分配任何知识库集合' : '加载文档失败');
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize]);

  useEffect(() => { void load(); }, [load]);

  // 关键字输入 400ms 后生效，避免每敲一个字就打一次接口
  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setFilters((f) => ({ ...f, q: keyword.trim() || undefined }));
    }, 400);
    return () => clearTimeout(t);
  }, [keyword]);

  useEffect(() => {
    void collApi.listCollections({ page: 1, size: 100 })
      .then((res) => setCollections(res?.records ?? []))
      .catch(() => setCollections([]));
  }, []);

  const collName = (id?: number | null) =>
    (id ? collections.find((c) => c.collection_id === id)?.name : '') || (id ? `#${id}` : '-');

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ doc_type: 'sop', status: 'draft', collection_id: collections[0]?.collection_id });
    setOpen(true);
  };

  const openEdit = async (row: docsApi.Document) => {
    setEditing(row);
    setOpen(true);
    // 列表接口已经带 content，但详情更完整；用详情回填
    try {
      const doc = await docsApi.getDocument(row.doc_id);
      form.setFieldsValue({
        title: doc.title,
        content: doc.content,
        doc_type: doc.doc_type as docsApi.DocType,
        severity: doc.severity ?? undefined,
        collection_id: doc.collection_id ?? undefined,
        tags: doc.tags ?? [],
        affected_systems: doc.affected_systems ?? [],
      });
    } catch {
      message.error('读取文档失败');
    }
  };

  const save = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      if (editing) {
        // 不传 status：库里可能是 schema 不认的 processed，带上会被 422
        await docsApi.updateDocument(editing.doc_id, values);
        message.success('已保存');
      } else {
        await docsApi.createDocument(values);
        message.success('已创建（草稿）');
      }
      setOpen(false);
      await load();
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (row: docsApi.Document, status: docsApi.DocStatus, tip: string) => {
    try {
      await docsApi.updateDocument(row.doc_id, { status });
      // 发布 = 让它可被检索：必须真的重建切片，否则只是改了个状态字段
      if (status === 'published') {
        const res = await docsApi.processDocument(row.doc_id);
        message.success(`${tip}，已重建 ${res?.chunks ?? 0} 个切片`);
      } else {
        message.success(tip);
      }
      await load();
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '状态更新失败');
    }
  };

  const remove = async (row: docsApi.Document) => {
    try {
      await docsApi.deleteDocument(row.doc_id);
      message.success('已删除（向量里仍保留旧片段，直到重建索引）');
      await load();
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '删除失败');
    }
  };

  const openChunks = async (row: docsApi.Document) => {
    setChunkDoc(row);
    setChunkDetail(null);
    setChunkLoading(true);
    setChunks([]);
    try {
      const list = await docsApi.listChunks(row.doc_id);
      setChunks(list ?? []);
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '读取切片失败');
    } finally {
      setChunkLoading(false);
    }
  };

  const openVersions = async (row: docsApi.Document) => {
    setVersionDoc(row);
    setVersionDetail(null);
    setVersionDiff(null);
    setVersionPick([]);
    setVersionLoading(true);
    setVersions([]);
    try {
      const list = await docsApi.fetchDocumentVersions(row.doc_id);
      setVersions(list ?? []);
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '读取版本历史失败');
    } finally {
      setVersionLoading(false);
    }
  };

  /** 勾选版本：最多两个，超过就把最早的挤掉（比弹提示友好） */
  const togglePick = (version: number) => {
    setVersionPick((prev) => prev.includes(version)
      ? prev.filter((v) => v !== version)
      : [...prev, version].slice(-2));
  };

  /**
   * 对比两个版本。左侧固定放**版本号小的**（旧的），右侧放新的——
   * 方向写死，避免调用方传反导致「+/- 语义」翻过来。
   */
  const compareVersions = async (a: number, b: number) => {
    if (!versionDoc) return;
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    if (lo === hi) {
      message.info('选的是同一个版本，换个版本再对比');
      return;
    }
    try {
      const [left, right] = await Promise.all([
        docsApi.fetchDocumentVersion(versionDoc.doc_id, lo),
        docsApi.fetchDocumentVersion(versionDoc.doc_id, hi),
      ]);
      setVersionDetail(null);
      setVersionDiff({ left, right });
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '读取版本内容失败');
    }
  };

  const showVersion = async (version: number) => {
    if (!versionDoc) return;
    try {
      setVersionDetail(await docsApi.fetchDocumentVersion(versionDoc.doc_id, version));
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '读取版本内容失败');
    }
  };

  const restoreVersion = async (version: number) => {
    if (!versionDoc) return;
    try {
      await docsApi.restoreDocumentVersion(versionDoc.doc_id, version);
      message.success(`已回滚到 v${version}，切片已重建`);
      await openVersions(versionDoc);
      await load();
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '回滚失败');
    }
  };

  const showChunk = async (chunkId: number) => {
    if (!chunkDoc) return;
    try {
      const c = await docsApi.getChunk(chunkDoc.doc_id, chunkId);
      setChunkDetail({ chunk_index: c.chunk_index, content: c.content });
    } catch {
      message.error('读取切片内容失败');
    }
  };

  const doUpload = async () => {
    const v = await uploadForm.validateFields();
    if (!uploadFile) { message.warning('先选一个文件'); return; }
    setUploading(true);
    const isZip = /\.zip$/i.test(uploadFile.name);
    try {
      if (isZip) {
        setZipResult(null);
        const res = await docsApi.uploadZip(uploadFile, { collection_id: v.collection_id, doc_type: v.doc_type });
        setZipResult(res);
        message.success(`导入 ${res?.ok ?? 0}/${res?.total ?? 0} 个文件，共 ${res?.chunks ?? 0} 个切片`);
        await load();
        setUploading(false);
        return;
      }
      const res = await docsApi.uploadDocument(uploadFile, {
        collection_id: v.collection_id,
        doc_type: v.doc_type,
        title: v.title,
        status: 'published',
      });
      message.success(`已入库：${res?.chunks ?? 0} 个切片（${res?.chars ?? 0} 字）`);
      setUploadOpen(false);
      setUploadFile(null);
      uploadForm.resetFields();
      await load();
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '上传失败');
    } finally {
      setUploading(false);
    }
  };

  const columns = [
    {
      title: '标题', dataIndex: 'title', width: 300,
      render: (v: string) => (
        <Typography.Text ellipsis={{ tooltip: v }} style={{ maxWidth: 280 }}>{v}</Typography.Text>
      ),
    },
    { title: '类型', dataIndex: 'doc_type', width: 110, render: (v: string) => <Tag>{typeLabel(v)}</Tag> },
    {
      title: '状态', dataIndex: 'status', width: 100,
      render: (v: string) => {
        const s = DOC_STATUS[v];
        return <Tag color={s?.color || 'default'}>{s?.label || v || '-'}</Tag>;
      },
    },
    { title: '级别', dataIndex: 'severity', width: 80, render: (v?: string) => v || '-' },
    { title: '集合', dataIndex: 'collection_id', width: 160, render: (v?: number) => collName(v) },
    {
      title: '标签', dataIndex: 'tags', width: 180,
      render: (tags?: string[]) => (tags?.length
        ? <Space size={4} wrap>{tags.slice(0, 3).map((t) => <Tag key={t}>{t}</Tag>)}</Space>
        : '-'),
    },
    { title: '更新时间', dataIndex: 'utime', width: 170, render: (v?: string) => v?.replace('T', ' ').slice(0, 19) || '-' },
    {
      // 五个动作平铺时列宽 320 也不够：编辑/发布/切片/版本/删除各约 69px，
      // 删除会被挤到第二行（行高从 53 涨到 85，整张表看起来一高一低）。
      // 现在只留两个高频动作 + 一个「更多」：片段检查（切片）和编辑是日常操作，
      // 版本、发布/归档、删除属于低频/危险，收进菜单。
      title: '操作', key: 'actions', width: 190, fixed: 'right' as const,
      render: (_: unknown, row: docsApi.Document) => {
        const moreItems = [
          {
            key: 'versions',
            icon: <HistoryIcon />,
            label: '版本记录',
            onClick: () => void openVersions(row),
          },
          ...(hasComp('knowledge_doc_publish')
            ? [
                row.status !== 'published'
                  ? {
                      key: 'publish',
                      icon: <CloudUploadOutlined />,
                      label: '发布',
                      title: '发布后这条内容才会被检索到（需已切片）',
                      onClick: () => void changeStatus(row, 'published', '已发布'),
                    }
                  : {
                      key: 'archive',
                      icon: <InboxOutlined />,
                      label: '归档',
                      title: '归档后不再出现在检索结果里',
                      onClick: () =>
                        Modal.confirm({
                          title: '归档后不再出现在检索结果里，确认？',
                          okText: '归档',
                          cancelText: '取消',
                          onOk: () => void changeStatus(row, 'archived', '已归档'),
                        }),
                    },
              ]
            : []),
          ...(hasComp('knowledge_doc_delete')
            ? [
                { type: 'divider' as const },
                {
                  key: 'delete',
                  danger: true,
                  icon: <DeleteOutlined />,
                  label: '删除',
                  onClick: () =>
                    Modal.confirm({
                      title: `删除「${row.title}」？`,
                      content: '文档会立刻消失；向量库里的旧片段要等重建索引才清理',
                      okText: '删除',
                      okButtonProps: { danger: true },
                      cancelText: '取消',
                      onOk: () => void remove(row),
                    }),
                },
              ]
            : []),
        ];

        return (
          <Space size={4} wrap={false}>
            {hasComp('knowledge_doc_update') && (
              <Button type="link" size="small" icon={<EditOutlined />} onClick={() => void openEdit(row)}>编辑</Button>
            )}
            <Button type="link" size="small" icon={<ProfileOutlined />} onClick={() => void openChunks(row)}>切片</Button>
            <Dropdown trigger={['click']} menu={{ items: moreItems }} placement="bottomRight">
              <Button type="text" size="small" icon={<MoreOutlined />} aria-label="更多操作" title="更多操作" />
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  return (
    <div style={{ padding: 16 }}>
      <Space wrap style={{ marginBottom: 12 }}>
        <CommandButton
          defaultOpen
          shortcut={null}
          width={240}
          placeholder="搜索标题或正文"
          value={keyword}
          onChange={setKeyword}
        />
        <Select
          allowClear placeholder="类型" style={{ width: 130 }}
          options={DOC_TYPES}
          onChange={(v) => { setPage(1); setFilters((f) => ({ ...f, doc_type: v })); }}
        />
        <Select
          allowClear placeholder="状态" style={{ width: 130 }}
          options={Object.entries(DOC_STATUS).map(([value, v]) => ({ label: v.label, value }))}
          onChange={(v) => { setPage(1); setFilters((f) => ({ ...f, status: v })); }}
        />
        <Select
          allowClear placeholder="级别" style={{ width: 110 }}
          options={SEVERITIES}
          onChange={(v) => { setPage(1); setFilters((f) => ({ ...f, severity: v })); }}
        />
        <Select
          allowClear placeholder="集合" style={{ width: 180 }}
          options={collections.map((c) => ({ label: c.name, value: c.collection_id }))}
          onChange={(v) => { setPage(1); setFilters((f) => ({ ...f, collection_id: v })); }}
        />
        <Button icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          后端暂无关键字搜索，筛选只按类型/状态/级别/集合
        </Typography.Text>
        {hasComp('knowledge_doc_create') && (
          <>
            <Button icon={<UploadOutlined />} onClick={() => setUploadOpen(true)}>上传文件</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>新建文档</Button>
      
      <Drawer
        title={versionDoc ? `版本历史 · ${versionDoc.title}` : '版本历史'}
        width={880}
        open={Boolean(versionDoc)}
        onClose={() => { setVersionDoc(null); setVersionDetail(null); setVersionDiff(null); setVersionPick([]); }}
        destroyOnClose
      >
        {versionDiff ? (
          <>
            <Space style={{ marginBottom: 8 }} wrap>
              <Button size="small" onClick={() => setVersionDiff(null)}>← 返回版本列表</Button>
              <Tag color="blue">v{versionDiff.left.version}</Tag>
              <span style={{ color: 'var(--zb-text-3)' }}>→</span>
              <Tag color="green">v{versionDiff.right.version}</Tag>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                左旧右新；绿色是新增行，红色是删除行，灰色块里的行只是位置变了
              </Typography.Text>
            </Space>
            <CodeDiff
              oldValue={versionDiff.left.content}
              newValue={versionDiff.right.content}
              language="text"
              height={520}
              oldLabel={`v${versionDiff.left.version}`}
              newLabel={`v${versionDiff.right.version}`}
            />
          </>
        ) : versionDetail ? (
          <>
            <Button size="small" onClick={() => setVersionDetail(null)} style={{ marginBottom: 12 }}>← 返回版本列表</Button>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
              v{versionDetail.version} · {versionDetail.source} · {versionDetail.created_by || '-'} ·{' '}
              {(versionDetail.created_at || '').replace('T', ' ').slice(0, 19)} · {versionDetail.chars} 字
              <Button type="link" size="small" onClick={() => setVersionRaw((v) => !v)} style={{ marginLeft: 8 }}>
                {versionRaw ? '看排版' : '看原文'}
              </Button>
            </Typography.Paragraph>
            {/* 默认渲染成排版结果（复用公共组件 MarkdownView，样式和编辑器预览一致）；
                核对空格/管道符这类细节时可以切「看原文」。
                颜色必须走变量：原来写 var(--zb-fill-2, #fafafa)，这个变量根本不存在，
                fallback 的 #fafafa 在暗色主题下就是一块白板，浅色正文压上去什么都看不见 */}
            {versionRaw ? (
              <pre style={{
                whiteSpace: 'pre-wrap', fontSize: 13, padding: 12, borderRadius: 6,
                margin: 0, maxHeight: '60vh', overflow: 'auto',
                background: 'var(--zb-surface2)', color: 'var(--zb-text-1)',
                border: '1px solid var(--zb-border)',
              }}>
                {versionDetail.content}
              </pre>
            ) : (
              <div style={{
                padding: 12, borderRadius: 6, border: '1px solid var(--zb-border)',
                background: 'var(--zb-surface2)',
              }}>
                <MarkdownView value={versionDetail.content} maxHeight="56vh" emptyText="（这一版正文为空）" />
              </div>
            )}
          </>
        ) : (
          <Spin spinning={versionLoading}>
            {versions.length === 0 && !versionLoading ? (
              <Alert type="info" showIcon message="还没有历史版本"
                description="每次保存正文/标题/集合都会自动存一份快照；第一版是改动前的原始内容（backfill）。" />
            ) : (
              <List
                size="small"
                dataSource={versions}
                renderItem={(v) => (
                  <List.Item
                    actions={[
                      <Button key="view" type="link" size="small" onClick={() => void showVersion(v.version)}>看内容</Button>,
                      <Button
                        key="cmp"
                        type="link"
                        size="small"
                        disabled={!versions.some((x) => x.version === v.version - 1)}
                        onClick={() => void compareVersions(v.version - 1, v.version)}
                      >
                        对比上一版
                      </Button>,
                      <Popconfirm key="restore" title={`回滚到 v${v.version}？会覆盖当前内容并重建切片`}
                        onConfirm={() => void restoreVersion(v.version)}>
                        <Button type="link" size="small" danger>回滚</Button>
                      </Popconfirm>,
                    ]}
                  >
                    {/* 勾两个版本可以任意对比（不一定是相邻版本） */}
                    <Checkbox
                      checked={versionPick.includes(v.version)}
                      onChange={() => togglePick(v.version)}
                      style={{ marginRight: 10 }}
                    />
                    <List.Item.Meta
                      title={(
                        <Space size={6} wrap>
                          <Tag color={v.source === 'restore' ? 'red' : v.source === 'backfill' ? 'default' : 'blue'}>v{v.version}</Tag>
                          <Typography.Text>{v.change_note || '无说明'}</Typography.Text>
                        </Space>
                      )}
                      description={`${v.chars} 字 · ${v.created_by || '-'} · ${(v.created_at || '').replace('T', ' ').slice(0, 19)}`}
                    />
                  </List.Item>
                )}
              />
            )}
            {versionPick.length > 0 && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--zb-border)' }}>
                <Space wrap>
                  <Typography.Text style={{ fontSize: 12 }}>
                    已勾选 {versionPick.length}/2：{versionPick.slice().sort((a, b) => a - b).map((v) => `v${v}`).join(' 与 ')}
                  </Typography.Text>
                  <Button
                    type="primary"
                    size="small"
                    disabled={versionPick.length !== 2}
                    onClick={() => void compareVersions(versionPick[0], versionPick[1])}
                  >
                    对比
                  </Button>
                  <Button size="small" onClick={() => setVersionPick([])}>清空</Button>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    勾两个版本可跨版本对比；也可以直接点某行的「对比上一版」
                  </Typography.Text>
                </Space>
              </div>
            )}
          </Spin>
        )}
      </Drawer>

      <Drawer
        title={chunkDoc ? `切片预览 · ${chunkDoc.title}` : '切片预览'}
        width={820}
        open={Boolean(chunkDoc)}
        onClose={() => { setChunkDoc(null); setChunkDetail(null); }}
        destroyOnClose
      >
        {chunkDetail ? (
          <>
            <Button size="small" onClick={() => setChunkDetail(null)} style={{ marginBottom: 12 }}>← 返回列表</Button>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
              片段 #{chunkDetail.chunk_index}（{chunkDetail.content.length} 字）
            </Typography.Paragraph>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13, background: 'var(--zb-fill-2, #fafafa)', padding: 12, borderRadius: 6 }}>
              {chunkDetail.content}
            </pre>
          </>
        ) : (
          <Spin spinning={chunkLoading}>
            {chunks.length === 0 && !chunkLoading ? (
              <Alert
                type="warning"
                showIcon
                message="这篇文档还没有切片，所以检索不到它"
                description="点「发布」会重建切片；或者确认文档正文不为空、集合的 chunk_size 不是 0。"
              />
            ) : (
              <List
                size="small"
                dataSource={chunks}
                renderItem={(c) => (
                  <List.Item
                    actions={[
                      <Button key="view" type="link" size="small" onClick={() => void showChunk(c.chunk_id)}>看全文</Button>,
                    ]}
                  >
                    <List.Item.Meta
                      title={(
                        <Space size={6}>
                          <Tag>#{c.chunk_index}</Tag>
                          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{c.chars} 字</Typography.Text>
                          {c.has_embedding ? <Tag color="green">已向量化</Tag> : <Tag color="red">无向量</Tag>}
                        </Space>
                      )}
                      description={(
                        <Typography.Text style={{ fontSize: 12 }} ellipsis={{ tooltip: c.preview }}>
                          {c.preview || '（空片段）'}
                        </Typography.Text>
                      )}
                    />
                  </List.Item>
                )}
              />
            )}
          </Spin>
        )}
      </Drawer>
    </>
        )}
      </Space>

      <Table
        rowKey="doc_id"
        size="small"
        loading={loading}
        columns={columns}
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        pagination={{
          ...antdPagination(pageSize),
          current: page,
          total,
          onChange: (p) => setPage(p),
        }}
      />

      <Modal
        title="上传文件并入库"
        open={uploadOpen}
        onCancel={() => setUploadOpen(false)}
        onOk={() => void doUpload()}
        okText="上传并切片"
        confirmLoading={uploading}
        destroyOnClose
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          支持 PDF / Markdown / TXT / Word（.docx）/ ZIP（批量，最多 50 个文件），上限 20MB。上传后立刻切片入库；扫描版 PDF 需要先 OCR。
        </Typography.Paragraph>
        <Form form={uploadForm} layout="vertical" initialValues={{ doc_type: 'sop' }}>
          <Form.Item label="文件" required>
            <Upload
              beforeUpload={(f) => { setUploadFile(f as File); return false; }}
              onRemove={() => setUploadFile(null)}
              maxCount={1}
              fileList={uploadFile ? [{ uid: '-1', name: uploadFile.name } as never] : []}
            >
              <Button icon={<UploadOutlined />}>选择文件</Button>
            </Upload>
          </Form.Item>
          <Form.Item name="collection_id" label="目标集合" rules={[{ required: true, message: '集合是权限单位，必须选' }]}>
            <Select options={collections.map((c) => ({ label: c.name, value: c.collection_id }))} />
          </Form.Item>
          <Form.Item name="doc_type" label="类型" rules={[{ required: true }]}>
            <Select options={DOC_TYPES} />
          </Form.Item>
          <Form.Item name="title" label="标题（默认取文件名，ZIP 时忽略）">
            <Input placeholder="留空则用文件名" />
          </Form.Item>
        </Form>
        {zipResult ? (
          <Alert
            type={zipResult.ok === zipResult.total ? 'success' : 'warning'}
            showIcon
            message={`导入结果：成功 ${zipResult.ok}/${zipResult.total}，切片 ${zipResult.chunks}`}
            description={(
              <List
                size="small"
                dataSource={zipResult.results}
                renderItem={(r) => (
                  <List.Item>
                    <Typography.Text type={r.ok ? undefined : 'danger'} style={{ fontSize: 12 }}>
                      {r.ok ? '✓' : '✗'} {r.file}
                      {r.ok ? ` · ${r.chunks} 片 / ${r.chars} 字` : ` · ${r.error}`}
                    </Typography.Text>
                  </List.Item>
                )}
              />
            )}
          />
        ) : null}
      </Modal>

      <Drawer
        title={editing ? `编辑文档 · ${editing.title}` : '新建文档'}
        width={820}
        open={open}
        onClose={() => setOpen(false)}
        destroyOnClose
        extra={(
          <Space>
            <Button onClick={() => setOpen(false)}>取消</Button>
            <Button type="primary" loading={saving} onClick={() => void save()}>保存</Button>
          </Space>
        )}
      >
        <Form form={form} layout="vertical" initialValues={{ doc_type: 'sop', tags: [], affected_systems: [] }}>
          <Form.Item name="title" label="标题" rules={[{ required: true, message: '标题必填' }, { max: 200 }]}>
            <Input placeholder="例如：服务重启 SOP" />
          </Form.Item>
          <Space wrap>
            <Form.Item name="doc_type" label="类型" rules={[{ required: true }]} style={{ width: 180 }}>
              <Select options={DOC_TYPES} />
            </Form.Item>
            <Form.Item name="severity" label="严重级别" style={{ width: 140 }}>
              <Select allowClear options={SEVERITIES} placeholder="仅故障复盘相关" />
            </Form.Item>
            <Form.Item name="collection_id" label="所属集合" style={{ width: 200 }}>
              <Select allowClear options={collections.map((c) => ({ label: c.name, value: c.collection_id }))} />
            </Form.Item>
            {!editing && (
              <Form.Item name="status" label="初始状态" style={{ width: 150 }}>
                <Select options={[{ label: '草稿', value: 'draft' }, { label: '已发布', value: 'published' }]} />
              </Form.Item>
            )}
          </Space>
          <Form.Item name="tags" label="标签">
            <Select mode="tags" placeholder="回车添加，例如：重启 / JVM / 灰度" />
          </Form.Item>
          <Form.Item name="affected_systems" label="影响系统">
            <Select mode="tags" placeholder="例如：order-service" />
          </Form.Item>
          <Form.Item name="content" label="正文（Markdown）" rules={[{ required: true, message: '正文必填' }]}>
            {/* 正文用 Markdown 编辑器：分栏实时预览 + 工具栏 + 上传 .md。
                之前是裸 textarea，写 SOP 时看不到渲染结果，表格要自己数管道符。 */}
            <MarkdownEditor rows={14} placeholder={'# 标题\n\n1. 步骤一…'} />
          </Form.Item>
        </Form>
      </Drawer>
    </div>
  );
}
