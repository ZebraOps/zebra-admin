import { useEffect, useState } from 'react';
import { Drawer, Table, Tag, Space, Select, Button, Empty, message, Typography, Alert, Modal, InputNumber, Form, Descriptions, Row, Col } from 'antd';
import { ReloadOutlined, SlidersOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/k8s-cluster';
import type { K8sCluster, HPAItem } from '@/service/api/publish/k8s-cluster';
import { isHandledError } from '@/service/request';
import EmbeddableDrawer from './EmbeddableDrawer';

// 空命名空间在 K8s 客户端里就是「跨命名空间列举」
const NS_ALL = '__all__';

/**
 * 自动伸缩：谁被 HPA 管着、现在几个副本、指标到没到阈值。
 *
 * 排查「扩不上去」就看两列：指标（?/? 说明 metrics-server 没数据）
 * 和条件（ScalingActive/ AbleToScale 不为 True 时带原因）。
 */
export default function HpaDrawer({
  open, embedded, cluster, onClose,
}: { open: boolean; embedded?: boolean; cluster?: K8sCluster | null; onClose: () => void }) {
  const [namespace, setNamespace] = useState(NS_ALL);
  const [namespaces, setNamespaces] = useState<string[]>([]);
  const [rows, setRows] = useState<HPAItem[]>([]);
  const [loading, setLoading] = useState(false);

  // 调整弹窗：min/max + CPU 阈值。只改这三个值，不换指标类型。
  const [editRow, setEditRow] = useState<HPAItem | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [dryResult, setDryResult] = useState<api.HPAUpdateResult | null>(null);
  const [form] = Form.useForm<{ min: number; max: number; cpu: number; memory?: number; scaleDown?: number }>();

  const load = () => {
    if (!cluster?.id) return;
    setLoading(true);
    // 首屏 namespace 还没 set 时用集群默认值，避免先拉一次全量
    api.listHPAs(cluster.id, namespace === NS_ALL ? undefined : namespace)
      .then((l) => setRows(Array.isArray(l) ? l : []))
      .catch((e) => {
        if (!isHandledError(e)) message.error(e?.message || '加载失败');
        setRows([]);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!(open || embedded) || !cluster?.id) return;
    api.listNamespaces(cluster.id).then((l) => setNamespaces(Array.isArray(l) ? l : [])).catch(() => setNamespaces([]));
    setNamespace(NS_ALL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, embedded, cluster?.id]);

  useEffect(() => { if (open || embedded) load(); /* eslint-disable-next-line */ }, [open, namespace]);

  const openEdit = (row: HPAItem) => {
    setEditRow(row);
    setDryResult(null);
    // 优先用现有 CPU 阈值；非 CPU 指标（返回 0）时给 70，保存时才真正写进去
    form.setFieldsValue({
      min: row.min_replicas, max: row.max_replicas, cpu: row.cpu_target || 70,
      // 内存阈值：只有本来配了才带出来（0 = 未配置），避免「保存一下就凭空多了一条内存指标」
      memory: (row as unknown as { memory_target?: number }).memory_target || undefined,
      scaleDown: (row as unknown as { scale_down_window?: number }).scale_down_window || undefined,
    });
  };

  const submitEdit = async (dryRun: boolean) => {
    if (!editRow || !cluster?.id) return;
    const v = await form.validateFields();
    setEditBusy(true);
    try {
      const r = await api.updateHPA(cluster.id, editRow.name, {
        namespace: editRow.namespace,
        min_replicas: v.min,
        max_replicas: v.max,
        cpu_target: v.cpu,
        memory_target: v.memory,
        scale_down_stabilization_seconds: v.scaleDown,
        dry_run: dryRun,
      });
      if (dryRun) {
        setDryResult(r);
        message.info(r.message);
      } else {
        message.success(r.message);
        setEditRow(null);
        load();
      }
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '调整 HPA 失败');
    } finally {
      setEditBusy(false);
    }
  };

  return (
    <EmbeddableDrawer
      embedded={embedded}
      open={open}
      onClose={onClose}
      width={1120}
      title={`自动伸缩 · ${cluster?.name || ''}`}
      extra={<Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={load}>刷新</Button>}
    >
      <Space wrap style={{ marginBottom: 12 }}>
        <Select
          showSearch style={{ width: 220 }} value={namespace} onChange={setNamespace}
          options={[{ label: '全部命名空间', value: NS_ALL },
            ...namespaces.map((n) => ({ label: n, value: n }))]} placeholder="命名空间"
        />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          被 HPA 管理的工作负载，手动改副本数会被它覆盖回去
        </Typography.Text>
      </Space>

      {!loading && !rows.length && (
        <Alert
          type="info" showIcon style={{ marginBottom: 12 }}
          message="这个命名空间没有自动伸缩配置"
          description="需要按 CPU/内存自动扩缩的话，先给工作负载建一个 HPA。手动扩容可以直接在工作负载列表里点「调整副本数」。"
        />
      )}

      <Table
        rowKey={(r) => `${r.namespace}/${r.name}`}
        size="small"
        loading={loading}
        dataSource={rows}
        pagination={{ pageSize: 20, showTotal: (t) => `共 ${t} 条` }}
        // 列宽合计已经超过容器：用 max-content 让表格撑开并横向滚动，
        // 写死 1000 会把没写宽的「指标」列压到很窄，标签换行成一坨
        scroll={{ x: 'max-content' }}
        columns={[
          { title: '名称', dataIndex: 'name', width: 200, ellipsis: true },
          { title: '命名空间', dataIndex: 'namespace', width: 130 },
          {
            title: '目标', key: 'target', width: 240,
            render: (_: unknown, r: HPAItem) => <Space size={6}><Tag>{r.target_kind}</Tag>{r.target_name}</Space>,
          },
          {
            title: '副本', key: 'replicas', width: 170,
            render: (_: unknown, r: HPAItem) => (
              <span>
                {r.current_replicas} <Typography.Text type="secondary">/ 期望 {r.desired_replicas}</Typography.Text>
                <Typography.Text type="secondary">（{r.min_replicas}–{r.max_replicas}）</Typography.Text>
              </span>
            ),
          },
          {
            title: '指标', dataIndex: 'metrics', width: 260,
            render: (v: string[]) =>
              v?.length ? (
                <Space size={4} wrap>
                  {v.map((m) => (
                    <Tag key={m} color={m.includes('?/') ? 'orange' : undefined}>{m}</Tag>
                  ))}
                </Space>
              ) : (
                <Typography.Text type="secondary">未配置</Typography.Text>
              ),
          },
          {
            title: '异常条件', dataIndex: 'conditions', width: 260,
            render: (v: string[]) =>
              v?.length ? (
                <Typography.Text type="warning" style={{ fontSize: 12 }} ellipsis={{ tooltip: v.join('；') }}>
                  {v[0]}
                </Typography.Text>
              ) : (
                <Tag color="green">正常</Tag>
              ),
          },
          { title: '已存在', dataIndex: 'age', width: 90 },
          {
            title: '操作', key: 'actions', width: 110, fixed: 'right',
            render: (_: unknown, r: HPAItem) => (
              <Button type="link" size="small" icon={<SlidersOutlined />} onClick={() => openEdit(r)}>调整</Button>
            ),
          },
        ]}
        locale={{ emptyText: <Empty description="没有自动伸缩配置" /> }}
      />

      <Modal
        open={Boolean(editRow)}
        title={editRow ? `调整自动伸缩 · ${editRow.namespace}/${editRow.name}` : ''}
        onCancel={() => setEditRow(null)}
        width={720}
        destroyOnClose
        footer={[
          <Button key="cancel" onClick={() => setEditRow(null)}>取消</Button>,
          <Button key="dry" onClick={() => void submitEdit(true)} loading={editBusy}>校验</Button>,
          <Button key="ok" type="primary" onClick={() => void submitEdit(false)} loading={editBusy}>保存</Button>,
        ]}
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="只改副本区间、阈值与伸缩窗口"
          description="指标类型（CPU → 自定义指标）不在这里换；改完 HPA 立即生效，正在跑的副本不会被重启。"
        />
        {editRow && (
          <Descriptions size="small" column={3} style={{ marginBottom: 12 }}
            items={[
              { key: 'target', label: '目标', children: `${editRow.target_kind} ${editRow.target_name}` },
              { key: 'cur', label: '当前副本', children: `${editRow.current_replicas} / 期望 ${editRow.desired_replicas}` },
              { key: 'range', label: '现有区间', children: `${editRow.min_replicas}–${editRow.max_replicas}` },
            ]}
          />
        )}
        <Form form={form} layout="vertical">
          {/* 用 Row/Col 而不是 Space：5 个字段横排会超出弹窗宽度，
              被裁掉的是最右边那个输入框（内存阈值）的右半边，看起来像控件坏了。
              三列网格在任意弹窗宽度下都不会溢出。 */}
          <Row gutter={[16, 0]}>
            <Col span={8}>
            <Form.Item name="min" label="最小副本" rules={[{ required: true, message: '填最小副本' }]}>
              <InputNumber min={0} max={500} precision={0} style={{ width: '100%' }} />
            </Form.Item>
            </Col>
            <Col span={8}>
            <Form.Item
              name="max"
              label="最大副本"
              dependencies={['min']}
              rules={[
                { required: true, message: '填最大副本' },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    const min = getFieldValue('min');
                    if (value === undefined || min === undefined || value >= min) return Promise.resolve();
                    return Promise.reject(new Error('最大副本不能小于最小副本'));
                  },
                }),
              ]}
            >
              <InputNumber min={1} max={500} precision={0} style={{ width: '100%' }} />
            </Form.Item>
            </Col>
            <Col span={8}>
            <Form.Item name="cpu" label="CPU 阈值(%)" rules={[{ required: true, message: '填 CPU 阈值' }]}>
              <InputNumber min={1} max={100} precision={0} style={{ width: '100%' }} />
            </Form.Item>
            </Col>
            <Col span={8}>
            <Form.Item name="memory" label="内存阈值(%)"
              tooltip="留空 = 不改；填 0 = 删除内存指标。同时配 CPU 与内存时，k8s 取两者中更激进的那个。">
              <InputNumber min={0} max={100} precision={0} style={{ width: '100%' }} placeholder="不改" />
            </Form.Item>
            </Col>
            <Col span={8}>
            <Form.Item name="scaleDown" label="缩容稳定窗口(秒)"
              tooltip="流量下来后等多久才缩容。默认 300 秒；抖动大的服务调大能避免反复伸缩。">
              <InputNumber min={0} max={3600} precision={0} style={{ width: '100%' }} placeholder="不改" />
            </Form.Item>
            </Col>
          </Row>
        </Form>
        {dryResult && (
          <Alert
            type="success"
            showIcon
            message={dryResult.message}
            description={`当前区间 ${dryResult.prev_min}–${dryResult.prev_max}、CPU ${dryResult.prev_cpu || '未配置'}% → 提交后 ${dryResult.min_replicas}–${dryResult.max_replicas}、CPU ${dryResult.cpu_target}%`}
          />
        )}
      </Modal>
    </EmbeddableDrawer>
  );
}
