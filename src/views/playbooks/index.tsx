import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  message
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PlusOutlined, ReloadOutlined, ThunderboltOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import * as api from '@/service/api/alert';
import type { PlaybookRow } from '@/service/api/alert';
import { isHandledError } from '@/service/request';

/**
 * 处置预案（playbook）绑定：哪条告警 → 跑哪个编排。
 *
 * 三个取舍：
 * 1. **冷却时间必须显式可见**。它决定了「一次故障会不会把预案跑成风暴」，
 *    藏在配置里不显示，等于把最危险的那个旋钮藏起来。
 * 2. **显示「24 小时内触发次数」**。配完不响和配了乱响，都靠这个数字发现。
 * 3. **匹配条件用自然语言拼给人看**，而不是让运维读 JSON。
 */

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

export default function Playbooks() {
  const [rows, setRows] = useState<PlaybookRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<FormValues>();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.listPlaybooks();
      setRows(r.items ?? []);
    } catch (err) {
      if (!isHandledError(err)) message.error('加载预案失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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
      load();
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
      load();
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
      width: 200,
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
      width: 90,
      render: (_, r) => (
        <Popconfirm title={`删除预案「${r.name}」？`} onConfirm={() => remove(r)} okText="删除" cancelText="取消">
          <Button type="link" size="small" danger>
            删除
          </Button>
        </Popconfirm>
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
            处置预案
          </Space>
        }
        extra={
          <Space>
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
            <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>
              刷新
            </Button>
          </Space>
        }
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          告警命中条件后会启动对应的处置编排；同一预案在冷却窗口内只触发一次。编排里的审批与验证由任务调度执行。
        </Typography.Paragraph>
        <Table<PlaybookRow>
          className="zo-table"
          size="small"
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={rows}
          scroll={{ x: 'max-content' }}
          pagination={false}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="还没有绑定：告警只会通知，不会自动进入处置流程"
              />
            )
          }}
        />
      </Card>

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
                <Input placeholder="runbook-p0-demo" />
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
