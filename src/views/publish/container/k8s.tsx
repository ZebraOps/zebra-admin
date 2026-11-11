import { useRef, useState } from 'react';
import {
  ProTable, ModalForm, ProFormText, ProFormTextArea, ProFormSwitch, ProFormDependency, ProForm,
  type ActionType, type ProColumns
} from '@ant-design/pro-components';
import { Button, Tag, message, Drawer, Input, Space, Tooltip, Popconfirm } from 'antd';
import CountdownButton from '@/components/CountdownButton';
import PreflightCard from '@/components/PreflightCard';
import { isHandledError } from '@/service/request';
import { usePermission } from '@/hooks/usePermission';
import {
  PlusOutlined, EditOutlined, DeleteOutlined, ContainerOutlined,
  ApiOutlined, ReloadOutlined, ClusterOutlined, WarningOutlined, SettingOutlined, ScheduleOutlined, RiseOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import * as api from '@/service/api/publish/k8s-cluster';
import type { K8sCluster, PodInfo } from '@/service/api/publish/k8s-cluster';
import usePageSize, { antdPagination } from '../../../hooks/usePageSize';
import ProTableTitle from '../../../components/ProTableTitle';
import WorkloadDrawer from './WorkloadDrawer';
import { ClusterNodesDrawer, ClusterEventsDrawer } from './ClusterInfraDrawers';
import ConfigStorageDrawer from './ConfigStorageDrawer';
import CronJobDrawer from './CronJobDrawer';
import HpaDrawer from './HpaDrawer';

export default function PublishContainerK8s() {
  const { hasComp } = usePermission();
  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  const actionRef = useRef<ActionType>(null);
  const [editRecord, setEditRecord] = useState<K8sCluster | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  // Pod 抽屉状态
  const [podDrawerOpen, setPodDrawerOpen] = useState(false);
  // 工作负载工作台（P0）：第一屏看「服务」而不是 Pod
  const [workloadOpen, setWorkloadOpen] = useState(false);
  const [nodesOpen, setNodesOpen] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [cronOpen, setCronOpen] = useState(false);
  const [hpaOpen, setHpaOpen] = useState(false);
  const [workloadCluster, setWorkloadCluster] = useState<K8sCluster | null>(null);
  const [podCluster, setPodCluster] = useState<K8sCluster | null>(null);
  const [pods, setPods] = useState<PodInfo[]>([]);
  const [podsLoading, setPodsLoading] = useState(false);
  const [namespace, setNamespace] = useState<string>('default');

  const loadPods = async (cluster: K8sCluster, ns?: string) => {
    setPodsLoading(true);
    try {
      const list = await api.listK8sPods(cluster.id, ns ?? namespace);
      setPods(Array.isArray(list) ? list : []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '获取 Pod 列表失败');
      setPods([]);
    } finally {
      setPodsLoading(false);
    }
  };

  const handleViewPods = async (row: K8sCluster) => {
    setPodCluster(row);
    setNamespace(row.namespace || 'default');
    setPodDrawerOpen(true);
    await loadPods(row, row.namespace || 'default');
  };

  const handleTestConnection = async (row: K8sCluster) => {
    setTestingId(row.id);
    try {
      const res = await api.testK8sConnection(row.id);
      message.success((res as any)?.message || '连接成功');
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '连接失败');
    } finally {
      setTestingId(null);
    }
  };

  const columns: ProColumns<K8sCluster>[] = [
    { title: '名称', dataIndex: 'name' },
    { title: 'API Server', dataIndex: 'api_server', ellipsis: true, search: false },
    {
      title: '凭据', dataIndex: 'has_credential', width: 90, search: false,
      render: (_: unknown, row: any) => (row?.has_credential
        ? <span style={{ color: 'var(--zb-accent)' }}>已配置</span>
        : <span style={{ color: 'var(--zb-text-3)' }}>未配置</span>),
    },
    { title: '命名空间', dataIndex: 'namespace', width: 100, search: false },
    { title: '云厂商', dataIndex: 'vendor', width: 100 },
    { title: '所属环境', dataIndex: 'environment', width: 100 },
    {
      title: '状态', dataIndex: 'enabled', width: 90,
      valueType: 'select',
      valueEnum: { 'true': { text: '启用' }, 'false': { text: '停用' } },
      render: (_, row) => <Tag color={row.enabled ? 'success' : 'default'}>{row.enabled ? '启用' : '停用'}</Tag>
    },
    { title: '描述', dataIndex: 'description', ellipsis: true, search: false },
    {
      title: t('common.actions', { defaultValue: '操作' }),
      key: 'actions', valueType: 'option', fixed: 'right', width: 260,
      render: (_, row) => [
        hasComp('infra_k8s_test') && <Tooltip key="test" title="测试连接">
          <Button
            type="link" size="small" icon={<ApiOutlined />}
            loading={testingId === row.id}
            onClick={() => handleTestConnection(row)}
          >测试</Button>
        </Tooltip>,
        hasComp('infra_k8s_workload_view') && <Button
          key="workloads" type="link" size="small" icon={<ContainerOutlined />}
          onClick={() => { setWorkloadCluster(row); setWorkloadOpen(true); }}
        >工作负载</Button>,
        hasComp('infra_k8s_node_view') && <Button
          key="nodes" type="link" size="small" icon={<ClusterOutlined />}
          onClick={() => { setWorkloadCluster(row); setNodesOpen(true); }}
        >节点</Button>,
        hasComp('infra_k8s_hpa_view') && <Button
          key="hpa" type="link" size="small" icon={<RiseOutlined />}
          onClick={() => { setWorkloadCluster(row); setHpaOpen(true); }}
        >伸缩</Button>,
        hasComp('infra_k8s_cronjob_view') && <Button
          key="cron" type="link" size="small" icon={<ScheduleOutlined />}
          onClick={() => { setWorkloadCluster(row); setCronOpen(true); }}
        >任务</Button>,
        hasComp('infra_k8s_config_view') && <Button
          key="config" type="link" size="small" icon={<SettingOutlined />}
          onClick={() => { setWorkloadCluster(row); setConfigOpen(true); }}
        >配置</Button>,
        hasComp('infra_k8s_event_view') && <Button
          key="events" type="link" size="small" icon={<WarningOutlined />}
          onClick={() => { setWorkloadCluster(row); setEventsOpen(true); }}
        >事件</Button>,
        hasComp('infra_k8s_edit') && <Button
          key="edit" type="link" size="small" icon={<EditOutlined />}
          onClick={() => { setEditRecord(row); setModalOpen(true); }}
        >{t('common.edit', { defaultValue: '编辑' })}</Button>,
        hasComp('infra_k8s_delete') && <CountdownButton
          key="del" icon={<DeleteOutlined />}
          text={t('common.delete', { defaultValue: '删除' })}
          onConfirm={async () => {
            await api.deleteK8sCluster(row.id);
            message.success('删除成功');
            actionRef.current?.reload();
          }}
        />
      ]
    }
  ];

  const podColumns: ProColumns<PodInfo>[] = [
    { title: 'Pod 名称', dataIndex: 'name', ellipsis: true },
    {
      title: '状态', dataIndex: 'status', width: 110,
      render: (val) => {
        const s = String(val ?? '');
        const color = s === 'Running' ? 'success' : s === 'Pending' ? 'warning' : s === 'Failed' ? 'error' : 'default';
        return <Tag color={color}>{s || '-'}</Tag>;
      }
    },
    { title: '命名空间', dataIndex: 'namespace', width: 120 },
    { title: '节点', dataIndex: 'node_name', width: 160, ellipsis: true },
    { title: '启动时间', dataIndex: 'start_time', valueType: 'dateTime', width: 170 },
  ];

  return (
    <>
      <ProTable<K8sCluster>
        rowKey="id" actionRef={actionRef} columns={columns}
        rowSelection={{ selectedRowKeys, onChange: keys => setSelectedRowKeys(keys) }}
        tableAlertOptionRender={() => (
          <Popconfirm
            title={`确认删除选中的 ${selectedRowKeys.length} 条记录？`}
            onConfirm={async () => {
              try {
                await Promise.all(selectedRowKeys.map(id => api.deleteK8sCluster(id as number)));
                message.success(`已删除 ${selectedRowKeys.length} 条`);
                setSelectedRowKeys([]);
                actionRef.current?.reload();
              } catch (e: any) { if (!isHandledError(e)) message.error('批量删除失败'); }
            }}
          >
            <Button danger size="small" icon={<DeleteOutlined />}>批量删除 ({selectedRowKeys.length})</Button>
          </Popconfirm>
        )}
        request={async (params) => {
          try {
            const query: Record<string, unknown> = {
              page: params.current ?? 1,
              current: params.current ?? 1,
              size: params.pageSize ?? 20,
            };
            if (params.name) query.name = params.name;
            if (params.vendor) query.vendor = params.vendor;
            if (params.environment) query.environment = params.environment;
            if (params.enabled !== undefined && params.enabled !== '') query.enabled = params.enabled;
            const res = await api.fetchK8sClusters(query);
            return { data: (res as any)?.records ?? [], success: true, total: (res as any)?.total ?? 0 };
          } catch { return { data: [], success: false, total: 0 }; }
        }}
        headerTitle={<ProTableTitle en="Kubernetes">{t('route.publish_container_k8s', { defaultValue: '集群管理' })}</ProTableTitle>}
        toolBarRender={() => [
          hasComp('infra_k8s_add') && <Button key="add" type="primary" icon={<PlusOutlined />} onClick={() => { setEditRecord(null); setModalOpen(true); }}>
            {t('common.add', { defaultValue: '新增' })}
          </Button>
        ]}
        search={{ labelWidth: 80 }} scroll={{ x: 'max-content' }} pagination={antdPagination(pageSize)}
      />

      <ModalForm<Partial<K8sCluster>>
        key={editRecord?.id ?? 'new'}
        title={editRecord ? '编辑 K8s 集群' : '新增 K8s 集群'}
        open={modalOpen} onOpenChange={setModalOpen}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '' }}
        initialValues={{ enabled: true, namespace: 'default', skip_verify: false, ...editRecord }}
        onFinish={async (values) => {
          try {
            if (editRecord?.id) await api.updateK8sCluster(editRecord.id, values as any);
            else await api.createK8sCluster(values as any);
            message.success('保存成功');
            actionRef.current?.reload();
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error('保存失败');
            return false;
          }
        }}
      >
        <ProForm.Group>
          <ProFormText name="name" label="集群名称" rules={[{ required: true }]} placeholder="请输入集群名称" width="md" />
          <ProFormText name="api_server" label="API Server 地址" rules={[{ required: true }]} width="md"
            placeholder="https://k8s-api:6443"
            tooltip="必须能从平台所在网络访问；内网地址要先打通网络" />
        </ProForm.Group>
        <ProForm.Group>
          <ProFormText name="namespace" label="默认命名空间" placeholder="default" width="md"
            tooltip="部署任务留空时用这个命名空间" />
          <ProFormText.Password name="token" label="认证 Token" width="md" tooltip="不与证书同时填；接口不回显已保存的 Token，留空表示不修改" placeholder="留空表示不修改"
            />
        </ProForm.Group>
        <ProFormTextArea name="ca_cert" label="CA 证书" fieldProps={{ rows: 4, placeholder: '-----BEGIN CERTIFICATE-----\n...' }} />
        <ProFormTextArea name="client_cert" label="客户端证书" fieldProps={{ rows: 4, placeholder: '-----BEGIN CERTIFICATE-----\n...' }} />
        <ProFormTextArea name="client_key" label="客户端私钥" fieldProps={{ rows: 4, placeholder: '-----BEGIN RSA PRIVATE KEY-----\n...' }} />
        <ProFormSwitch name="skip_verify" label="跳过证书验证"
          tooltip="开启后不校验证书链，存在中间人风险；仅本地或自签环境使用" />
        <ProForm.Group>
          <ProFormText name="vendor" label="云厂商" placeholder="aliyun / aws / azure / gcp" width="md" />
          <ProFormText name="environment" label="所属环境" placeholder="dev / test / prod" width="md" />
        </ProForm.Group>
        <ProFormSwitch name="enabled" label="启用" tooltip="停用后该集群不再出现在部署任务的可选列表里" />
        <ProFormText name="description" label="描述" placeholder="请输入描述" />
        <ProFormDependency name={['name', 'api_server', 'namespace', 'token', 'ca_cert', 'skip_verify', 'environment', 'enabled']}>
          {(v) => (
            <PreflightCard
              rows={[
                { label: '集群名称', ok: Boolean(v.name), value: v.name },
                { label: 'API Server', ok: Boolean(v.api_server), value: v.api_server },
                { label: '认证方式', ok: Boolean(v.token || v.ca_cert),
                  value: v.token ? 'Bearer Token' : v.ca_cert ? 'CA 证书' : undefined },
                { label: '命名空间', ok: true, blocking: false, value: v.namespace || 'default' },
                { label: '证书校验', ok: true, blocking: false,
                  value: v.skip_verify ? '已跳过校验，存在中间人风险' : '正常校验证书' },
                { label: '环境 / 启用', ok: true, blocking: false,
                  value: `${v.environment || '未标注环境'}${v.enabled === false ? ' · 已停用' : ''}` },
              ]}
            />
          )}
        </ProFormDependency>
      </ModalForm>

      {/* Pod 列表抽屉 */}
      <Drawer
        title={`Pod 列表 — ${podCluster?.name ?? ''}`}
        placement="right" width={900}
        open={podDrawerOpen}
        onClose={() => setPodDrawerOpen(false)}
        destroyOnClose
      >
        <Space style={{ marginBottom: 16 }}>
          <Input
            value={namespace}
            onChange={(e) => setNamespace(e.target.value)}
            placeholder="命名空间"
            style={{ width: 220 }}
            allowClear
          />
          <Button
            type="primary" icon={<ReloadOutlined />}
            loading={podsLoading}
            onClick={() => podCluster && loadPods(podCluster, namespace)}
          >查询</Button>
        </Space>
        <ProTable<PodInfo>
          rowKey="name" search={false} columns={podColumns}
          dataSource={pods} loading={podsLoading}
          pagination={antdPagination(pageSize)}
          options={false} scroll={{ x: 'max-content' }}
        />
      </Drawer>

      <WorkloadDrawer
        open={workloadOpen}
        cluster={workloadCluster}
        onClose={() => setWorkloadOpen(false)}
      />

      <ClusterNodesDrawer
        open={nodesOpen}
        cluster={workloadCluster}
        onClose={() => setNodesOpen(false)}
      />

      <ClusterEventsDrawer
        open={eventsOpen}
        cluster={workloadCluster}
        onClose={() => setEventsOpen(false)}
      />

      <ConfigStorageDrawer
        open={configOpen}
        cluster={workloadCluster}
        onClose={() => setConfigOpen(false)}
      />

      <CronJobDrawer
        open={cronOpen}
        cluster={workloadCluster}
        onClose={() => setCronOpen(false)}
      />

      <HpaDrawer
        open={hpaOpen}
        cluster={workloadCluster}
        onClose={() => setHpaOpen(false)}
      />
    </>
  );
}
