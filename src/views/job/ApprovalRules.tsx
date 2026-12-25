import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message
} from 'antd';
import { PlusOutlined, ThunderboltOutlined } from '@ant-design/icons';
import * as api from '@/service/api/job';

/**
 * 审批路由：什么操作归谁批。
 *
 * 这里刻意不做「超管绕过」——绕过一次就等于没路由；
 * 真要放开就在审批人里写 `*`，至少是白纸黑字的决定。
 */
export default function ApprovalRules({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<api.ApprovalRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [form] = Form.useForm();
  const [probeForm] = Form.useForm();
  const [probe, setProbe] = useState<api.RulePreview | null>(null);
  const [probeErr, setProbeErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.listApprovalRules();
      setRows(r.items ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const save = async () => {
    const v = await form.validateFields();
    await api.saveApprovalRule({
      name: v.name,
      priority: Number(v.priority ?? 100),
      enabled: v.enabled !== false,
      match: {
        ...(v.host ? { host: v.host } : {}),
        ...(v.keyword ? { keyword: v.keyword } : {}),
        ...(v.job_name ? { job_name: v.job_name } : {}),
        ...(v.method ? { method: v.method } : {})
      },
      approvers: (v.approvers || []).map((x: string) => x.trim()).filter(Boolean),
      min_approvals: Number(v.min_approvals ?? 0),
      note: v.note || ''
    });
    message.success('已保存');
    setEditOpen(false);
    load();
  };

  const runProbe = async () => {
    const v = await probeForm.validateFields();
    setProbeErr('');
    try {
      const r = await api.previewApprovalRule({
        job_name: v.job_name || '',
        target: v.target || '',
        method: v.method || 'GET',
        step_name: v.step_name || ''
      });
      setProbe(r);
    } catch (e) {
      const err = e as { message?: string };
      setProbe(null);
      setProbeErr(err?.message || '试算失败');
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={880}
      title={
        <Space>
          审批路由
          <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
            priority 小的先匹配，命中即停；审批人只能加严人数
          </Typography.Text>
        </Space>
      }
    >
      <Space style={{ marginBottom: 12 }}>
        <Button
          size="small"
          icon={<PlusOutlined />}
          onClick={() => {
            form.resetFields();
            form.setFieldsValue({ priority: 100, enabled: true, min_approvals: 0, approvers: [] });
            setEditOpen(true);
          }}
        >
          新建规则
        </Button>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          没命中任何规则 = 不限制审批人（旧行为）
        </Typography.Text>
      </Space>

      <Table<api.ApprovalRule>
        className="zo-table"
        size="small"
        rowKey="name"
        loading={loading}
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        pagination={false}
        columns={[
          { title: '规则', dataIndex: 'name', width: 150, ellipsis: true },
          { title: '优先级', dataIndex: 'priority', width: 80 },
          {
            title: '匹配',
            width: 250,
            ellipsis: true,
            render: (_, r) => (
              <span className="zo-text-caption">
                {[
                  r.match?.host ? `host=${r.match.host}` : '',
                  r.match?.method ? `method=${r.match.method}` : '',
                  r.match?.keyword ? `含「${r.match.keyword}」` : '',
                  r.match?.job_name ? `任务=${r.match.job_name}` : ''
                ]
                  .filter(Boolean)
                  .join(' · ') || '—'}
              </span>
            )
          },
          {
            title: '审批人',
            dataIndex: 'approvers',
            width: 170,
            render: (v: string[]) =>
              !v?.length || v.includes('*') ? <Tag>不限</Tag> : v.map(x => <Tag key={x}>{x}</Tag>)
          },
          {
            title: '最少人数',
            dataIndex: 'min_approvals',
            width: 90,
            render: (v: number) => (v > 0 ? v : <span className="zo-text-caption">按声明</span>)
          },
          {
            title: '启用',
            dataIndex: 'enabled',
            width: 70,
            render: (v: boolean) => (v ? '是' : '否')
          },
          {
            title: '操作',
            width: 120,
            render: (_, r) => (
              <Space size={4}>
                <Button
                  size="small"
                  type="link"
                  onClick={() => {
                    form.setFieldsValue({
                      name: r.name,
                      priority: r.priority,
                      enabled: r.enabled !== false,
                      host: r.match?.host,
                      method: r.match?.method,
                      keyword: r.match?.keyword,
                      job_name: r.match?.job_name,
                      approvers: r.approvers || [],
                      min_approvals: r.min_approvals ?? 0,
                      note: r.note
                    });
                    setEditOpen(true);
                  }}
                >
                  编辑
                </Button>
                <Popconfirm
                  title="删除这条规则？"
                  description="之后这类审批会退回「不限制审批人」"
                  onConfirm={async () => {
                    await api.deleteApprovalRule(r.name);
                    load();
                  }}
                >
                  <Button size="small" type="link" danger>
                    删除
                  </Button>
                </Popconfirm>
              </Space>
            )
          }
        ]}
      />

      <Typography.Title level={5} style={{ marginTop: 24, fontSize: 14 }}>
        试算
      </Typography.Title>
      <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 8 }}>
        填一个假设的步骤，看它会命中哪条规则、该谁批。改规则后先试算，比等真触发再发现归属错了便宜。
      </Typography.Paragraph>
      <Form form={probeForm} layout="inline" style={{ rowGap: 8 }}>
        <Form.Item name="job_name" label="任务名">
          <Input placeholder="db-cutover" style={{ width: 150 }} />
        </Form.Item>
        <Form.Item name="step_name" label="步骤">
          <Input placeholder="删库" style={{ width: 120 }} />
        </Form.Item>
        <Form.Item name="target" label="目标">
          <Input placeholder="http://db.internal/x" style={{ width: 210 }} />
        </Form.Item>
        <Form.Item name="method" label="方法" initialValue="POST">
          <Select
            style={{ width: 100 }}
            options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(x => ({ label: x, value: x }))}
          />
        </Form.Item>
        <Form.Item>
          <Button size="small" icon={<ThunderboltOutlined />} onClick={runProbe}>
            试算
          </Button>
        </Form.Item>
      </Form>
      {probe ? (
        <div style={{ marginTop: 10 }} className="zo-text-caption">
          {probe.matched ? (
            <>
              命中 <Tag>{probe.rule}</Tag> 审批人{' '}
              {probe.approvers.length && !probe.approvers.includes('*')
                ? probe.approvers.map(x => <Tag key={x}>{x}</Tag>)
                : <Tag>不限</Tag>}
              {probe.min_approvals > 0 ? ` · 至少 ${probe.min_approvals} 人` : ''}
            </>
          ) : (
            '没有命中任何规则 → 不限制审批人（旧行为）'
          )}
        </div>
      ) : null}
      {probeErr ? <div style={{ marginTop: 10, color: 'var(--zb-danger)' }}>{probeErr}</div> : null}

      <Drawer
        open={editOpen}
        onClose={() => setEditOpen(false)}
        width={520}
        title="审批规则"
        extra={
          <Space>
            <Button onClick={() => setEditOpen(false)}>取消</Button>
            <Button type="primary" onClick={save}>
              保存
            </Button>
          </Space>
        }
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="规则名" rules={[{ required: true }]}>
            <Input placeholder="db-prod-delete" />
          </Form.Item>
          <Space size={12} style={{ display: 'flex' }}>
            <Form.Item name="priority" label="优先级（小的先匹配）" initialValue={100}>
              <InputNumber min={0} max={9999} />
            </Form.Item>
            <Form.Item name="enabled" label="启用" valuePropName="checked" initialValue>
              <Switch size="small" />
            </Form.Item>
          </Space>
          <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
            匹配条件全部填写时是「且」关系；只填一个就只按那个判断。空条件不会被保存。
          </Typography.Text>
          <Space size={12} style={{ display: 'flex' }}>
            <Form.Item name="host" label="目标域名">
              <Input placeholder="db.internal" style={{ width: 180 }} />
            </Form.Item>
            <Form.Item name="method" label="方法">
              <Select
                allowClear
                style={{ width: 110 }}
                options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(x => ({ label: x, value: x }))}
              />
            </Form.Item>
          </Space>
          <Space size={12} style={{ display: 'flex' }}>
            <Form.Item name="keyword" label="关键字（任务/步骤/地址里包含）">
              <Input placeholder="pg" style={{ width: 200 }} />
            </Form.Item>
            <Form.Item name="job_name" label="任务名（支持 *）">
              <Input placeholder="db-*" style={{ width: 160 }} />
            </Form.Item>
          </Space>
          <Form.Item
            name="approvers"
            label="审批人"
            tooltip="填显示名（和值班表里的名字一致）。留空或填 * = 不限制"
          >
            <Select mode="tags" placeholder="输入名字后回车" tokenSeparators={[',', '，']} />
          </Form.Item>
          <Form.Item
            name="min_approvals"
            label="至少几人批"
            tooltip="0 = 沿用步骤声明（还要再和风险定档取较大值）；这里只能加严，不能放松"
            initialValue={0}
          >
            <InputNumber min={0} max={5} />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} placeholder="为什么这么分" />
          </Form.Item>
        </Form>
      </Drawer>
    </Drawer>
  );
}
