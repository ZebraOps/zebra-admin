import { useCallback, useEffect, useState } from 'react';
import { Button, Drawer, Form, Input, InputNumber, Popconfirm, Select, Space, Table, Tag, Typography, message } from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import * as collApi from '@/service/api/knowledge/collections';
import * as docsApi from '@/service/api/knowledge/documents';
import { usePermission } from '@/hooks/usePermission';
import usePageSize, { antdPagination } from '@/hooks/usePageSize';

const EMBEDDING_MODELS = [
  { label: 'text-embedding-3-small（1536 维）', value: 'text-embedding-3-small' },
  { label: 'text-embedding-3-large（3072 维）', value: 'text-embedding-3-large' },
];

export default function KnowledgeCollections() {
  const { hasComp } = usePermission();
  const [pageSize] = usePageSize();
  const [rows, setRows] = useState<collApi.Collection[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  /** 每个集合的文档数：接口不返回 doc_count，用 size=1 取 total */
  const [docCounts, setDocCounts] = useState<Record<number, number>>({});
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<collApi.Collection | null>(null);
  const [form] = Form.useForm<collApi.CollectionForm>();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await collApi.listCollections({ page, size: pageSize });
      const list = res?.records ?? [];
      setRows(list);
      setTotal(res?.total ?? 0);
      // 文档数：集合数量很少时逐行取一次 total，比拉全量文档省
      const counts: Record<number, number> = {};
      await Promise.all(list.map(async (c) => {
        try {
          const r = await docsApi.listDocuments({ page: 1, size: 1, collection_id: c.collection_id });
          counts[c.collection_id] = r?.total ?? 0;
        } catch {
          counts[c.collection_id] = -1;
        }
      }));
      setDocCounts(counts);
    } catch (e: unknown) {
      const msg = (e as { message?: string })?.message || '';
      message.error(msg.includes('未被分配') ? '当前账号未被分配任何知识库集合' : '加载集合失败');
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => { void load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ embedding_model: 'text-embedding-3-small', chunk_size: 500, chunk_overlap: 50 });
    setOpen(true);
  };

  const openEdit = (row: collApi.Collection) => {
    setEditing(row);
    form.setFieldsValue({
      name: row.name,
      description: row.description ?? undefined,
      embedding_model: row.embedding_model,
      chunk_size: row.chunk_size,
      chunk_overlap: row.chunk_overlap,
    });
    setOpen(true);
  };

  const save = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      if (editing) {
        // embedding_model 不允许改：换模型等于换向量空间，已入库的向量全废
        const { embedding_model: _ignored, ...rest } = values;
        await collApi.updateCollection(editing.collection_id, rest);
        message.success('已保存');
      } else {
        await collApi.createCollection(values);
        message.success('集合已创建');
      }
      setOpen(false);
      await load();
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: collApi.Collection) => {
    try {
      await collApi.deleteCollection(row.collection_id);
      message.success('集合已删除');
      await load();
    } catch (e: unknown) {
      message.error((e as { message?: string })?.message || '删除失败');
    }
  };

  const columns = [
    { title: '集合名', dataIndex: 'name', width: 200, ellipsis: true },
    { title: '说明', dataIndex: 'description', width: 240, ellipsis: true, render: (v?: string) => v || '-' },
    { title: '向量模型', dataIndex: 'embedding_model', width: 240, render: (v?: string) => <Tag color="blue">{v || '-'}</Tag> },
    { title: 'chunk 大小', dataIndex: 'chunk_size', width: 110 },
    { title: '重叠', dataIndex: 'chunk_overlap', width: 90 },
    {
      title: '文档数', key: 'doc_count', width: 100,
      render: (_: unknown, row: collApi.Collection) => {
        const n = docCounts[row.collection_id];
        return n === undefined ? '-' : n < 0 ? '无权查看' : n;
      },
    },
    { title: '创建时间', dataIndex: 'ctime', width: 170, render: (v?: string) => v?.replace('T', ' ').slice(0, 19) || '-' },
    {
      title: '操作', key: 'actions', width: 170, fixed: 'right' as const,
      render: (_: unknown, row: collApi.Collection) => (
        <Space size={0}>
          {hasComp('knowledge_collection_update') && (
            <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openEdit(row)}>编辑</Button>
          )}
          {hasComp('knowledge_collection_delete') && (
            <Popconfirm
              title={`删除集合「${row.name}」？`}
              description="集合内文档会一起不可检索；此操作不可撤销"
              onConfirm={() => void remove(row)}
            >
              <Button type="link" size="small" danger icon={<DeleteOutlined />}>删除</Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Space wrap style={{ marginBottom: 12 }}>
        <Button icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          集合是知识库的检索单元；项目/角色只能看到被分配的集合
        </Typography.Text>
        {hasComp('knowledge_collection_create') && (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>新建集合</Button>
        )}
      </Space>

      <Table
        rowKey="collection_id"
        size="small"
        loading={loading}
        columns={columns}
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        pagination={{ ...antdPagination(pageSize), current: page, total, onChange: (p) => setPage(p) }}
      />

      <Drawer
        title={editing ? `编辑集合 · ${editing.name}` : '新建集合'}
        width={560}
        open={open}
        onClose={() => setOpen(false)}
        destroyOnHidden
        extra={(
          <Space>
            <Button onClick={() => setOpen(false)}>取消</Button>
            <Button type="primary" loading={saving} onClick={() => void save()}>保存</Button>
          </Space>
        )}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="集合名" rules={[{ required: true, message: '集合名必填' }, { max: 100 }]}>
            <Input placeholder="例如：ops-sop" />
          </Form.Item>
          <Form.Item name="description" label="说明">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} placeholder="这个集合放什么内容" />
          </Form.Item>
          <Form.Item
            name="embedding_model"
            label="向量模型"
            extra={editing ? '换模型等于换向量空间，已入库的向量会失效，所以编辑时不允许修改' : undefined}
          >
            <Select disabled={Boolean(editing)} options={EMBEDDING_MODELS} />
          </Form.Item>
          <Space>
            <Form.Item name="chunk_size" label="chunk 大小" rules={[{ required: true }]}>
              <InputNumber min={100} max={4000} step={100} style={{ width: 160 }} />
            </Form.Item>
            <Form.Item name="chunk_overlap" label="重叠字符" rules={[{ required: true }]}>
              <InputNumber min={0} max={1000} step={10} style={{ width: 160 }} />
            </Form.Item>
          </Space>
        </Form>
      </Drawer>
    </div>
  );
}
