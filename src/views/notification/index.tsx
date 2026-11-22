import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import * as api from '@/service/api/alert';
import { isHandledError } from '@/service/request';

export default function Notification() {
  const [channels, setChannels] = useState<api.ChannelRow[]>([]);
  const [routes, setRoutes] = useState<api.RouteRow[]>([]);
  const [rotations, setRotations] = useState<api.RotationRow[]>([]);
  const [loading, setLoading] = useState(false);

  // 通道弹窗
  const [chOpen, setChOpen] = useState(false);
  const [chForm] = Form.useForm();
  // 路由弹窗
  const [rtOpen, setRtOpen] = useState(false);
  const [rtForm] = Form.useForm();
  // 值班弹窗
  const [ocOpen, setOcOpen] = useState(false);
  const [ocForm] = Form.useForm();
  // 路由预演
  const [preview, setPreview] = useState<api.RoutePreview | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, r, o] = await Promise.all([api.listChannels(), api.listRoutes(), api.listOncall()]);
      setChannels(c.items ?? []);
      setRoutes(r.items ?? []);
      setRotations(o.items ?? []);
    } catch (err) {
      if (!isHandledError(err)) message.error('加载通知配置失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveChannel = async () => {
    const v = await chForm.validateFields();
    let config: Record<string, unknown> = {};
    try {
      config = v.config ? JSON.parse(v.config) : {};
    } catch {
      message.error('通道配置不是合法 JSON');
      return;
    }
    await api.putChannel({ name: v.name, kind: v.kind, config, description: v.description || '' });
    setChOpen(false);
    load();
  };

  const saveRoute = async () => {
    const v = await rtForm.validateFields();
    let matcher: Record<string, unknown> = {};
    if (v.severity?.length) matcher.severity = v.severity;
    if (v.service) matcher.service = v.service;
    if (v.environment) matcher.environment = v.environment;
    if (v.name_contains) matcher.name_contains = v.name_contains;
    await api.putRoute({
      name: v.name,
      priority: Number(v.priority ?? 100),
      matcher,
      channel_names: v.channel_names ?? []
    });
    setRtOpen(false);
    load();
  };

  const saveRotation = async () => {
    const v = await ocForm.validateFields();
    await api.putOncall({
      name: v.name,
      members: String(v.members || '')
        .split(/[,，\s]+/)
        .filter(Boolean),
      start_date: v.start_date ? dayjs(v.start_date).format('YYYY-MM-DD') : undefined
    });
    setOcOpen(false);
    load();
  };

  const runPreview = async (payload: Record<string, unknown>) => {
    try {
      setPreview(await api.previewRoute(payload));
    } catch (err) {
      if (!isHandledError(err)) message.error('预演失败');
    }
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small" loading={loading}>
        <Tabs
          items={[
            {
              key: 'routes',
              label: `路由（${routes.length}）`,
              children: (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <Space wrap>
                    <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => {
                      rtForm.resetFields();
                      setRtOpen(true);
                    }}>
                      新建路由
                    </Button>
                    <Button size="small" onClick={() => runPreview({ severity: 'P0', service: 'pg' })}>
                      试：P0 + service=pg
                    </Button>
                    <Button size="small" onClick={() => runPreview({ severity: 'P2', service: 'api' })}>
                      试：P2 + service=api
                    </Button>
                    {preview ? (
                      <Tag color={preview.matched_route ? 'green' : 'default'}>
                        命中 {preview.matched_route || '无'} → {preview.channels.join('、')}
                        {preview.oncall ? ` · 值班 ${preview.oncall}` : ''}
                      </Tag>
                    ) : null}
                  </Space>
                  <Table<api.RouteRow>
                    size="small"
                    className="zo-table"
                    rowKey="name"
                    dataSource={routes}
                    pagination={false}
                    columns={[
                      { title: '优先级', dataIndex: 'priority', width: 80, render: (v: number) => <b>{v}</b> },
                      { title: '路由', dataIndex: 'name', width: 180 },
                      {
                        title: '匹配条件',
                        dataIndex: 'matcher',
                        render: (m: Record<string, unknown>) => {
                          const parts: string[] = [];
                          if (Array.isArray(m.severity) && m.severity.length) parts.push(`级别 ${(m.severity as string[]).join('/')}`);
                          if (m.service) parts.push(`服务 ${m.service}`);
                          if (m.environment) parts.push(`环境 ${m.environment}`);
                          if (m.name_contains) parts.push(`名称含 ${m.name_contains}`);
                          return parts.length ? <Space size={4} wrap>{parts.map(p => <Tag key={p}>{p}</Tag>)}</Space> : <Typography.Text type="secondary">兜底（全部匹配）</Typography.Text>;
                        }
                      },
                      {
                        title: '通道',
                        dataIndex: 'channel_names',
                        width: 200,
                        render: (v: string[]) => (v ?? []).map(x => <Tag key={x}>{x}</Tag>)
                      },
                      {
                        title: '操作',
                        width: 90,
                        render: (_, r) => (
                          <Popconfirm title="删除这条路由？" onConfirm={async () => {
                            await api.deleteRoute(r.name);
                            load();
                          }}>
                            <Button size="small" danger>删除</Button>
                          </Popconfirm>
                        )
                      }
                    ]}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    按优先级从小到大匹配，<b>命中即停</b>；需要同时发多个群就在一条路由里配多个通道。
                  </Typography.Text>
                </Space>
              )
            },
            {
              key: 'channels',
              label: `通道（${channels.length}）`,
              children: (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => {
                    chForm.setFieldsValue({ kind: 'webhook', config: '{\n  "url": "http://127.0.0.1:4131/hook"\n}' });
                    setChOpen(true);
                  }}>
                    新建通道
                  </Button>
                  <Table<api.ChannelRow>
                    size="small"
                    className="zo-table"
                    rowKey="name"
                    dataSource={channels}
                    pagination={false}
                    columns={[
                      { title: '通道', dataIndex: 'name', width: 180 },
                      { title: '类型', dataIndex: 'kind', width: 100, render: (v: string) => <Tag>{v}</Tag> },
                      { title: '说明', dataIndex: 'description', ellipsis: true },
                      {
                        title: '配置',
                        dataIndex: 'config',
                        width: 260,
                        render: (c: Record<string, unknown>) => (
                          <span className="zo-text-code" style={{ fontSize: 11 }}>
                            {c?.url ? String(c.url) : c?.webhook ? '（自定义 webhook）' : '（用全局默认）'}
                          </span>
                        )
                      },
                      {
                        title: '操作',
                        width: 90,
                        render: (_, r) => (
                          <Popconfirm title="删除这个通道？" onConfirm={async () => {
                            await api.deleteChannel(r.name);
                            load();
                          }}>
                            <Button size="small" danger>删除</Button>
                          </Popconfirm>
                        )
                      }
                    ]}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    类型：<code>feishu</code> 飞书群机器人 / <code>webhook</code> 通用 POST {`{"text": ...}`} / <code>log</code> 只落库不发送（验证路由用）
                  </Typography.Text>
                </Space>
              )
            },
            {
              key: 'oncall',
              label: `值班表（${rotations.length}）`,
              children: (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => {
                    ocForm.setFieldsValue({ name: 'default', members: '大明, 小王', start_date: dayjs() });
                    setOcOpen(true);
                  }}>
                    新建值班表
                  </Button>
                  <Table<api.RotationRow>
                    size="small"
                    className="zo-table"
                    rowKey="name"
                    dataSource={rotations}
                    pagination={false}
                    columns={[
                      { title: '值班表', dataIndex: 'name', width: 160 },
                      {
                        title: '成员',
                        dataIndex: 'members',
                        render: (m: string[]) => (m ?? []).map(x => <Tag key={x}>{x}</Tag>)
                      },
                      {
                        title: '今天',
                        width: 140,
                        render: (_, r) => (r.today?.member ? <Tag color="green">{r.today.member}</Tag> : <Typography.Text type="secondary">未排班</Typography.Text>)
                      },
                      { title: '起始日', dataIndex: 'start_date', width: 120 },
                      {
                        title: '操作',
                        width: 90,
                        render: (_, r) => (
                          <Popconfirm title="删除这张值班表？" onConfirm={async () => {
                            await api.deleteOncall(r.name);
                            load();
                          }}>
                            <Button size="small" danger>删除</Button>
                          </Popconfirm>
                        )
                      }
                    ]}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    按自然日轮换：起始日当班是第一个成员，之后每天下移一位；推送时会把「当前值班」写进消息。
                  </Typography.Text>
                </Space>
              )
            }
          ]}
        />
      </Card>

      {/* 通道 */}
      <Modal open={chOpen} title="通道" onCancel={() => setChOpen(false)} onOk={saveChannel} okText="保存" destroyOnClose>
        <Form form={chForm} layout="vertical">
          <Row gutter={8}>
            <Col span={12}>
              <Form.Item name="name" label="名称" rules={[{ required: true }]}>
                <Input placeholder="ops-webhook" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="kind" label="类型" rules={[{ required: true }]}>
                <Select options={[
                  { label: '飞书群机器人', value: 'feishu' },
                  { label: '通用 webhook', value: 'webhook' },
                  { label: '只记日志', value: 'log' }
                ]} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="description" label="说明">
            <Input placeholder="给谁看 / 什么场景用" />
          </Form.Item>
          <Form.Item name="config" label="配置（JSON）" tooltip="feishu: {webhook, secret} · webhook: {url, headers}">
            <Input.TextArea rows={5} style={{ fontFamily: 'var(--zo-font-mono)', fontSize: 12 }} />
          </Form.Item>
        </Form>
      </Modal>

      {/* 路由 */}
      <Modal open={rtOpen} title="路由" onCancel={() => setRtOpen(false)} onOk={saveRoute} okText="保存" destroyOnClose>
        <Form form={rtForm} layout="vertical">
          <Row gutter={8}>
            <Col span={14}>
              <Form.Item name="name" label="名称" rules={[{ required: true }]}>
                <Input placeholder="p0-critical" />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item name="priority" label="优先级" tooltip="数字越小越先匹配；命中即停">
                <InputNumber min={1} max={999} style={{ width: '100%' }} placeholder="100" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={8}>
            <Col span={12}>
              <Form.Item name="severity" label="级别（可多选）">
                <Select mode="multiple" allowClear options={[
                  { label: 'P0', value: 'P0' },
                  { label: 'P1', value: 'P1' },
                  { label: 'P2', value: 'P2' }
                ]} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="service" label="服务">
                <Input placeholder="pg / api（留空=不限）" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={8}>
            <Col span={12}>
              <Form.Item name="environment" label="环境">
                <Input placeholder="prod（留空=不限）" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="name_contains" label="名称包含">
                <Input placeholder="OOM（留空=不限）" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="channel_names" label="发给哪些通道" rules={[{ required: true, message: '至少选一个通道' }]}>
            <Select mode="multiple" options={channels.map(c => ({ label: c.name, value: c.name }))} />
          </Form.Item>
        </Form>
      </Modal>

      {/* 值班 */}
      <Modal open={ocOpen} title="值班表" onCancel={() => setOcOpen(false)} onOk={saveRotation} okText="保存" destroyOnClose>
        <Form form={ocForm} layout="vertical">
          <Form.Item name="name" label="名称" tooltip="与服务同名则只对该服务生效；default 作为兜底">
            <Input placeholder="default" />
          </Form.Item>
          <Form.Item name="members" label="成员（按顺序轮换）" rules={[{ required: true }]}>
            <Input placeholder="大明, 小王, 小李" />
          </Form.Item>
          <Form.Item name="start_date" label="起始日" tooltip="起始日当班的是第一个成员">
            <Input placeholder="2026-11-22" />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
