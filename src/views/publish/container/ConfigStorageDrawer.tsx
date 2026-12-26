import { useEffect, useMemo, useState } from 'react';
import { Drawer, Table, Tag, Space, Select, Input, Button, Empty, message, Typography, Modal } from 'antd';
import { CommandButton } from '@/components/ui';
import { ReloadOutlined, LockOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/k8s-cluster';

// 空命名空间 = 跨命名空间列举
const NS_ALL = '__all__';
import type { K8sCluster, ConfigMapItem, SecretItem, PVCItem } from '@/service/api/publish/k8s-cluster';
import { isHandledError } from '@/service/request';
import { ConfigMapEditor, SecretEditor } from './ConfigEditors';
import useCapabilities from '@/hooks/useCapabilities';
import { usePermission } from '@/hooks/usePermission';
import EmbeddableDrawer from './EmbeddableDrawer';

type Tab = 'configmaps' | 'secrets' | 'pvcs';

const fmtBytes = (n: number) => (n >= 1024 ? `${(n / 1024).toFixed(1)} KiB` : `${n} B`);

/**
 * 配置与存储：ConfigMap / Secret / PVC
 *
 * Secret 只展示键名和值长度，**永远不取内容**——把 Secret 内容暴露在前端
 * 等于把集群凭据暴露给任何一个能开这个页面的人。
 */
export default function ConfigStorageDrawer({
  open, embedded, cluster, onClose,
}: { open: boolean; embedded?: boolean; cluster?: K8sCluster | null; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('configmaps');
  const [namespace, setNamespace] = useState<string>(NS_ALL);
  const [namespaces, setNamespaces] = useState<string[]>([]);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [configmaps, setConfigMaps] = useState<ConfigMapItem[]>([]);
  const [secrets, setSecrets] = useState<SecretItem[]>([]);
  const [pvcs, setPVCs] = useState<PVCItem[]>([]);
  const [editCm, setEditCm] = useState<ConfigMapItem | null>(null);
  const [editSec, setEditSec] = useState<SecretItem | null>(null);
  // 历史版本弹窗（k8s 没有历史，这些是平台在每次改之前拍的快照）
  const [versions, setVersions] = useState<{
    kind: 'configmap' | 'secret'; namespace: string; name: string; rows: api.ObjectVersion[];
  } | null>(null);
  const { hasComp } = usePermission();
  const caps = useCapabilities();
  const canEditCm = hasComp('infra_k8s_config_edit') && caps['configmap.update'];
  const canEditSec = hasComp('infra_k8s_config_edit') && caps['secret.update'];

  // namespace 状态要等 effect 里 set 才有值；首屏直接用它会让第一次请求落在「全部命名空间」上，
  // 列表里混进 kube-system/kube-public 的东西，看着像串了。
  const effectiveNs = namespace === NS_ALL ? '' : namespace;
  const load = (nsArg?: string) => {
    if (!cluster?.id) return;
    setLoading(true);
    const ns = nsArg || effectiveNs;
    const req =
      tab === 'configmaps'
        ? api.listConfigMaps(cluster.id, ns).then((l) => setConfigMaps(Array.isArray(l) ? l : []))
        : tab === 'secrets'
          ? api.listSecrets(cluster.id, ns).then((l) => setSecrets(Array.isArray(l) ? l : []))
          : api.listPVCs(cluster.id, ns).then((l) => setPVCs(Array.isArray(l) ? l : []));
    req
      .catch((e) => {
        if (!isHandledError(e)) message.error(e?.message || '加载失败');
        if (tab === 'configmaps') setConfigMaps([]);
        else if (tab === 'secrets') setSecrets([]);
        else setPVCs([]);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!(open || embedded) || !cluster?.id) return;
    api.listNamespaces(cluster.id)
      .then((l) => setNamespaces(Array.isArray(l) ? l : []))
      .catch(() => setNamespaces([]));
    setNamespace(NS_ALL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, embedded, cluster?.id]);

  useEffect(() => {
    if (open || embedded) load(namespace === NS_ALL ? '' : namespace);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, namespace]);

  const kw = keyword.trim().toLowerCase();
  const filteredCm = useMemo(() => configmaps.filter((x) => !kw || x.name.toLowerCase().includes(kw)), [configmaps, kw]);
  const filteredSec = useMemo(() => secrets.filter((x) => !kw || x.name.toLowerCase().includes(kw)), [secrets, kw]);
  const filteredPvc = useMemo(() => pvcs.filter((x) => !kw || x.name.toLowerCase().includes(kw)), [pvcs, kw]);

  const showConfigMap = async (row: ConfigMapItem) => {
    if (!cluster?.id) return;
    try {
      const d = await api.getConfigMap(cluster.id, row.name, row.namespace);
      Modal.info({
        title: `${d.name}（${d.namespace}）`,
        width: 720,
        content: (
          <div style={{ maxHeight: 420, overflow: 'auto' }}>
            {Object.entries(d.data || {}).map(([k, v]) => (
              <div key={k} style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--zb-text-2)' }}>{k}</div>
                <pre style={{ margin: '4px 0 0', fontSize: 12, whiteSpace: 'pre-wrap', background: 'var(--zb-surface2)', padding: 8, borderRadius: 4 }}>
                  {v}
                </pre>
              </div>
            ))}
            {(d.binary_keys || []).length > 0 && (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                二进制键：{d.binary_keys.join('、')}（不展示内容）
              </Typography.Text>
            )}
            {!Object.keys(d.data || {}).length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有数据" />}
          </div>
        ),
      });
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '读取失败');
    }
  };

  const showSecret = async (row: SecretItem) => {
    if (!cluster?.id) return;
    try {
      const d = await api.getSecret(cluster.id, row.name, row.namespace);
      Modal.info({
        title: `${d.name}（${d.namespace}）`,
        width: 640,
        content: (
          <div>
            <Space size={8} style={{ marginBottom: 12 }}>
              <Tag>{d.type}</Tag>
              <Tag icon={<LockOutlined />} color="orange">只展示键名</Tag>
            </Space>
            <Table
              rowKey="key"
              size="small"
              pagination={false}
              dataSource={d.keys.map((k) => ({ key: k, bytes: d.key_bytes?.[k] ?? 0 }))}
              columns={[
                { title: '键', dataIndex: 'key' },
                { title: '值长度', dataIndex: 'bytes', width: 120, render: (v: number) => `${v} 字节` },
                { title: '值', width: 120, render: () => <Typography.Text type="secondary">不展示</Typography.Text> },
              ]}
            
              scroll={{ x: 'max-content' }}/>
            <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 8 }}>
              Secret 内容不经过前端。需要取值请在容器内读取，或用 kubectl 在授权环境查看。
            </Typography.Text>
          </div>
        ),
      });
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '读取失败');
    }
  };

  const columns = {
    configmaps: [
      {
        title: '名称', dataIndex: 'name', width: 320,
        render: (v: string, r: ConfigMapItem) => <Button type="link" size="small" style={{ padding: 0 }} onClick={() => showConfigMap(r)}>{v}</Button>,
      },
      { title: '命名空间', dataIndex: 'namespace', width: 140 },
      { title: '键', dataIndex: 'keys', render: (v: string[]) => <Space size={4} wrap>{v.map((k) => <Tag key={k}>{k}</Tag>)}</Space> },
      { title: '大小', dataIndex: 'data_bytes', width: 100, render: (v: number) => fmtBytes(v) },
      { title: '已存在', dataIndex: 'age', width: 100 },
      canEditCm && {
        title: '操作', width: 140,
        render: (_: unknown, r: ConfigMapItem) => (
          <Space size={8}>
            <Button type="link" size="small" style={{ padding: 0 }} onClick={() => setEditCm(r)}>编辑</Button>
            <Button type="link" size="small" style={{ padding: 0 }}
              onClick={async () => {
                const rows = await api.listObjectVersions(cluster!.id, 'configmap', r.namespace, r.name);
                setVersions({ kind: 'configmap', namespace: r.namespace, name: r.name, rows: Array.isArray(rows) ? rows : [] });
              }}>历史</Button>
          </Space>
        ),
      },
    ].filter(Boolean),
    secrets: [
      {
        title: '名称', dataIndex: 'name', width: 320,
        render: (v: string, r: SecretItem) => <Button type="link" size="small" style={{ padding: 0 }} onClick={() => showSecret(r)}>{v}</Button>,
      },
      { title: '命名空间', dataIndex: 'namespace', width: 140 },
      { title: '类型', dataIndex: 'type', width: 200, render: (v: string) => <Tag>{v}</Tag> },
      { title: '键', dataIndex: 'keys', render: (v: string[]) => <Space size={4} wrap>{v.map((k) => <Tag key={k}>{k}</Tag>)}</Space> },
      { title: '已存在', dataIndex: 'age', width: 100 },
      canEditSec && {
        title: '操作', width: 140,
        render: (_: unknown, r: SecretItem) => (
          <Space size={8}>
            <Button type="link" size="small" style={{ padding: 0 }} onClick={() => setEditSec(r)}>编辑</Button>
            <Button type="link" size="small" style={{ padding: 0 }}
              onClick={async () => {
                const rows = await api.listObjectVersions(cluster!.id, 'secret', r.namespace, r.name);
                setVersions({ kind: 'secret', namespace: r.namespace, name: r.name, rows: Array.isArray(rows) ? rows : [] });
              }}>历史</Button>
          </Space>
        ),
      },
    ].filter(Boolean),
    pvcs: [
      { title: '名称', dataIndex: 'name', width: 300 },
      { title: '命名空间', dataIndex: 'namespace', width: 140 },
      {
        title: '状态', dataIndex: 'status', width: 110,
        render: (v: string) => <Tag color={v === 'Bound' ? 'green' : v === 'Pending' ? 'orange' : 'red'}>{v}</Tag>,
      },
      { title: '容量', dataIndex: 'capacity', width: 100, render: (v: string) => v || '-' },
      { title: 'StorageClass', dataIndex: 'storage_class', width: 160, render: (v: string) => v || '-' },
      { title: '访问模式', dataIndex: 'access_modes', width: 180, render: (v: string[]) => (v?.length ? v.join(', ') : '-') },
      { title: '绑定卷', dataIndex: 'volume_name', ellipsis: true, render: (v: string) => v || '-' },
      { title: '已存在', dataIndex: 'age', width: 100 },
    ],
  } as const;

  const data = tab === 'configmaps' ? filteredCm : tab === 'secrets' ? filteredSec : filteredPvc;

  return (
    <EmbeddableDrawer
      embedded={embedded}
      open={open}
      onClose={onClose}
      width={1180}
      title={`配置与存储 · ${cluster?.name || ''}`}
      extra={<Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={() => load()}>刷新</Button>}
    >
      <Space wrap style={{ marginBottom: 12 }}>
        <Select
          value={tab}
          style={{ width: 160 }}
          onChange={(v) => { setTab(v as Tab); setKeyword(''); }}
          options={[
            { label: `配置字典${configmaps.length ? ` (${configmaps.length})` : ''}`, value: 'configmaps' },
            { label: `密钥${secrets.length ? ` (${secrets.length})` : ''}`, value: 'secrets' },
            { label: `存储卷${pvcs.length ? ` (${pvcs.length})` : ''}`, value: 'pvcs' },
          ]}
        />
        <Select
          showSearch
          style={{ width: 200 }}
          value={namespace}
          onChange={setNamespace}
          options={[{ label: '全部命名空间', value: NS_ALL },
            ...namespaces.map((n) => ({ label: n, value: n }))]}
          placeholder="命名空间"
        />
        <CommandButton defaultOpen shortcut={null} width={240} placeholder="按名称过滤" value={keyword} onChange={setKeyword} />
      </Space>

      <Table
        rowKey={(r: any) => `${r.namespace}/${r.name}`}
        size="small"
        loading={loading}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        dataSource={data as any}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        columns={columns[tab] as any}
        pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (t) => `共 ${t} 条` }}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={tab === 'pvcs' ? '没有存储卷' : '没有数据'} /> }}
      />
      <ConfigMapEditor
        open={!!editCm}
        clusterId={cluster?.id}
        namespace={editCm?.namespace || ''}
        name={editCm?.name || ''}
        onClose={() => setEditCm(null)}
        onSaved={load}
      />
      <SecretEditor
        open={!!editSec}
        clusterId={cluster?.id}
        namespace={editSec?.namespace || ''}
        name={editSec?.name || ''}
        onClose={() => setEditSec(null)}
        onSaved={load}
      />

      {tab === 'secrets' && (
        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--zb-text-3)' }}>
          只展示键名与长度；Secret 内容不经过前端（避免任何能打开本页的人都拿到集群凭据）。
        </div>
      )}
      <Modal
        open={Boolean(versions)}
        title={versions ? `${versions.kind === 'configmap' ? 'ConfigMap' : 'Secret'} 历史版本 · ${versions.name}` : ''}
        width={820}
        footer={<Button onClick={() => setVersions(null)}>关闭</Button>}
        onCancel={() => setVersions(null)}
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          每次在平台里修改前都会自动存一份快照（k8s 本身没有历史版本）。
          回滚会先把「当前内容」也存一份，滚错了还能再滚回来。
        </Typography.Paragraph>
        <Table
          rowKey="id"
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 10 }}
          dataSource={versions?.rows ?? []}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有历史版本（改动过一次之后才会有）" /> }}
          columns={[
            { title: '#', dataIndex: 'id', width: 70 },
            {
              title: '时间', dataIndex: 'created_at', width: 170,
              render: (v: string) => (v ? new Date(v).toLocaleString('zh-CN', { hour12: false }) : '-'),
            },
            { title: '操作人', dataIndex: 'operator', width: 110, render: (v: string) => v || '-' },
            {
              title: '类型', dataIndex: 'action', width: 110,
              render: (v: string) => (v === 'restore-point'
                ? <Tag color="orange">回滚前保存</Tag>
                : v === 'rollback' ? <Tag color="blue">回滚后</Tag> : <Tag>修改前</Tag>),
            },
            { title: '键', dataIndex: 'keys', ellipsis: true },
            {
              title: '操作', width: 100,
              render: (_: unknown, r: api.ObjectVersion) => (
                <Button type="link" size="small" danger onClick={() => {
                  Modal.confirm({
                    title: `回滚到版本 #${r.id}？`,
                    content: '会用这份快照覆盖当前内容。当前内容会先被存成一份新快照。',
                    okText: '回滚',
                    okButtonProps: { danger: true },
                    onOk: async () => {
                      try {
                        const res = await api.restoreObjectVersion(cluster!.id, versions!.kind, r.id);
                        message.success(res?.message || '已回滚');
                        setVersions(null);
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
    </EmbeddableDrawer>
  );
}
