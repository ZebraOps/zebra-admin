import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { Button, Drawer, Form, Input, message, Modal, Select, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/param-template';
import { fetchParamTemplateHistory, restoreParamTemplate } from '@/service/api/publish/param-template';
import type { ParamItem, ParamTemplate } from '@/service/api/publish/param-template';
import { usePermission } from '@/hooks/usePermission';
import { isHandledError } from '@/service/request';
import ProTableTitle from '../../../components/ProTableTitle';

const KIND_LABEL: Record<string, string> = { build: '构建参数', deployment: '部署参数' };

// 常用参数预填：新建时一键带上，省得手敲一遍标准档
const PRESETS: Record<string, ParamItem[]> = {
  deployment: [
    { key: 'REPLICAS', label: '副本数', type: 'number', default: '2' },
    { key: 'CPU_REQUEST', label: 'CPU request', type: 'string', default: '200m' },
    { key: 'CPU_LIMIT', label: 'CPU limit', type: 'string', default: '1000m' },
    { key: 'MEM_REQUEST', label: '内存 request', type: 'string', default: '256Mi' },
    { key: 'MEM_LIMIT', label: '内存 limit', type: 'string', default: '512Mi' },
    { key: 'HPA_MIN', label: 'HPA 最小副本', type: 'number', default: '2' },
    { key: 'HPA_MAX', label: 'HPA 最大副本', type: 'number', default: '6' },
    { key: 'HPA_CPU_TARGET', label: 'HPA CPU 阈值(%)', type: 'number', default: '70' },
  ],
  build: [
    { key: 'BUILD_PATH', label: '构建上下文', type: 'string', default: '.' },
    { key: 'DOCKERFILE', label: 'Dockerfile 路径', type: 'string', default: 'Dockerfile' },
    { key: 'BUILD_ARGS', label: '构建参数', type: 'string', default: '' },
  ],
};

export default function PublishParamTemplates() {
  const { kind } = useParams();
  const pageKind = kind === 'build' ? 'build' : 'deployment';
  const { hasComp } = usePermission();

  const actionRef = useRef<any>(undefined);
  const [rows, setRows] = useState<ParamTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<ParamTemplate | null>(null);
  // 历史版本弹窗：参数模板一改，所有引用它的项目下次发布就跟着变
  const [history, setHistory] = useState<{ row: ParamTemplate; rows: api.ParamTemplateHistoryRow[] } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form] = Form.useForm();
  const [items, setItems] = useState<ParamItem[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      const res: any = await api.fetchParamTemplates({ kind: pageKind });
      setRows(res?.records ?? res?.data?.records ?? []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pageKind]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ name: '', description: '' });
    setItems(PRESETS[pageKind] ?? []);
    setDrawerOpen(true);
  };

  const openEdit = (row: ParamTemplate) => {
    setEditing(row);
    form.setFieldsValue({ name: row.name, description: row.description });
    setItems(row.items ?? []);
    setDrawerOpen(true);
  };

  const save = async () => {
    const values = await form.validateFields();
    const bad = items.find((it) => !it.key);
    if (bad) {
      message.error('有一项参数没填 key');
      return;
    }
    const payload = {
      name: values.name,
      kind: pageKind,
      description: values.description,
      items: items.map((it) => ({ ...it, key: it.key.toUpperCase() })),
    } as any;
    try {
      if (editing) {
        await api.updateParamTemplate(editing.id, payload);
        message.success('已保存');
      } else {
        await api.createParamTemplate(payload);
        message.success('已创建');
      }
      setDrawerOpen(false);
      await load();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '保存失败');
    }
  };

  const remove = async (row: ParamTemplate) => {
    try {
      await api.deleteParamTemplate(row.id);
      message.success('已删除');
      await load();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '删除失败（可能还有项目/应用在用）');
    }
  };

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    {
      title: '参数模板名', dataIndex: 'name', width: 220,
      render: (v: string, row: ParamTemplate) => (
        <Space size={6}>
          <span>{v}</span>
          <Tag color={row.kind === 'build' ? 'blue' : 'green'}>{KIND_LABEL[row.kind] ?? row.kind}</Tag>
        </Space>
      ),
    },
    {
      // 参数多起来用 Tag 换行会把「说明」列挤出去：改单行等宽文本 + 悬停看全量
      title: '参数', width: 420, ellipsis: { showTitle: false },
      render: (_: unknown, row: ParamTemplate) => {
        const items = row.items ?? [];
        if (!items.length) return <span style={{ color: 'var(--zb-text-3)' }}>无</span>;
        const oneLine = items.map((it) => `${it.key}=${it.default || '空'}`).join('  ');
        return (
          <Tooltip
            styles={{ root: { maxWidth: 460 } }}
            title={
              <div style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12, lineHeight: 1.7 }}>
                {items.map((it) => <div key={it.key}>{it.key} = {it.default || '空'}</div>)}
              </div>
            }
          >
            <span style={{
              display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              fontFamily: 'var(--zb-font-mono)', fontSize: 12, color: 'var(--zb-text-2)',
            }}>
              {oneLine}
            </span>
          </Tooltip>
        );
      },
    },
    { title: '说明', dataIndex: 'description', width: 240, ellipsis: true },
    { title: '更新人', dataIndex: 'updater', width: 110 },
    { title: '更新时间', dataIndex: 'updated_at', width: 170 },
    {
      title: '操作', key: 'actions', width: 160, fixed: 'right' as const,
      render: (_: unknown, row: ParamTemplate) => (
        <Space size={0}>
          {hasComp('publish_app_edit') && (
            <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openEdit(row)}>编辑</Button>
          )}
          <Button type="link" size="small" onClick={async () => {
            const rows = await fetchParamTemplateHistory(row.id);
            setHistory({ row, rows: Array.isArray(rows) ? rows : [] });
          }}>历史</Button>
          {hasComp('publish_app_delete') && (
            <Button type="link" size="small" danger icon={<DeleteOutlined />} onClick={() => void remove(row)}>删除</Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 12 }}>
        <ProTableTitle en="Param Templates">{KIND_LABEL[pageKind]}</ProTableTitle>
        {hasComp('publish_app_add') && (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>新建参数模板</Button>
        )}
      </Space>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
        模板本体只写占位符（如 {`{{REPLICAS}}`}），具体数值放在参数模板里；项目/应用绑定参数模板，环境可只覆盖个别键。
      </Typography.Paragraph>

      <Table<ParamTemplate>
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        columns={columns as any}
        pagination={{ pageSize: 20, showSizeChanger: true }}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: '还没有参数模板' }}
      />

      <Drawer
        open={drawerOpen}
        width={860}
        title={editing ? `编辑：${editing.name}` : `新建${KIND_LABEL[pageKind]}`}
        onClose={() => setDrawerOpen(false)}
        extra={<Button type="primary" onClick={() => void save()}>保存</Button>}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="模板名" rules={[{ required: true, message: '请输入模板名' }]}>
            <Input placeholder="例如：标准资源档" />
          </Form.Item>
          <Form.Item name="description" label="说明">
            <Input placeholder="这套参数适合什么场景" />
          </Form.Item>
        </Form>

        <Space style={{ marginBottom: 8 }}>
          <Typography.Text strong>参数项</Typography.Text>
          <Button size="small" icon={<PlusOutlined />} onClick={() => setItems([...items, { key: '', type: 'string', default: '' }])}>
            加一项
          </Button>
          <Button size="small" onClick={() => setItems(PRESETS[pageKind] ?? [])}>恢复常用预填</Button>
        </Space>

        <Table<ParamItem>
          rowKey={(_, i) => String(i)}
          size="small"
          pagination={false}
          dataSource={items}
          columns={[
            {
              title: 'Key（占位符名）', width: 220,
              render: (_: unknown, row: ParamItem, i: number) => (
                <Input
                  value={row.key}
                  placeholder="REPLICAS"
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = { ...row, key: e.target.value.toUpperCase() };
                    setItems(next);
                  }}
                />
              ),
            },
            {
              title: '中文说明', width: 160,
              render: (_: unknown, row: ParamItem, i: number) => (
                <Input
                  value={row.label}
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = { ...row, label: e.target.value };
                    setItems(next);
                  }}
                />
              ),
            },
            {
              title: '类型', width: 120,
              render: (_: unknown, row: ParamItem, i: number) => (
                <Select
                  value={row.type ?? 'string'}
                  style={{ width: '100%' }}
                  options={[
                    { label: 'string', value: 'string' },
                    { label: 'number', value: 'number' },
                    { label: 'bool', value: 'bool' },
                  ]}
                  onChange={(v) => {
                    const next = [...items];
                    next[i] = { ...row, type: v as ParamItem['type'] };
                    setItems(next);
                  }}
                />
              ),
            },
            {
              title: '默认值', width: 180,
              render: (_: unknown, row: ParamItem, i: number) => (
                <Input
                  value={row.default}
                  placeholder="200m / 2 / true"
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = { ...row, default: e.target.value };
                    setItems(next);
                  }}
                />
              ),
            },
            {
              title: '', width: 60,
              render: (_: unknown, _row: ParamItem, i: number) => (
                <Button
                  type="link" danger size="small" icon={<DeleteOutlined />}
                  onClick={() => setItems(items.filter((_, idx) => idx !== i))}
                />
              ),
            },
          ] as any}
        
          scroll={{ x: 'max-content' }}/>
      </Drawer>
    
      <Modal
        open={Boolean(history)}
        title={history ? `历史版本 · ${history.row.name}` : ''}
        width={760}
        footer={<Button onClick={() => setHistory(null)}>关闭</Button>}
        onCancel={() => setHistory(null)}
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          每次编辑前自动存一份快照。回滚会用旧内容覆盖当前模板——引用它的项目下次发布会立即使用回滚后的参数。
        </Typography.Paragraph>
        <Table
          rowKey="id"
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 8 }}
          dataSource={history?.rows ?? []}
          columns={[
            { title: '版本', dataIndex: 'version', width: 70 },
            {
              title: '时间', dataIndex: 'created_at', width: 170,
              render: (v: string) => (v ? new Date(v).toLocaleString('zh-CN', { hour12: false }) : '-'),
            },
            { title: '参数数', dataIndex: 'item_count', width: 90 },
            { title: '操作人', dataIndex: 'operator', width: 110, render: (v: string) => v || '-' },
            { title: '说明', dataIndex: 'note', ellipsis: true },
            {
              title: '操作', width: 90,
              render: (_: unknown, r: api.ParamTemplateHistoryRow) => (
                <Button type="link" size="small" danger onClick={() => {
                  Modal.confirm({
                    title: `回滚到版本 v${r.version}？`,
                    content: '当前内容会先被存成一份新快照，滚错了还能再滚回来。',
                    okText: '回滚',
                    okButtonProps: { danger: true },
                    onOk: async () => {
                      try {
                        await restoreParamTemplate(history!.row.id, r.id);
                        message.success('已回滚');
                        setHistory(null);
                        void load();
                      } catch (e: any) {
                        if (!isHandledError(e)) message.error(e?.message || '回滚失败');
                      }
                    },
                  });
                }}>回滚</Button>
              ),
            },
          ]}
        />
      </Modal>
</div>
  );
}
