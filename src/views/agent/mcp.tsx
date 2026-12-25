import { useEffect, useState } from 'react';
import { Button, Card, Form, Input, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Tooltip, message } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { PageHeadExtra } from '@/components/PageHead';
import { agentJsonFetch } from '@/service/api/agent/client';

const API = '/assistant/mcp';

type Server = {
  id: number; name: string; transport: 'stdio' | 'http'; command: string; args: string[];
  url: string; enabled: boolean; desc: string; last_status: string; last_error: string; read_only: boolean;
  last_probe_at: string; tools: string[]; tool_count: number;
};

async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  return agentJsonFetch<T>(`${API}${path}`, init);
}

export default function McpServers() {
  const [rows, setRows] = useState<Server[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form] = Form.useForm();
  const transport = Form.useWatch('transport', form);

  const load = async () => {
    setLoading(true);
    try {
      const r = await api<{ items: Server[] }>('/servers');
      setRows(r.items || []);
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const add = async () => {
    const v = await form.validateFields();
    try {
      await api('/servers', {
        method: 'POST',
        body: JSON.stringify({
          ...v,
          args: String(v.args || '').split('\n').map((s: string) => s.trim()).filter(Boolean),
        }),
      });
      message.success('已登记');
      setAdding(false);
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const probe = async (row: Server) => {
    message.loading({ content: `正在连接 ${row.name}…`, key: 'probe' });
    try {
      const r = await api<{ ok: boolean; count?: number; error?: string }>(`/servers/${row.id}/probe`, { method: 'POST' });
      if (r.ok) message.success({ content: `连上了，${r.count} 个工具`, key: 'probe' });
      else message.error({ content: `连接失败：${r.error}`, key: 'probe', duration: 6 });
      await load();
    } catch (e: any) {
      message.error({ content: e.message, key: 'probe' });
    }
  };

  const toggle = async (row: Server, patch: { enabled?: boolean; read_only?: boolean }) => {
    try {
      await api(`/servers/${row.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const remove = async (row: Server) => {
    try {
      await api(`/servers/${row.id}`, { method: 'DELETE' });
      message.success('已删除');
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const columns = [
    {
      title: '名称', dataIndex: 'name', width: 170, ellipsis: true,
      render: (v: string, row: Server) => (
        <div>
          <div className="font-medium text-[var(--zb-text-1)]">{v}</div>
          <div className="truncate zb-text-caption text-[var(--zb-text-3)]" title={row.desc || ''}>{row.desc || '—'}</div>
        </div>
      )
    },
    {
      title: '接入方式与端点', dataIndex: 'transport', width: 260, ellipsis: true,
      render: (v: string, row: Server) => {
        const cmd = v === 'stdio' ? `${row.command} ${(row.args || []).join(' ')}` : row.url;
        return (
          <div style={{ minWidth: 0 }}>
            <Tag color={v === 'stdio' ? 'blue' : 'purple'}>{v}</Tag>
            <Tooltip title={cmd}>
              <div className="mt-1 truncate zb-text-code text-[var(--zb-text-3)]" style={{ maxWidth: 240 }}>
                {cmd}
              </div>
            </Tooltip>
          </div>
        );
      }
    },
    {
      title: '工具数', dataIndex: 'tool_count', width: 84,
      render: (v: number) => (v ? <span className="zo-num text-[var(--zb-text-2)]">{v} 个</span> : <span className="text-[var(--zb-text-3)]">未探测</span>)
    },
    {
      title: '连通状态', dataIndex: 'last_status', width: 180, ellipsis: true,
      render: (v: string, row: Server) => (
        <div>
          {v === 'ok' ? <Tag color="green">连通</Tag> : v === 'error' ? <Tag color="red">失败</Tag> : <Tag>未探测</Tag>}
          {row.last_error && (
            <Tooltip title={row.last_error}>
              <div className="mt-1 truncate zb-text-caption text-[var(--zb-danger)]" style={{ maxWidth: 165 }}>
                {row.last_error}
              </div>
            </Tooltip>
          )}
          {row.last_probe_at && <div className="zb-text-caption text-[var(--zb-text-3)]">{row.last_probe_at.slice(0, 19).replace('T', ' ')}</div>}
        </div>
      )
    },
    {
      title: '启用', dataIndex: 'enabled', width: 68,
      render: (v: boolean, row: Server) => <Switch size="small" checked={v} onChange={(c) => void toggle(row, { enabled: c })} />
    },
    {
      title: '只读', dataIndex: 'read_only', width: 68,
      render: (v: boolean, row: Server) => <Switch size="small" checked={v} onChange={(c) => void toggle(row, { read_only: c })} />
    },
    {
      title: '操作', width: 148, fixed: 'right' as const,
      render: (_: unknown, row: Server) => (
        <Space size={4}>
          <Button size="small" onClick={() => void probe(row)}>探测</Button>
          <Popconfirm title={`删除 ${row.name}？`} okText="删除" cancelText="取消" onConfirm={() => void remove(row)}>
            <Button size="small" danger>删除</Button>
          </Popconfirm>
        </Space>
      )
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeadExtra>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); form.setFieldsValue({ transport: 'stdio', args: '' }); setAdding(true); }}>
            登记服务器
          </Button>
        </Space>
      </PageHeadExtra>
      <Card>
        <div className="mb-3 rounded bg-[var(--zb-surface2)] px-3 py-2 zb-text-caption text-[var(--zb-text-3)]">
          启用且「只读」开启的服务器，其工具会以{' '}
          <code className="rounded border border-[var(--zb-border)] bg-[var(--zb-surface)] px-1.5 py-0.5 zb-text-code text-[var(--zb-text-1)]">
            mcp_&lt;服务器&gt;__&lt;工具&gt;
          </code>{' '}
          的名字进入小马的工具集（平台已有同名工具时不重复挂）。关闭「只读」后，只有写模式下才会挂上。
          <b className="text-[var(--zb-text-2)]"> RBAC 仍是最后一道闸</b>：工具挂上不代表一定调得动。
        </div>
        <Table
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rows}
          columns={columns}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      </Card>

      {adding && (
        <Modal title="登记 MCP 服务器" open width={620} onCancel={() => setAdding(false)} onOk={() => void add()} okText="保存" destroyOnHidden>
          <Form form={form} layout="vertical">
            <div className="grid grid-cols-2 gap-3">
              <Form.Item name="name" label="名称" rules={[{ required: true }]}>
                <Input placeholder="如 github-mcp" />
              </Form.Item>
              <Form.Item name="transport" label="接入方式">
                <Select options={[{ value: 'stdio', label: 'stdio（本地进程）' }, { value: 'http', label: 'http（远程地址）' }]} />
              </Form.Item>
            </div>
            <Form.Item name="desc" label="说明">
              <Input placeholder="它提供什么能力" />
            </Form.Item>
            {transport === 'http' ? (
              <Form.Item name="url" label="地址" rules={[{ required: true }]}>
                <Input placeholder="https://example.com/mcp" />
              </Form.Item>
            ) : (
              <>
                <Form.Item name="command" label="启动命令" rules={[{ required: true }]}>
                  <Input placeholder="如 python 或 node" />
                </Form.Item>
                <Form.Item name="args" label="参数（每行一个）">
                  <Input.TextArea rows={3} placeholder={'/path/to/server.py'} />
                </Form.Item>
              </>
            )}
          </Form>
        </Modal>
      )}
    </div>
  );
}
