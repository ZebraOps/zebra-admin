import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ProTable, ModalForm, ProFormText, ProFormSelect, ProFormDependency, ProForm,
  type ActionType, type ProColumns
} from '@ant-design/pro-components';
import {
  Button, Tag, message, Space, Alert, Tooltip, Drawer, Timeline, Descriptions,
  Select, Empty, Spin, Typography,
} from 'antd';
import { isHandledError } from '@/service/request';
import {
  PlusOutlined, ReloadOutlined, InfoCircleOutlined, ProfileOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import PreflightCard from '@/components/PreflightCard';
import * as api from '@/service/api/publish/deploy-task';
import type { DeployTask, DeployTaskEvent, CreateDeployTaskRequest } from '@/service/api/publish/deploy-task';
import { fetchK8sClusters } from '@/service/api/publish/k8s-cluster';
import { fetchEnvironments } from '@/service/api/publish/environment';
import { fetchApplications } from '@/service/api/publish/applications';
import usePageSize, { antdPagination } from '../../hooks/usePageSize';
import ProTableTitle from '../../components/ProTableTitle';

const STATUS_CONFIG: Record<string, { color: string; label: string }> = {
  PENDING:   { color: 'default',    label: '等待中' },
  BUILDING:  { color: 'processing', label: '构建中' },
  PUSHING:   { color: 'processing', label: '推送中' },
  DEPLOYING: { color: 'warning',    label: '部署中' },
  SUCCESS:   { color: 'success',    label: '成功'   },
  FAILED:    { color: 'error',      label: '失败'   },
};

const STATUS_OPTIONS = Object.entries(STATUS_CONFIG).map(([value, cfg]) => ({ value, label: cfg.label }));

const TERMINAL_STATUSES = new Set(['SUCCESS', 'FAILED']);
const POLL_INTERVAL = 5000;

function StatusTag({ status }: { status?: string }) {
  const key = String(status ?? 'PENDING').toUpperCase();
  const cfg = STATUS_CONFIG[key] ?? { color: 'default', label: String(status ?? '-') };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
}

export default function PublishTasks() {
  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  const actionRef = useRef<ActionType>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [tasks, setTasks] = useState<DeployTask[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);

  // 筛选条件：状态 / 应用 / 环境
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [appFilter, setAppFilter] = useState<number | undefined>();
  const [envFilter, setEnvFilter] = useState<number | undefined>();

  // 详情抽屉
  const [detail, setDetail] = useState<DeployTask | null>(null);
  const [events, setEvents] = useState<DeployTaskEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  // 下拉选项
  const [appOptions, setAppOptions] = useState<{ label: string; value: number }[]>([]);
  const [envOptions, setEnvOptions] = useState<{ label: string; value: number }[]>([]);
  const [clusterOptions, setClusterOptions] = useState<{ label: string; value: number }[]>([]);

  // 加载下拉数据
  useEffect(() => {
    Promise.all([
      fetchApplications({ size: 200 }).catch(() => null),
      fetchEnvironments({ size: 200 }).catch(() => null),
      fetchK8sClusters({ size: 200 }).catch(() => null),
    ]).then(([apps, envs, clusters]) => {
      setAppOptions((((apps as any)?.records) ?? []).map((e: any) => ({ label: `${e.c_name} (${e.e_name})`, value: e.id })));
      setEnvOptions((((envs as any)?.records) ?? []).map((e: any) => ({ label: `${e.name}${e.type ? ` (${e.type})` : ''}`, value: e.id })));
      setClusterOptions((((clusters as any)?.records) ?? []).map((e: any) => ({ label: `${e.name}${e.environment ? ` [${e.environment}]` : ''}`, value: e.id })));
    });
  }, []);

  // 服务端列表：刷新页面、换台机器、其他同事都能看到同一条历史
  const reloadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.fetchDeployTasks({
        status: statusFilter,
        project_id: appFilter,
        env_id: envFilter,
        page,
        size: pageSize,
      });
      setTasks(res?.records ?? []);
      setTotal(Number(res?.total ?? 0));
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '加载发布任务失败');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, appFilter, envFilter, page, pageSize]);

  useEffect(() => { reloadTasks(); }, [reloadTasks]);

  // 有非终态任务时自动轮询（5 秒）
  useEffect(() => {
    const hasActive = tasks.some((t) => !TERMINAL_STATUSES.has(String(t.status ?? 'PENDING').toUpperCase()));
    if (!hasActive) return;
    const timer = setInterval(reloadTasks, POLL_INTERVAL);
    return () => clearInterval(timer);
  }, [tasks, reloadTasks]);

  // 打开详情：拉状态时间线
  const openDetail = async (row: DeployTask) => {
    setDetail(row);
    setEvents([]);
    setEventsLoading(true);
    try {
      const list = await api.fetchDeployTaskEvents(row.id);
      setEvents(Array.isArray(list) ? list : []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '加载任务时间线失败');
    } finally {
      setEventsLoading(false);
    }
  };

  const findLabel = (opts: { label: string; value: number }[], v?: number) =>
    opts.find((o) => o.value === v)?.label ?? (v ? `#${v}` : '-');

  const columns: ProColumns<DeployTask>[] = [
    { title: '任务ID', dataIndex: 'id', width: 80 },
    { title: '状态', dataIndex: 'status', width: 100, render: (_, row) => <StatusTag status={row.status} /> },
    {
      // 失败原因以前只在日志里，页面上只有一个「失败」；现在后端落库，这里给摘要，
      // 完整链路在详情抽屉的时间线里。
      title: '说明 / 失败原因', dataIndex: 'message', width: 320, ellipsis: true,
      render: (_, row) => {
        const text = String(row.message ?? '').trim();
        if (!text) return <Typography.Text type="secondary">—</Typography.Text>;
        const failed = String(row.status ?? '').toUpperCase() === 'FAILED';
        return (
          <Tooltip title={text} placement="topLeft">
            <Typography.Text type={failed ? 'danger' : undefined} ellipsis>{text}</Typography.Text>
          </Tooltip>
        );
      },
    },
    { title: '应用', dataIndex: 'project_id', width: 180, render: (_, row) => findLabel(appOptions, row.project_id) },
    { title: '环境', dataIndex: 'env_id', width: 140, render: (_, row) => findLabel(envOptions, row.env_id) },
    { title: 'K8s 集群', dataIndex: 'k8s_cluster_id', width: 160, render: (_, row) => findLabel(clusterOptions, row.k8s_cluster_id) },
    { title: '命名空间', dataIndex: 'k8s_namespace', width: 110 },
    { title: 'Git 引用', dataIndex: 'git_ref', width: 120 },
    { title: '镜像标签', dataIndex: 'image_tag', ellipsis: true, width: 180 },
    { title: 'Jenkins 任务', dataIndex: 'jenkins_job_name', ellipsis: true, width: 180 },
    { title: 'Deployment', dataIndex: 'deployment_name', ellipsis: true, width: 160 },
    { title: '开始时间', dataIndex: 'started_at', valueType: 'dateTime', width: 170 },
    { title: '结束时间', dataIndex: 'finished_at', valueType: 'dateTime', width: 170 },
    {
      title: '操作', key: 'actions', valueType: 'option', fixed: 'right', width: 110,
      render: (_, row) => [
        <Button key="detail" type="link" size="small" icon={<ProfileOutlined />} onClick={() => openDetail(row)}>
          详情
        </Button>
      ]
    }
  ];

  return (
    <>
      <Alert
        type="info" showIcon style={{ marginBottom: 16 }}
        icon={<InfoCircleOutlined />}
        message="发布任务由服务端统一记录：刷新页面、换台机器、其他同事都能看到同一条历史。进行中的任务每 5 秒自动刷新。"
      />
      <ProTable<DeployTask>
        rowKey="id" actionRef={actionRef} columns={columns}
        dataSource={tasks} loading={loading}
        headerTitle={<ProTableTitle en="Deploy Tasks">{t('route.publish_tasks', { defaultValue: '发布任务' })}</ProTableTitle>}
        toolBarRender={() => [
          <Space key="bar" wrap>
            <Select
              allowClear placeholder="状态" style={{ width: 120 }}
              value={statusFilter} options={STATUS_OPTIONS}
              onChange={(v) => { setStatusFilter(v); setPage(1); }}
            />
            <Select
              allowClear showSearch placeholder="应用" style={{ width: 200 }}
              value={appFilter} options={appOptions} optionFilterProp="label"
              onChange={(v) => { setAppFilter(v); setPage(1); }}
            />
            <Select
              allowClear showSearch placeholder="环境" style={{ width: 160 }}
              value={envFilter} options={envOptions} optionFilterProp="label"
              onChange={(v) => { setEnvFilter(v); setPage(1); }}
            />
            <Tooltip title="刷新当前页">
              <Button icon={<ReloadOutlined />} loading={loading} onClick={reloadTasks}>刷新</Button>
            </Tooltip>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>
              {t('common.add', { defaultValue: '创建发布任务' })}
            </Button>
          </Space>
        ]}
        search={false} scroll={{ x: 'max-content' }}
        options={false}
        pagination={{
          ...antdPagination(pageSize),
          current: page,
          total,
          onChange: (p) => setPage(p),
        }}
      />

      <Drawer
        title={detail ? `发布任务 #${detail.id}` : '发布任务'}
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        width={720}
        destroyOnClose
      >
        {detail && (
          <>
            <Descriptions
              column={2} size="small" bordered
              items={[
                { key: 'status', label: '状态', children: <StatusTag status={detail.status} /> },
                { key: 'message', label: '当前说明', children: detail.message || '—', span: 2 },
                { key: 'app', label: '应用', children: findLabel(appOptions, detail.project_id) },
                { key: 'env', label: '环境', children: findLabel(envOptions, detail.env_id) },
                { key: 'cluster', label: 'K8s 集群', children: findLabel(clusterOptions, detail.k8s_cluster_id) },
                { key: 'ns', label: '命名空间', children: detail.k8s_namespace || 'default' },
                { key: 'git', label: 'Git 引用', children: detail.git_ref || '—' },
                { key: 'tag', label: '镜像标签', children: detail.image_tag || '—' },
                { key: 'jenkins', label: 'Jenkins 任务', children: detail.jenkins_job_name || '—' },
                { key: 'deploy', label: 'Deployment', children: detail.deployment_name || '—' },
                { key: 'start', label: '开始时间', children: detail.started_at || '—' },
                { key: 'end', label: '结束时间', children: detail.finished_at || '—' },
              ]}
            />

            <Typography.Title level={5} style={{ marginTop: 24 }}>执行过程</Typography.Title>
            {eventsLoading ? (
              <Spin />
            ) : events.length === 0 ? (
              <Empty description="暂无时间线记录（事件表上线前的旧任务没有记录）" />
            ) : (
              <Timeline
                items={events.map((ev) => {
                  const cfg = STATUS_CONFIG[String(ev.to).toUpperCase()];
                  const failed = String(ev.to).toUpperCase() === 'FAILED';
                  return {
                    color: failed ? 'red' : ev.to === 'SUCCESS' ? 'green' : 'blue',
                    children: (
                      <div>
                        <Space size={8} wrap>
                          <Tag color={cfg?.color ?? 'default'}>{cfg?.label ?? ev.to}</Tag>
                          <Typography.Text type="secondary">
                            {ev.created_at ? new Date(ev.created_at).toLocaleString() : ''}
                          </Typography.Text>
                        </Space>
                        {ev.message && (
                          <div style={{ marginTop: 4 }}>
                            <Typography.Text type={failed ? 'danger' : undefined}>{ev.message}</Typography.Text>
                          </div>
                        )}
                      </div>
                    ),
                  };
                })}
              />
            )}
          </>
        )}
      </Drawer>

      <ModalForm<CreateDeployTaskRequest>
        title="创建发布任务"
        open={modalOpen} onOpenChange={setModalOpen}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '' }}
        onFinish={async (values) => {
          try {
            const res = await api.createDeployTask(values);
            const taskId = (res as any)?.task_id;
            if (!taskId) {
              message.warning('任务已提交，但未返回任务ID');
              return true;
            }
            message.success(`任务创建成功，任务ID: ${taskId}`);
            setPage(1);
            await reloadTasks();
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error(e?.message || '创建失败');
            return false;
          }
        }}
      >
        {/* 发布任务是最有后果的操作：两列排布 + 提交前把真实取值列出来 */}
        <ProForm.Group>
          <ProFormSelect name="project_id" label="应用" rules={[{ required: true }]} options={appOptions}
            showSearch width="md" fieldProps={{ optionFilterProp: 'label' }}
            tooltip="决定用哪个应用的部署配置来发布" />
          <ProFormSelect name="env_id" label="环境" rules={[{ required: true }]} options={envOptions}
            showSearch width="md" fieldProps={{ optionFilterProp: 'label' }}
            tooltip="发布到这个环境；生产环境会影响线上流量" />
        </ProForm.Group>
        <ProForm.Group>
          <ProFormSelect name="k8s_cluster_id" label="K8s 集群" rules={[{ required: true }]} options={clusterOptions}
            showSearch width="md" fieldProps={{ optionFilterProp: 'label' }} />
          <ProFormText name="k8s_namespace" label="K8s 命名空间" placeholder="default" width="md"
            tooltip="留空则用 default；命名空间不存在会直接失败" />
        </ProForm.Group>
        <ProForm.Group>
          <ProFormText name="git_ref" label="Git 引用（分支/标签）" rules={[{ required: true }]} placeholder="main" width="md"
            tooltip="分支会取最新提交，标签则固定到你指定的那一次" />
          <ProFormText name="jenkins_job_name" label="Jenkins 任务名称" rules={[{ required: true }]} width="md"
            tooltip="必须已存在于 Jenkins，平台不会自动创建" />
        </ProForm.Group>
        <ProForm.Group>
          <ProFormText name="harbor_project" label="Harbor 项目" rules={[{ required: true }]} width="md" />
          <ProFormText name="image_name" label="镜像名称" rules={[{ required: true }]} width="md"
            tooltip="推送到 Harbor 后的镜像名，不能与应用已有镜像冲突" />
        </ProForm.Group>
        <ProFormText name="deployment_name" label="K8s Deployment 名称" placeholder="留空则自动按应用ID生成" />
        <ProFormDependency name={['project_id', 'env_id', 'k8s_cluster_id', 'git_ref', 'jenkins_job_name', 'harbor_project', 'image_name', 'k8s_namespace', 'deployment_name']}>
          {(v) => (
            <PreflightCard
              rows={[
                { label: '应用', ok: Boolean(v.project_id), value: appOptions.find((o) => o.value === v.project_id)?.label },
                { label: '环境', ok: Boolean(v.env_id), value: envOptions.find((o) => o.value === v.env_id)?.label },
                { label: 'K8s 集群', ok: Boolean(v.k8s_cluster_id), value: clusterOptions.find((o) => o.value === v.k8s_cluster_id)?.label },
                { label: 'Git 引用', ok: Boolean(v.git_ref), value: v.git_ref },
                { label: 'Jenkins', ok: Boolean(v.jenkins_job_name), value: v.jenkins_job_name },
                { label: '镜像', ok: Boolean(v.harbor_project && v.image_name), value: v.harbor_project && v.image_name ? `${v.harbor_project}/${v.image_name}` : undefined },
                { label: '命名空间', ok: true, blocking: false, value: v.k8s_namespace || 'default' },
                { label: 'Deployment', ok: true, blocking: false, value: v.deployment_name || '按应用ID自动生成' },
              ]}
            />
          )}
        </ProFormDependency>
      </ModalForm>
    </>
  );
}
