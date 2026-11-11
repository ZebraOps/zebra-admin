import { useEffect, useState } from 'react';
import { Drawer, Table, Tag, Space, Select, Button, Empty, message, Typography, Alert } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/k8s-cluster';
import type { K8sCluster, HPAItem } from '@/service/api/publish/k8s-cluster';
import { isHandledError } from '@/service/request';
import EmbeddableDrawer from './EmbeddableDrawer';

/**
 * 自动伸缩：谁被 HPA 管着、现在几个副本、指标到没到阈值。
 *
 * 排查「扩不上去」就看两列：指标（?/? 说明 metrics-server 没数据）
 * 和条件（ScalingActive/ AbleToScale 不为 True 时带原因）。
 */
export default function HpaDrawer({
  open, embedded, cluster, onClose,
}: { open: boolean; embedded?: boolean; cluster?: K8sCluster | null; onClose: () => void }) {
  const [namespace, setNamespace] = useState('');
  const [namespaces, setNamespaces] = useState<string[]>([]);
  const [rows, setRows] = useState<HPAItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = () => {
    if (!cluster?.id) return;
    setLoading(true);
    // 首屏 namespace 还没 set 时用集群默认值，避免先拉一次全量
    api.listHPAs(cluster.id, namespace || cluster.namespace || 'default')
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
    setNamespace(cluster.namespace || 'default');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, embedded, cluster?.id]);

  useEffect(() => { if (open || embedded) load(); /* eslint-disable-next-line */ }, [open, namespace]);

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
          showSearch style={{ width: 200 }} value={namespace} onChange={setNamespace}
          options={namespaces.map((n) => ({ label: n, value: n }))} placeholder="命名空间"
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
        scroll={{ x: 1000 }}
        columns={[
          { title: '名称', dataIndex: 'name', width: 220, ellipsis: true },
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
            title: '指标', dataIndex: 'metrics',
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
        ]}
        locale={{ emptyText: <Empty description="没有自动伸缩配置" /> }}
      />
    </EmbeddableDrawer>
  );
}
