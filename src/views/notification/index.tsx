import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  TimePicker,
  Tag,
  Typography
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import * as api from '@/service/api/alert';
import OncallCalendar from './OncallCalendar';
import { isHandledError } from '@/service/request';


const UNIT_LABEL: Record<string, string> = { hour: '小时', day: '天', week: '周', month: '月' };

/** 每 1 周 / 每 12 小时 / 每 2 月 */
const periodText = (r: api.RotationRow) => {
  const unit = r.period_unit || 'day';
  const n = Number(r.period_count ?? 1);
  if (unit === 'hour') return `每 ${r.period_hours ?? n} 小时换一班`;
  return `每 ${n} ${UNIT_LABEL[unit] || '天'}换一班`;
};

export default function Notification() {
  const [channels, setChannels] = useState<api.ChannelRow[]>([]);
  const [routes, setRoutes] = useState<api.RouteRow[]>([]);
  // 默认停在「路由」页签。这里原来写的是 'route'，而 Tabs 的 item key 是 'routes'，
  // 对不上 → 首屏 activeKey 匹配不到任何页签，内容区是空的（看起来像"没默认选中"）。
  const [tab, setTab] = useState('routes');
  const [calRot, setCalRot] = useState<string>('');
  const [rotations, setRotations] = useState<api.RotationRow[]>([]);
  const [overrides, setOverrides] = useState<api.OverrideRow[]>([]);
  const [btOpen, setBtOpen] = useState(false);
  const [btForm] = Form.useForm();
  const ovValuesRef = useRef<any>(null);
  const [health, setHealth] = useState<api.ChannelHealth[]>([]);
  const [contacts, setContacts] = useState<api.ContactRow[]>([]);
  const [holidays, setHolidays] = useState<api.HolidayRow[]>([]);
  const [hdOpen, setHdOpen] = useState(false);
  const [hdForm] = Form.useForm();
  const [ctOpen, setCtOpen] = useState(false);
  const [ctForm] = Form.useForm();
  const [healthSummary, setHealthSummary] = useState<{ channels: number; attempted: number; failed: number; worst: api.ChannelHealth | null } | null>(null);
  const [ovOpen, setOvOpen] = useState(false);
  const [ovForm] = Form.useForm();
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
      const [c, r, o, h, ct, hd] = await Promise.all([
        api.listChannels(),
        api.listRoutes(),
        api.listOncall(),
        api.channelsHealth(24).catch(() => null),
        api.listContacts().catch(() => null),
        api.listHolidays().catch(() => null)
      ]);
      setContacts(ct?.items ?? []);
      setHolidays(hd?.items ?? []);
      if (h) {
        setHealth(h.items ?? []);
        setHealthSummary(h.summary ?? null);
      }
      setChannels(c.items ?? []);
      setRoutes(r.items ?? []);
      setRotations(o.items ?? []);
      setOverrides(o.overrides ?? []);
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
      start_date: v.start_date ? dayjs(v.start_date).format('YYYY-MM-DD') : undefined,
      period_unit: v.period_unit || 'day',
      period_count: Number(v.period_count ?? 1),
      workdays_only: !!v.workdays_only,
      handoff_time: v.handoff_time ? dayjs(v.handoff_time).format('HH:mm') : '09:00'
    });
    setOcOpen(false);
    load();
  };

  const saveHoliday = async () => {
    const v = await hdForm.validateFields();
    await api.putHoliday({
      day: dayjs(v.day).format('YYYY-MM-DD'),
      name: v.name || '',
      kind: v.kind || 'holiday',
      note: ''
    });
    setHdOpen(false);
    load();
  };

  const saveContact = async () => {
    const v = await ctForm.validateFields();
    await api.putContact({
      name: v.name,
      channel: v.channel || 'feishu',
      external_id: v.external_id,
      note: v.note || '',
      enabled: true
    });
    setCtOpen(false);
    load();
  };

  const saveOverride = async (onConflict: 'reject' | 'replace' = 'reject') => {
    const v = onConflict === 'replace' && ovValuesRef.current ? ovValuesRef.current : await ovForm.validateFields();
    if (onConflict === 'reject') ovValuesRef.current = v;
    const body = {
      rotation_name: v.rotation_name,
      member: v.member,
      start_at: dayjs(v.range[0]).toISOString(),
      end_at: dayjs(v.range[1]).toISOString(),
      reason: v.reason || '',
      on_conflict: onConflict
    };
    try {
      await api.createOverride(body);
      setOvOpen(false);
      load();
    } catch (err: any) {
      // 409 表示该时段已经有人顶班。直接失败会让用户只能先去日历里删记录，
      // 所以把冲突原文摆出来，并给一个显式的「替换」——替换会删掉重叠的那几条。
      const detail = err?.response?.data?.detail || err?.message || String(err);
      if (String(err?.response?.status) === '409' || String(detail).includes('该时段已有换班')) {
        Modal.confirm({
          title: '这个时段已经有人换班',
          content: detail,
          okText: '替换（删除重叠记录）',
          cancelText: '返回修改',
          okButtonProps: { danger: true },
          onOk: () => saveOverride('replace'),
        });
        return;
      }
      message.error('保存换班失败');
    }
  };

  const saveHolidaysBatch = async () => {
    const v = await btForm.validateFields();
    const start = dayjs(v.range[0]);
    const end = dayjs(v.range[1]);
    const items: api.HolidayRow[] = [];
    for (let d = start; !d.isAfter(end, 'day'); d = d.add(1, 'day')) {
      if (v.skipWeekend && [0, 6].includes(d.day())) continue;
      items.push({ day: d.format('YYYY-MM-DD'), name: v.name || '', kind: v.kind || 'holiday', note: '' });
    }
    if (!items.length) {
      message.warning('这个区间里没有可写入的日期');
      return;
    }
    const r = await api.putHolidaysBatch({ items, overwrite: true });
    message.success(`已写入 ${r.written} 天${r.skipped ? `，跳过 ${r.skipped} 天` : ''}`);
    setBtOpen(false);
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
        <Tabs activeKey={tab} onChange={setTab}items={[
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
                    scroll={{ x: 'max-content' }}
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
                    scroll={{ x: 'max-content' }}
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
                          <span className="zo-text-code" style={{ fontSize: 12 }}>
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

                  <div style={{ marginTop: 8 }}>
                    <Space size={8} wrap style={{ marginBottom: 8 }}>
                      <Typography.Text strong>通道健康度</Typography.Text>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        近 24 小时 · 只算已发送/失败，跳过（静默、冷却、抖动抑制）不算失败
                      </Typography.Text>
                      {healthSummary?.worst && healthSummary.worst.success_rate !== null && (healthSummary.worst.success_rate as number) < 1 ? (
                        <Tag color="red">
                          最差：{healthSummary.worst.channel} {Math.round((healthSummary.worst.success_rate ?? 0) * 100)}%
                        </Tag>
                      ) : null}
                    </Space>
                    <Table<api.ChannelHealth>
                      size="small"
                      className="zo-table"
                      rowKey="channel"
                      scroll={{ x: 'max-content' }}
                      pagination={false}
                      dataSource={health}
                      columns={[
                        { title: '通道', dataIndex: 'channel', width: 150 },
                        {
                          title: '成功率',
                          width: 190,
                          render: (_, r) =>
                            r.success_rate === null ? (
                              <Typography.Text type="secondary" style={{ fontSize: 12 }}>无投递</Typography.Text>
                            ) : (
                              <Space size={8}>
                                <div style={{ width: 80, height: 6, borderRadius: 3, background: 'var(--zb-surface2)' }}>
                                  <div
                                    style={{
                                      width: `${Math.round(r.success_rate * 100)}%`,
                                      height: '100%',
                                      borderRadius: 3,
                                      background:
                                        r.success_rate >= 1 ? 'var(--zb-success)'
                                        : r.success_rate >= 0.8 ? 'var(--zb-warning)' : 'var(--zb-danger)'
                                    }}
                                  />
                                </div>
                                <span className="zb-num" style={{ fontSize: 12 }}>{Math.round(r.success_rate * 100)}%</span>
                              </Space>
                            )
                        },
                        { title: '成功', dataIndex: 'sent', width: 64, className: 'zb-num' },
                        { title: '失败', dataIndex: 'failed', width: 64, className: 'zb-num' },
                        { title: '跳过', dataIndex: 'skipped', width: 64, className: 'zb-num' },
                        {
                          title: '最近失败原因',
                          render: (_, r) =>
                            r.last_error ? (
                              <Typography.Text type="secondary" style={{ fontSize: 12 }} ellipsis>{r.last_error}</Typography.Text>
                            ) : <Typography.Text type="secondary" style={{ fontSize: 12 }}>—</Typography.Text>
                        },
                        {
                          title: '最后推送',
                          width: 120,
                          render: (_, r) => (r.last_at ? <span className="zo-text-caption">{dayjs(r.last_at).format('MM-DD HH:mm')}</span> : '—')
                        }
                      ]}
                    />
                  </div>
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
                    ocForm.resetFields();
                    ocForm.setFieldsValue({
                      name: '',
                      members: '',
                      start_date: dayjs().format('YYYY-MM-DD'),
                      handoff_time: dayjs('09:00', 'HH:mm'),
                      period_count: 1,
                      period_unit: 'day'
                    });
                    setOcOpen(true);
                  }}>
                    新建值班表
                  </Button>
                  <Table<api.RotationRow>
                    size="small"
                    className="zo-table"
                    rowKey="name"
                    dataSource={rotations}
                    scroll={{ x: 'max-content' }}
                    pagination={false}
                    columns={[
                      { title: '值班表', dataIndex: 'name', width: 160 },
                      {
                        title: '成员',
                        dataIndex: 'members',
                        render: (m: string[]) => (m ?? []).map(x => <Tag key={x}>{x}</Tag>)
                      },
                      {
                        title: '现在谁',
                        width: 200,
                        render: (_, r) =>
                          r.today?.member ? (
                            <Space size={4} wrap>
                              <Tag color={r.today.override ? 'orange' : 'green'}>{r.today.member}</Tag>
                              {r.today.override ? <Tag>换班</Tag> : null}
                              {r.today.shift_end ? (
                                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                  至 {dayjs(r.today.shift_end).format('MM-DD HH:mm')}
                                </Typography.Text>
                              ) : null}
                            </Space>
                          ) : (
                            <Typography.Text type="secondary">未排班</Typography.Text>
                          )
                      },
                      {
                        title: '轮换周期',
                        width: 190,
                        render: (_, r) => (
                          <span className="zo-text-caption">
                            {periodText(r)} · {r.handoff_time || '09:00'} 交接
                            {r.workdays_only ? <Tag style={{ marginLeft: 8 }}>仅工作日</Tag> : null}
                          </span>
                        )
                      },
                      { title: '起始日', dataIndex: 'start_date', width: 110 },
                      {
                        title: '操作',
                        width: 150,
                        render: (_, r) => (
                          <Space size={4}>
                            <Button size="small" onClick={() => {
                              ocForm.resetFields();
                              ocForm.setFieldsValue({
                                name: r.name,
                                members: (r.members ?? []).join(', '),
                                start_date: r.start_date,
                                handoff_time: dayjs(r.handoff_time || '09:00', 'HH:mm'),
                                period_count: r.period_count ?? 1,
                                period_unit: r.period_unit ?? 'day'
                              });
                              setOcOpen(true);
                            }}>
                              编辑
                            </Button>
                            <Popconfirm title="删除这张值班表？" onConfirm={async () => {
                              await api.deleteOncall(r.name);
                              load();
                            }}>
                              <Button size="small" danger>删除</Button>
                            </Popconfirm>
                          </Space>
                        )
                      }
                    ]}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    从「起始日 + 交接时间」开始算第 0 班，每 <b>1 日 / 1 周 / 1 月</b>换一个人，按成员顺序轮。
                    月按自然月加（1-31 加一月落到 2-28/29），不做 30 天近似。
                  </Typography.Text>

                  <div style={{ marginTop: 16, marginBottom: 8 }}>
                    <Space size={8} wrap>
                      <Typography.Text strong>值班日历</Typography.Text>
                      <Select
                        size="small"
                        style={{ minWidth: 160 }}
                        value={calRot || rotations[0]?.name}
                        onChange={setCalRot}
                        options={rotations.map(r => ({ label: `${r.name}（${periodText(r)}）`, value: r.name }))}
                        placeholder="选择值班表"
                      />
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        点格子直接改班（按天或按班次）
                      </Typography.Text>
                    </Space>
                  </div>
                  <OncallCalendar
                    rotation={rotations.find(r => r.name === (calRot || rotations[0]?.name)) ?? null}
                    onChanged={load}
                  />

                  <Space style={{ marginTop: 16, marginBottom: 8 }}>
                    <Typography.Text strong>节假日 / 调休</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      「仅工作日」的值班表靠它判断哪天不换人；调休上班（周六补班）按工作日算
                    </Typography.Text>
                    <Button size="small" icon={<PlusOutlined />} onClick={() => {
                      hdForm.setFieldsValue({ kind: 'holiday' });
                      setHdOpen(true);
                    }}>
                      新增
                    </Button>
                    <Button size="small" onClick={() => {
                      btForm.setFieldsValue({ kind: 'holiday', skipWeekend: false, name: '' });
                      setBtOpen(true);
                    }}>
                      批量导入
                    </Button>
                  </Space>
                  <Table<api.HolidayRow>
                    size="small"
                    className="zo-table"
                    rowKey="day"
                    dataSource={holidays}
                    scroll={{ x: 'max-content' }}
                    pagination={false}
                    columns={[
                      { title: '日期', dataIndex: 'day', width: 120 },
                      { title: '名称', dataIndex: 'name', width: 160 },
                      {
                        title: '类型',
                        dataIndex: 'kind',
                        width: 110,
                        render: (v: string) => (v === 'workday' ? <Tag color="blue">调休上班</Tag> : <Tag>节假日</Tag>)
                      },
                      {
                        title: '操作',
                        width: 90,
                        render: (_, r) => (
                          <Popconfirm title="删除这条日期？" onConfirm={async () => {
                            await api.deleteHoliday(r.day);
                            load();
                          }}>
                            <Button size="small" danger>删除</Button>
                          </Popconfirm>
                        )
                      }
                    ]}
                  />

                  <Space style={{ marginTop: 16, marginBottom: 8 }}>
                    <Typography.Text strong>联系人绑定</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      飞书 @ 人需要 open_id；没绑定就只发纯文本（不猜，避免 @ 错人）
                    </Typography.Text>
                    <Button size="small" icon={<PlusOutlined />} onClick={() => {
                      ctForm.setFieldsValue({ channel: 'feishu' });
                      setCtOpen(true);
                    }}>
                      新增
                    </Button>
                  </Space>
                  <Table<api.ContactRow>
                    size="small"
                    className="zo-table"
                    rowKey={r => `${r.name}-${r.channel}`}
                    dataSource={contacts}
                    scroll={{ x: 'max-content' }}
                    pagination={false}
                    columns={[
                      { title: '值班人', dataIndex: 'name', width: 140 },
                      { title: '通道', dataIndex: 'channel', width: 100, render: (v: string) => <Tag>{v}</Tag> },
                      {
                        title: '外部 ID',
                        dataIndex: 'external_id',
                        render: (v: string) => <span className="zo-text-code" style={{ fontSize: 12 }}>{v}</span>
                      },
                      { title: '备注', dataIndex: 'note', ellipsis: true },
                      {
                        title: '操作',
                        width: 150,
                        render: (_, r) => (
                          <Space size={4}>
                            <Button size="small" onClick={() => {
                              ctForm.setFieldsValue(r);
                              setCtOpen(true);
                            }}>编辑</Button>
                            <Popconfirm title="删除这条绑定？删除后不再 @ 到此人" onConfirm={async () => {
                              await api.deleteContact(r.name, r.channel);
                              load();
                            }}>
                              <Button size="small" danger>删除</Button>
                            </Popconfirm>
                          </Space>
                        )
                      }
                    ]}
                  />

                  <Space style={{ marginTop: 16 }}>
                    <Typography.Text strong>临时换班</Typography.Text>
                    <Button size="small" icon={<PlusOutlined />} onClick={() => {
                      ovForm.setFieldsValue({ rotation_name: rotations[0]?.name, range: [dayjs(), dayjs().add(1, 'day')] });
                      setOvOpen(true);
                    }}>
                      新增
                    </Button>
                  </Space>
                  <Table<api.OverrideRow>
                    size="small"
                    className="zo-table"
                    rowKey="id"
                    dataSource={overrides}
                    scroll={{ x: 'max-content' }}
                    pagination={false}
                    columns={[
                      { title: '值班表', dataIndex: 'rotation_name', width: 140 },
                      { title: '顶班人', dataIndex: 'member', width: 120, render: (v: string) => <Tag color="orange">{v}</Tag> },
                      {
                        title: '时段',
                        width: 260,
                        render: (_, r) => (
                          <span className="zo-text-caption">
                            {dayjs(r.start_at).format('MM-DD HH:mm')} → {dayjs(r.end_at).format('MM-DD HH:mm')}
                          </span>
                        )
                      },
                      { title: '原因', dataIndex: 'reason', ellipsis: true },
                      {
                        title: '操作',
                        width: 90,
                        render: (_, r) => (
                          <Popconfirm title="删除这条换班记录？" onConfirm={async () => { await api.deleteOverride(r.id); load(); }}>
                            <Button size="small" danger>删除</Button>
                          </Popconfirm>
                        )
                      }
                    ]}
                  />
                </Space>
              )
            }
          ]}
        />
      </Card>

      {/* 通道 */}
      <Modal open={chOpen} title="通道" onCancel={() => setChOpen(false)} onOk={saveChannel} okText="保存" destroyOnHidden>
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
      <Modal open={rtOpen} title="路由" onCancel={() => setRtOpen(false)} onOk={saveRoute} okText="保存" destroyOnHidden>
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

      {/* 节假日批量导入 */}
      <Modal
        open={btOpen}
        title="批量导入节假日 / 调休"
        onCancel={() => setBtOpen(false)}
        onOk={saveHolidaysBatch}
        okText="写入"
        destroyOnHidden
      >
        <Form form={btForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="range" label="日期区间" rules={[{ required: true, message: '选择起止日期' }]}>
            <DatePicker.RangePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="name" label="名称" tooltip="例如「春节」「国庆调休」，只作备注">
            <Input placeholder="春节" />
          </Form.Item>
          <Form.Item name="kind" label="类型" initialValue="holiday">
            <Select
              options={[
                { label: '节假日（休息，不交接）', value: 'holiday' },
                { label: '调休上班（按工作日算）', value: 'workday' },
              ]}
            />
          </Form.Item>
          <Form.Item name="skipWeekend" label="跳过周六周日" valuePropName="checked" tooltip="法定假期含周末时，周末不重复写入">
            <Switch />
          </Form.Item>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            区间内每一天都会写成一条记录，已存在的日期会被覆盖。
          </Typography.Text>
        </Form>
      </Modal>

      {/* 节假日 */}
      <Modal open={hdOpen} title="新增节假日 / 调休" onCancel={() => setHdOpen(false)} onOk={saveHoliday} okText="保存" destroyOnClose>
        <Form form={hdForm} layout="vertical">
          <Form.Item name="day" label="日期" rules={[{ required: true }]}>
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="name" label="名称">
            <Input placeholder="国庆节 / 春节补班" />
          </Form.Item>
          <Form.Item name="kind" label="类型" initialValue="holiday"
            tooltip="节假日=不交接；调休上班=虽然周末但要交接">
            <Select options={[
              { label: '节假日（休息）', value: 'holiday' },
              { label: '调休上班（周六补班）', value: 'workday' }
            ]} />
          </Form.Item>
        </Form>
      </Modal>

      {/* 联系人绑定 */}
      <Modal open={ctOpen} title="联系人绑定" onCancel={() => setCtOpen(false)} onOk={saveContact} okText="保存" destroyOnClose>
        <Form form={ctForm} layout="vertical">
          <Row gutter={8}>
            <Col span={12}>
              <Form.Item name="name" label="值班人（与值班表里的名字一致）" rules={[{ required: true }]}>
                <Input placeholder="大明" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="channel" label="通道" initialValue="feishu">
                <Select options={[{ label: 'feishu', value: 'feishu' }]} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="external_id" label="外部 ID（飞书 open_id）" rules={[{ required: true }]}>
            <Input placeholder="ou_xxxxxxxxxxxxxxxx" />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input placeholder="SRE 负责人" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 临时换班 */}
      <Modal open={ovOpen} title="临时换班" onCancel={() => setOvOpen(false)} onOk={() => saveOverride()} okText="保存" destroyOnClose>
        <Form form={ovForm} layout="vertical">
          <Row gutter={8}>
            <Col span={12}>
              <Form.Item name="rotation_name" label="值班表" rules={[{ required: true }]}>
                <Select options={rotations.map(r => ({ label: r.name, value: r.name }))} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="member" label="顶班人" rules={[{ required: true }]}>
                <Input placeholder="老李" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="range" label="时段" rules={[{ required: true }]}>
            <DatePicker.RangePicker showTime style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="reason" label="原因">
            <Input placeholder="老王请假" />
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
          <Row gutter={8}>
            <Col span={12}>
              <Form.Item name="start_date" label="起始日" tooltip="起始日 + 交接时间 = 第 0 班的开始">
                <Input placeholder="2026-11-22" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="handoff_time" label="交接时间" tooltip="每班在这个时刻交班（本地时区）">
                <TimePicker format="HH:mm" minuteStep={5} style={{ width: '100%' }} placeholder="09:00" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="workdays_only" label="只在工作日交接" valuePropName="checked"
            tooltip="开启后周末/节假日不换人，由上一个工作日的人继续值——周末出事也得有人。仅「日」周期生效。"
            initialValue={false}>
            <Switch size="small" checkedChildren="是" unCheckedChildren="否" />
          </Form.Item>
          <Form.Item label="轮换周期" tooltip="每几个「日/周/月」换一个人：日=每天一换，周=每周一换，月=每月一换" required>
            <Space.Compact style={{ width: '100%' }}>
              <Form.Item name="period_count" noStyle initialValue={1}>
                <InputNumber min={1} max={60} style={{ width: 90 }} placeholder="1" />
              </Form.Item>
              <Form.Item name="period_unit" noStyle initialValue="day">
                <Select
                  style={{ flex: 1 }}
                  options={[
                    { label: '日', value: 'day' },
                    { label: '周', value: 'week' },
                    { label: '月', value: 'month' }
                  ]}
                />
              </Form.Item>
            </Space.Compact>
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
}
