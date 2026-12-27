import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { CloudDownloadOutlined, ExperimentOutlined, PlusOutlined, ReloadOutlined, ThunderboltOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import * as api from '@/service/api/alert';
import type { PlaybookRow } from '@/service/api/alert';
import { agentJsonFetch } from '@/service/api/agent/client';
import { isHandledError } from '@/service/request';

function matchText(m: PlaybookRow['match'] | undefined) {
  const parts: string[] = [];
  if (!m) return '（条件缺失）';
  if (m.severity?.length) parts.push(m.severity.join('/'));
  if (m.service) parts.push(`服务=${m.service}`);
  if (m.signal_kind) parts.push(`种类=${m.signal_kind}`);
  if (m.name_contains) parts.push(`名称含「${m.name_contains}」`);
  if (m.environment) parts.push(`环境=${m.environment}`);
  return parts.length ? parts.join(' · ') : '（未设置，不会命中任何告警）';
}

interface FormValues {
  name: string;
  severity?: string[];
  service?: string;
  name_contains?: string;
  job_name: string;
  cooldown_minutes: number;
}

interface DrillStep {
  index: number;
  name: string;
  type: string;
  group?: string;
  mode: string;
  ok: boolean;
  ms: number;
  detail: string;
}

interface DrillResult {
  playbook_id: number;
  playbook_name: string;
  job_name: string;
  job_severity: string;
  cooldown_minutes: number;
  ok: boolean;
  status: string;
  duration_ms: number;
  note: string;
  steps: DrillStep[];
}

interface PlaybookRunRow {
  id: number;
  playbook_id: number;
  playbook_name: string;
  alert_id: number;
  job_name: string;
  status: string;
  error?: string;
  at: string;
}

export default function Playbooks() {
  const [rows, setRows] = useState<PlaybookRow[]>([]);
  const [runs, setRuns] = useState<PlaybookRunRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [drillingId, setDrillingId] = useState<number | null>(null);
  const [drillReport, setDrillReport] = useState<DrillResult | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<FormValues>();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, runRes] = await Promise.all([
        api.listPlaybooks(),
        agentJsonFetch<{ items: PlaybookRunRow[] }>('/alert/api/playbook-runs?limit=20').catch(() => ({ items: [] }))
      ]);
      setRows(r.items ?? []);
      setRuns(runRes.items ?? []);
    } catch (err) {
      if (!isHandledError(err)) message.error('加载预案失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const seedPack = async () => {
    setSeeding(true);
    try {
      const res = await agentJsonFetch<{
        pack_total: number;
        jobs_created: number;
        playbooks_created: number;
        skills_synced: number;
      }>('/agent/api/playbooks/seed-pack', { method: 'POST', body: JSON.stringify({}) });
      message.success(
        `标准资产包同步完成：共 ${res.pack_total} 套预案（新导入预案 ${res.playbooks_created} 条 / 编排 ${res.jobs_created} 条，同步排障技能 ${res.skills_synced} 项）`
      );
      await load();
    } catch (e) {
      message.error(e instanceof Error ? e.message : '导入标准预案包失败');
    } finally {
      setSeeding(false);
    }
  };

  const runDrill = async (row: PlaybookRow) => {
    setDrillingId(row.id);
    try {
      const res = await agentJsonFetch<DrillResult>(`/agent/api/playbooks/${row.id}/drill`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      setDrillReport(res);
      if (res.ok) {
        message.success(`预案「${row.name}」干跑演练通过（零写副作用）`);
      } else {
        message.warning(`预案「${row.name}」演练检出不可达只读步骤，请查看演练报告`);
      }
      await load();
    } catch (e) {
      message.error(e instanceof Error ? e.message : '干跑演练失败');
    } finally {
      setDrillingId(null);
    }
  };

  const submit = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const match: Record<string, unknown> = {};
      if (v.severity?.length) match.severity = v.severity;
      if (v.service) match.service = v.service;
      if (v.name_contains) match.name_contains = v.name_contains;
      await api.createPlaybook({
        name: v.name,
        match,
        job_name: v.job_name,
        cooldown_minutes: v.cooldown_minutes,
        enabled: true
      });
      message.success('已创建');
      setOpen(false);
      form.resetFields();
      await load();
    } catch (err) {
      if (!isHandledError(err)) message.error('创建失败');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: PlaybookRow) => {
    try {
      await api.deletePlaybook(row.id);
      message.success('已删除');
      await load();
    } catch (err) {
      if (!isHandledError(err)) message.error('删除失败');
    }
  };

  const columns: ColumnsType<PlaybookRow> = [
    {
      title: '预案',
      dataIndex: 'name',
      ellipsis: true,
      render: (_, r) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{r.name}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {matchText(r.match)}
          </Typography.Text>
        </Space>
      )
    },
    {
      title: '执行的任务',
      dataIndex: 'job_name',
      width: 240,
      render: v => <Tag icon={<ThunderboltOutlined />}>{v}</Tag>
    },
    {
      title: '冷却',
      dataIndex: 'cooldown_minutes',
      width: 90,
      render: v => <span style={{ fontVariantNumeric: 'tabular-nums' }}>{v} 分钟</span>
    },
    {
      title: '24h 触发',
      dataIndex: 'fired_24h',
      width: 90,
      align: 'right',
      render: v => <span style={{ fontVariantNumeric: 'tabular-nums' }}>{v}</span>
    },
    {
      title: '最近触发',
      dataIndex: 'last_fired_at',
      width: 150,
      render: v =>
        v ? (
          <Tooltip title={dayjs(v).format('YYYY-MM-DD HH:mm:ss')}>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{dayjs(v).format('MM-DD HH:mm:ss')}</span>
          </Tooltip>
        ) : (
          <Typography.Text type="secondary">从未触发</Typography.Text>
        )
    },
    {
      title: '操作',
      width: 168,
      fixed: 'right',
      render: (_, r) => (
        <Space size={4} style={{ whiteSpace: 'nowrap' }}>
          <Tooltip title="无副作用沙盒演练：真实探活只读步骤，拦截所有写操作与审批外呼，并记入演练历史">
            <Button
              type="link"
              size="small"
              icon={<ExperimentOutlined />}
              loading={drillingId === r.id}
              onClick={() => void runDrill(r)}
            >
              干跑演练
            </Button>
          </Tooltip>
          <Popconfirm title={`删除预案「${r.name}」？`} onConfirm={() => remove(r)} okText="删除" cancelText="取消">
            <Button type="link" size="small" danger>
              删除
            </Button>
          </Popconfirm>
        </Space>
      )
    }
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card
        size="small"
        title={
          <Space>
            <ThunderboltOutlined />
            <span>处置预案（共 {rows.length} 条）</span>
          </Space>
        }
        extra={
          <Space wrap>
            <Tooltip title="幂等导入平台内置的 20 套高频标准处置预案（含配套 ZebraJob 多步编排）与 11 项排障技能">
              <Button size="small" icon={<CloudDownloadOutlined />} loading={seeding} onClick={() => void seedPack()}>
                导入标准预案包 (20+)
              </Button>
            </Tooltip>
            <Button
              size="small"
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                form.setFieldsValue({ cooldown_minutes: 30 });
                setOpen(true);
              }}
            >
              新建绑定
            </Button>
            <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
              刷新
            </Button>
          </Space>
        }
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          告警命中条件后会启动对应的处置编排；同一预案在冷却窗口内只触发一次。上线前可点击「干跑演练」做零副作用连通性校验。
        </Typography.Paragraph>
        <Table<PlaybookRow>
          className="zo-table"
          size="small"
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={rows}
          scroll={{ x: 920 }}
          pagination={{ pageSize: 15, showSizeChanger: true }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="还没有绑定：可点击右上角「导入标准预案包 (20+)」一键开箱"
              />
            )
          }}
        />
      </Card>

      <Card size="small" title={`最近触发与演练记录（${runs.length}）`}>
        <Table<PlaybookRunRow>
          className="zo-table"
          size="small"
          rowKey="id"
          dataSource={runs}
          scroll={{ x: 820 }}
          pagination={{ pageSize: 8, hideOnSinglePage: true }}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无预案触发或干跑演练记录" /> }}
          columns={[
            {
              title: '时间',
              dataIndex: 'at',
              width: 156,
              render: (v: string) => (
                <span style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12 }}>
                  {dayjs(v).format('MM-DD HH:mm:ss')}
                </span>
              )
            },
            { title: '预案', dataIndex: 'playbook_name', width: 220, ellipsis: true },
            {
              title: '编排任务',
              dataIndex: 'job_name',
              width: 220,
              render: (v: string) => <Tag>{v}</Tag>
            },
            {
              title: '结果 / 类型',
              dataIndex: 'status',
              width: 130,
              render: (v: string) => {
                if (v === 'drilled') return <Tag color="cyan">演练通过</Tag>;
                if (v === 'drill_failed') return <Tag color="orange">演练发现异常</Tag>;
                if (v === 'triggered') return <Tag color="green">真实触发</Tag>;
                if (v === 'skipped_cooldown') return <Tag>冷却跳过</Tag>;
                return <Tag color="red">{v}</Tag>;
              }
            },
            {
              title: '说明',
              dataIndex: 'error',
              ellipsis: true,
              render: (v?: string, r?: PlaybookRunRow) =>
                v || (r?.alert_id ? `关联告警 #${r.alert_id}` : '—')
            }
          ]}
        />
      </Card>

      <Modal
        open={!!drillReport}
        onCancel={() => setDrillReport(null)}
        footer={
          <Button type="primary" onClick={() => setDrillReport(null)}>
            关闭演练报告
          </Button>
        }
        width={780}
        title={
          drillReport ? (
            <Space size={8}>
              <ExperimentOutlined />
              <span>预案干跑演练报告 · {drillReport.playbook_name}</span>
              <Tag color={drillReport.ok ? 'green' : 'orange'}>
                {drillReport.ok ? '全步骤就绪' : '存在不可达步骤'}
              </Tag>
            </Space>
          ) : null
        }
      >
        {drillReport ? (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Alert
              type={drillReport.ok ? 'success' : 'warning'}
              showIcon
              message={drillReport.note}
              description="沙盒演练保证：所有写操作（POST/PUT/PATCH/DELETE）与人工审批节点均在沙盒内拦截模拟，未对集群、数据库或飞书群产生任何真实变更。"
            />
            <Descriptions size="small" column={3} bordered>
              <Descriptions.Item label="绑定编排">{drillReport.job_name}</Descriptions.Item>
              <Descriptions.Item label="任务风险级别">{drillReport.job_severity}</Descriptions.Item>
              <Descriptions.Item label="冷却窗口">{drillReport.cooldown_minutes} 分钟</Descriptions.Item>
            </Descriptions>
            <Table<DrillStep>
              className="zo-table"
              size="small"
              rowKey="index"
              pagination={false}
              scroll={{ x: 660 }}
              dataSource={drillReport.steps}
              columns={[
                { title: '#', dataIndex: 'index', width: 48 },
                {
                  title: '步骤名称',
                  dataIndex: 'name',
                  width: 210,
                  render: (v: string, r) => (
                    <Space size={4}>
                      <span>{v}</span>
                      {r.group ? <Tag color="blue">并发:{r.group}</Tag> : null}
                    </Space>
                  )
                },
                {
                  title: '演练模式',
                  dataIndex: 'mode',
                  width: 140,
                  render: (v: string) =>
                    v === 'live_readonly_probe' ? (
                      <Tag color="green">真实只读探活</Tag>
                    ) : v === 'sandbox_simulated' ? (
                      <Tag color="gold">审批闸门模拟</Tag>
                    ) : (
                      <Tag color="purple">写操作沙盒拦截</Tag>
                    )
                },
                {
                  title: '结果',
                  dataIndex: 'ok',
                  width: 84,
                  render: (v: boolean, r) => (
                    <Badge status={v ? 'success' : 'error'} text={v ? `${r.ms}ms` : '异常'} />
                  )
                },
                { title: '详情', dataIndex: 'detail', ellipsis: true }
              ]}
            />
          </Space>
        ) : null}
      </Modal>

      <Modal
        open={open}
        title="新建处置预案绑定"
        okText="创建"
        confirmLoading={saving}
        onOk={submit}
        onCancel={() => setOpen(false)}
        width={640}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" size="small" style={{ marginTop: 12 }}>
          <Form.Item name="name" label="预案名" rules={[{ required: true, message: '必填' }]}>
            <Input placeholder="p0-go-demo-cleanup" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="severity" label="级别" tooltip="留空 = 不限级别">
                <Select
                  mode="multiple"
                  allowClear
                  placeholder="P0 / P1"
                  options={['P0', 'P1', 'P2'].map(s => ({ label: s, value: s }))}
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="service" label="服务" tooltip="留空 = 不限服务">
                <Input placeholder="go-demo" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="name_contains" label="告警名包含">
                <Input placeholder="HighError" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={14}>
              <Form.Item
                name="job_name"
                label="执行的编排任务（ZebraJob 里的任务名）"
                rules={[{ required: true, message: '必填' }]}
              >
                <Input placeholder="rb-04-gateway-5xx-spike-guard" />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item
                name="cooldown_minutes"
                label="冷却（分钟）"
                tooltip="一次故障会持续重发，冷却避免预案被反复执行"
                rules={[{ required: true }]}
              >
                <InputNumber min={0} max={10080} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </Space>
  );
}
