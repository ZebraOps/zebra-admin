import { useEffect, useRef, useState } from 'react';
import { ModalForm, ProFormText, ProFormDigit, ProFormSelect, ProFormTextArea, ProFormDependency, ProForm, ProFormSwitch, type ActionType, type ProColumns } from '@ant-design/pro-components';
import ProTable from '@/components/ZProTable';
import { Button, message, Drawer, Tag, Space, Popconfirm, Modal, Input, Typography, Empty, Timeline, Tooltip } from 'antd';
import CountdownButton from '@/components/CountdownButton';
import PreflightCard from '@/components/PreflightCard';
import RadioCards from '@/components/RadioCards';
import { isHandledError } from '@/service/request';
import { fetchK8sClusters } from '@/service/api/publish/k8s-cluster';
import {
  PlusOutlined, EditOutlined, DeleteOutlined, AppstoreOutlined, CopyOutlined, HistoryOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import * as api from '@/service/api/publish/applications';
import type {
  Application, ApplicationDeployment, ApplicationDeploymentRequest,
} from '@/service/api/publish/applications';
import { fetchEnvironments } from '@/service/api/publish/environment';
import { fetchBuildTemplates } from '@/service/api/publish/build-template';
import { fetchDeployTemplates } from '@/service/api/publish/deploy-template';
import { fetchRepos } from '@/service/api/publish/repos';
import usePageSize, { antdPagination } from '../../hooks/usePageSize';
import ProTableTitle from '../../components/ProTableTitle';

/** 后端 time.Time 零值会序列化成 0001-01-01，别让用户以为那是真实时间 */
const fmtTime = (v?: string) => {
  if (!v || v.startsWith('0001')) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

export default function PublishApplications() {
  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  const actionRef = useRef<ActionType>(null);
  const [editRecord, setEditRecord] = useState<Application | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  // 部署配置抽屉
  const [deployDrawerOpen, setDeployDrawerOpen] = useState(false);
  const [deployApp, setDeployApp] = useState<Application | null>(null);
  const [deployList, setDeployList] = useState<ApplicationDeployment[]>([]);
  const [deployLoading, setDeployLoading] = useState(false);
  const [deployFormOpen, setDeployFormOpen] = useState(false);
  const [deployFormRecord, setDeployFormRecord] = useState<ApplicationDeployment | null>(null);
  // 复制部署配置：选一条源配置，勾目标环境
  const [copySource, setCopySource] = useState<ApplicationDeployment | null>(null);

  // 下拉选项缓存
  const [envOptions, setEnvOptions] = useState<{ label: string; value: number }[]>([]);
  const [buildTplOptions, setBuildTplOptions] = useState<{ label: string; value: number }[]>([]);
  const [deployTplOptions, setDeployTplOptions] = useState<{ label: string; value: number }[]>([]);
  const [repoOptions, setRepoOptions] = useState<{ label: string; value: number }[]>([]);
  const [clusterOptions, setClusterOptions] = useState<{ label: string; value: number }[]>([]);
  // 应用列表接口必须带 repo_id，不选仓库就是空表。只有一个仓库时自动选中，
  // 否则用户打开页面只看到"还没有数据"，以为系统坏了。
  const [repoFilter, setRepoFilter] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (repoFilter === undefined && repoOptions.length === 1) setRepoFilter(repoOptions[0].value);
  }, [repoOptions, repoFilter]);

  // 加载下拉数据
  const loadOptions = async () => {
    try {
      const [envs, builds, deploys, repos, clusters] = await Promise.all([
        fetchEnvironments({ size: 200 }),
        fetchBuildTemplates({ size: 200 }),
        fetchDeployTemplates({ size: 200 }),
        fetchRepos({ size: 200 }),
        fetchK8sClusters({ size: 200 }).catch(() => null),
      ]);
      // 接口返回 { total, records }，不是数组
      setClusterOptions((((clusters as any)?.records) ?? []).map((c: any) => ({
        label: `${c.name}${c.environment ? ` [${c.environment}]` : ''}`,
        value: c.id,
      })));
      setEnvOptions(((envs as any)?.records ?? []).map((e: any) => ({ label: `${e.name}${e.type ? ` (${e.type})` : ''}`, value: e.id })));
      setBuildTplOptions(((builds as any)?.records ?? []).map((e: any) => ({ label: `${e.name}${e.language ? ` (${e.language})` : ''}`, value: e.id })));
      setDeployTplOptions(((deploys as any)?.records ?? []).map((e: any) => ({ label: e.display_name || e.name, value: e.id })));
      setRepoOptions(((repos as any)?.records ?? []).map((e: any) => ({ label: `${e.c_name} (${e.e_name})`, value: e.id })));
    } catch { /* ignore */ }
  };

  useEffect(() => { loadOptions(); }, []);

  const loadDeployments = async (appId: number) => {
    setDeployLoading(true);
    try {
      const list = await api.listApplicationDeployments(appId);
      setDeployList(Array.isArray(list) ? list : []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '获取部署配置失败');
      setDeployList([]);
    } finally {
      setDeployLoading(false);
    }
  };

  const handleViewDeployments = async (row: Application) => {
    setDeployApp(row);
    setDeployDrawerOpen(true);
    await loadDeployments(row.id);
  };

  const findLabel = (opts: { label: string; value: number }[], v?: number | null) =>
    opts.find(o => o.value === v)?.label ?? (v ? `#${v}` : '-');

  const columns: ProColumns<Application>[] = [
    { title: '中文名称', dataIndex: 'c_name', width: 150 },
    { title: '英文名称', dataIndex: 'e_name', width: 150 },
    {
      title: '关联仓库', dataIndex: 'repo_id', width: 200,
      valueType: 'select',
      fieldProps: { options: repoOptions, showSearch: true, optionFilterProp: 'label', allowClear: true },
      render: (_, row) => findLabel(repoOptions, row.repo_id as number)
    },
    { title: '监听端口', dataIndex: 'listen_port', width: 90, search: false },
    { title: '健康检查类型', dataIndex: 'health_check_type', width: 120, search: false },
    {
      title: '可发布', dataIndex: 'publish_blockers', width: 100, search: false,
      // 直接告诉用户「为什么发不出去」，不要等点了发布才报错
      render: (_, record) => {
        const blockers = record.publish_blockers ?? [];
        if (blockers.length === 0) return <Tag color="success">可发布</Tag>;
        return (
          <Tooltip title={<div>{blockers.map((b) => <div key={b}>· {b}</div>)}</div>}>
            <Tag color="error">有阻断 {blockers.length}</Tag>
          </Tooltip>
        );
      },
    },
    { title: '部署配置数', dataIndex: 'deployment_count', width: 110, search: false, render: (_v, row) => <Tag color={Number(row.deployment_count) > 0 ? 'processing' : 'default'}>{Number(row.deployment_count ?? 0)}</Tag> },
    { title: '描述', dataIndex: 'description', ellipsis: true, search: false },
    { title: '创建时间', dataIndex: 'created_at', valueType: 'dateTime', width: 160, search: false },
    {
      title: t('common.actions', { defaultValue: '操作' }),
      key: 'actions', valueType: 'option', fixed: 'right', width: 240,
      render: (_, row) => [
        <Button
          key="deploys" type="link" size="small" icon={<AppstoreOutlined />}
          onClick={() => handleViewDeployments(row)}
        >部署配置</Button>,
        <Button
          key="edit" type="link" size="small" icon={<EditOutlined />}
          onClick={() => { setEditRecord(row); setModalOpen(true); }}
        >{t('common.edit', { defaultValue: '编辑' })}</Button>,
        <CountdownButton
          key="del" icon={<DeleteOutlined />}
          text={t('common.delete', { defaultValue: '删除' })}
          onConfirm={async () => {
            await api.deleteApplication(row.id);
            message.success('删除成功');
            actionRef.current?.reload();
          }}
        />
      ]
    }
  ];

  const deployColumns: ProColumns<ApplicationDeployment>[] = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '环境', dataIndex: 'environment_id', width: 160, render: (val) => findLabel(envOptions, val as number) },
    { title: '构建源', dataIndex: 'build_source', width: 90, render: (val) => <Tag>{String(val ?? 'tag')}</Tag> },
    { title: '构建模板', dataIndex: 'build_template_id', width: 180, render: (val) => findLabel(buildTplOptions, val as number) },
    { title: '部署模板', dataIndex: 'deployment_template_id', width: 180, render: (val) => findLabel(deployTplOptions, val as number) },
    {
      title: '策略', width: 160,
      render: (_, row) => (
        <Space size={4}>
          {row.health_check_all_pods ? <Tag color="blue">全副本检查</Tag> : null}
          {row.auto_rollback_on_failure ? <Tag color="orange">失败自动回滚</Tag> : null}
          {!row.health_check_all_pods && !row.auto_rollback_on_failure
            ? <Typography.Text type="secondary">默认</Typography.Text>
            : null}
        </Space>
      ),
    },
    { title: '描述', dataIndex: 'description', ellipsis: true },
    {
      title: '操作', key: 'actions', valueType: 'option', fixed: 'right', width: 200,
      render: (_, row) => [
        <Button
          key="edit" type="link" size="small" icon={<EditOutlined />}
          onClick={() => { setDeployFormRecord(row); setDeployFormOpen(true); }}
        >编辑</Button>,
        <Button
          key="copy" type="link" size="small" icon={<CopyOutlined />}
          onClick={() => setCopySource(row)}
        >复制</Button>,
        <Button
          key="history" type="link" size="small" icon={<HistoryOutlined />}
          onClick={() => openHistory(row)}
        >历史</Button>,
        <CountdownButton
          key="del" icon={<DeleteOutlined />} text="删除"
          onConfirm={async () => {
            await api.deleteApplicationDeployment(row.id);
            message.success('删除成功');
            if (deployApp) await loadDeployments(deployApp.id);
            actionRef.current?.reload();
          }}
        />
      ]
    }
  ];

  // 变更历史抽屉
  const [historyTarget, setHistoryTarget] = useState<ApplicationDeployment | null>(null);
  const [historyRows, setHistoryRows] = useState<api.DeploymentHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const openHistory = async (row: ApplicationDeployment) => {
    setHistoryTarget(row);
    setHistoryLoading(true);
    try {
      const items = await api.fetchDeploymentHistory(row.id);
      setHistoryRows(items ?? []);
    } catch (e: any) {
      message.error(e?.message || '读取变更历史失败');
      setHistoryRows([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const ACTION_META: Record<string, [string, string]> = {
    create: ['green', '创建'],
    update: ['blue', '修改'],
    copy: ['purple', '复制'],
    delete: ['red', '删除'],
  };

  return (
    <>
      <ProTable<Application>
        rowKey="id" actionRef={actionRef} columns={columns}
        rowSelection={{ selectedRowKeys, onChange: keys => setSelectedRowKeys(keys) }}
        tableAlertOptionRender={() => (
          <Popconfirm
            title={`确认删除选中的 ${selectedRowKeys.length} 条记录？`}
            onConfirm={async () => {
              try {
                await Promise.all(selectedRowKeys.map(id => api.deleteApplication(id as number)));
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
            // 后端已经支持不带 repo_id 返回全部应用（发布任务页要靠它拉下拉），
            // 前端再拦一道「必须先选仓库」只会让页面永远空着——多个仓库时根本不会自动选中。
            const effectiveRepo = params.repo_id ?? repoFilter;
            const res = await api.fetchApplications(effectiveRepo ? { repo_id: effectiveRepo } : {});
            const list: Application[] = Array.isArray(res) ? (res as any) : ((res as any)?.records ?? []);
            const filtered = list.filter(a =>
              (!params.c_name || (a.c_name || '').includes(String(params.c_name))) &&
              (!params.e_name || (a.e_name || '').includes(String(params.e_name)))
            );
            return { data: filtered, success: true, total: filtered.length };
          } catch { return { data: [], success: false, total: 0 }; }
        }}
        headerTitle={<ProTableTitle en="Applications">{t('route.publish_applications', { defaultValue: '应用管理' })}</ProTableTitle>}
        toolBarRender={() => [
          <Button key="add" type="primary" icon={<PlusOutlined />} onClick={() => { setEditRecord(null); setModalOpen(true); }}>
            {t('common.add', { defaultValue: '新增应用' })}
          </Button>
        ]}
        // repoFilter 变化要触发重新请求，否则自动选中仓库后表格不会刷新
        params={{ repo_id: repoFilter }}
        search={{ labelWidth: 80 }} scroll={{ x: 'max-content' }} pagination={antdPagination(pageSize)}
      />

      <ModalForm<Partial<Application>>
        key={editRecord?.id ?? 'new'}
        title={editRecord ? '编辑应用' : '新增应用'}
        open={modalOpen} onOpenChange={setModalOpen}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '',
          // 加了提交检查卡之后弹窗会变高：body 内部滚动，别让底部操作区被视口切掉
          styles: { body: { maxHeight: 'min(62vh, 560px)', overflowY: 'auto', paddingRight: 6 } } }}
        initialValues={editRecord ?? {}}
        onFinish={async (values) => {
          try {
            if (editRecord?.id) { await api.updateApplication(editRecord.id, values); message.success('保存成功'); }
            else {
              await api.createApplication(values as any);
              // 创建是有后果的动作：说清楚"下一步要做什么才能发版"，而不是一句"保存成功"
              Modal.success({
                title: `应用「${values.c_name}」已创建`,
                content: '下一步：在列表里点「部署配置」，为它指定环境、构建源与模板；配完才能发版。',
                okText: '知道了',
              });
            }
            actionRef.current?.reload();
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error('保存失败');
            return false;
          }
        }}
      >
        {/* 两列排布：字段短，单列会把提交检查卡挤到滚动区外 */}
        <ProForm.Group>
          <ProFormText name="c_name" label="中文名称" rules={[{ required: true }]} placeholder="请输入中文名称"
            width="md" fieldProps={{ maxLength: 40, id: 'app-c_name' }} />
          <ProFormText name="e_name" label="英文名称" rules={[{ required: true }]} placeholder="请输入英文名称"
            width="md" tooltip="用于镜像名与访问域名，创建后不建议再改"
            fieldProps={{ maxLength: 40, id: 'app-e_name' }} />
        </ProForm.Group>
        <ProForm.Group>
          <ProFormSelect name="repo_id" label="关联仓库" options={repoOptions} showSearch placeholder="请选择关联仓库"
            width="md" fieldProps={{ optionFilterProp: 'label' }}
            tooltip="只有关联了仓库，才能建构建模板与部署配置" />
          <ProFormDigit name="listen_port" label="监听端口" min={1} max={65535} placeholder="请输入监听端口"
            width="md" tooltip="容器对外暴露的端口，健康检查与网关转发都按它走" />
        </ProForm.Group>
        <ProForm.Group>
          <ProFormSelect
            name="health_check_type" label="健康检查类型" placeholder="请选择健康检查类型" width="md"
            options={[
              { label: 'HTTP', value: 'http' },
              { label: '容器内命令（exec）', value: 'exec' },
              { label: 'TCP', value: 'tcp' },
              { label: '自定义', value: 'custom' }
            ]}
            tooltip="部署完成后按此方式探测，探测失败会判为发布失败；exec 适合只开 gRPC / 只监听内网端口的服务"
          />
          <ProFormText name="health_check_url" label="健康检查URL / 命令" placeholder="/health" width="md"
            tooltip="HTTP 类型填路径（如 /health）；exec 类型填容器内命令（如 nc -z 127.0.0.1 8080），退出码 0 才算健康" />
        </ProForm.Group>
        {/* 判定条件：默认只认 2xx，但「503 = 还没就绪」「200 但 body 要有 ok」这类约定很常见 */}
        <ProForm.Group>
          <ProFormText
            name="health_check_expected_status" label="期望状态码" width="md"
            placeholder="留空 = 200-299"
            tooltip="支持 200 / 200-299 / 200,204 这类写法；留空表示 2xx 都算通过"
          />
          <ProFormText
            name="health_check_body_contains" label="响应体需包含" width="md"
            placeholder="留空 = 不校验响应体"
            tooltip="例如 /readyz 返回 {&quot;status&quot;:&quot;ok&quot;}，这里填 status 即可"
          />
        </ProForm.Group>
        <ProFormTextArea
          name="health_check_headers" label="健康检查请求头" placeholder={"Authorization: Bearer xxx\nX-Probe: zebra"}
          fieldProps={{ rows: 2 }}
          tooltip="每行一个 Key: Value；需要鉴权或灰度标识时用"
        />
        {/* 镜像信息：发布时要推哪个镜像，必须在这里定死，不能在发布表单里手填 */}
        <ProForm.Group>
          <ProFormText name="harbor_project" label="Harbor 项目" width="md" placeholder="zebraops"
            tooltip="镜像推送到 Harbor 的哪个项目下；发布任务会用它拼镜像地址" />
          <ProFormText name="image_name" label="镜像名称" width="md" placeholder="todo-service"
            tooltip="通常和仓库英文名一致；tag 由发布时的 Git 引用决定" />
        </ProForm.Group>
        <ProFormText name="description" label="描述" placeholder="请输入描述" />
        <ProFormDependency name={['c_name', 'e_name', 'repo_id', 'listen_port', 'health_check_type', 'health_check_url']}>
          {(v) => (
            <PreflightCard
              rows={[
                { label: '中文名称', ok: Boolean(v.c_name), value: v.c_name },
                { label: '英文名称', ok: Boolean(v.e_name), value: v.e_name },
                { label: '关联仓库', ok: Boolean(v.repo_id), value: repoOptions.find((o) => o.value === v.repo_id)?.label },
                { label: '监听端口', ok: Boolean(v.listen_port), value: v.listen_port ? `${v.listen_port}` : undefined },
                {
                  label: '健康检查',
                  // 没选类型不算通过；选了 http 必须有 URL
                  ok: Boolean(v.health_check_type) && (v.health_check_type !== 'http' || Boolean(v.health_check_url)),
                  value: v.health_check_type
                    ? `${String(v.health_check_type).toUpperCase()}${v.health_check_url ? ` ${v.health_check_url}` : ''}`
                    : undefined,
                },
                {
                  label: '描述',
                  ok: Boolean(v.description),
                  blocking: false,
                  value: v.description || '未填写，列表里只能看到名称',
                },
              ]}
            />
          )}
        </ProFormDependency>
      </ModalForm>

      {/* 部署配置抽屉 */}
      <Drawer
        title={`部署配置 — ${deployApp?.c_name ?? ''}`}
        placement="right" width={1100}
        open={deployDrawerOpen}
        onClose={() => setDeployDrawerOpen(false)}
        destroyOnClose
        extra={
          <Space>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => { setDeployFormRecord(null); setDeployFormOpen(true); }}>
              新增部署配置
            </Button>
          </Space>
        }
      >
        <ProTable<ApplicationDeployment>
          rowKey="id" search={false} columns={deployColumns}
          dataSource={deployList} loading={deployLoading}
          pagination={antdPagination(pageSize)} options={false}
          scroll={{ x: 'max-content' }}
        />
      </Drawer>

      {/* 复制部署配置到其它环境 */}
      <ModalForm
        key={`copy-${copySource?.id ?? 'none'}`}
        title={`复制配置到其它环境 — ${copySource ? findLabel(envOptions, copySource.environment_id) : ''}`}
        open={Boolean(copySource)}
        onOpenChange={(v) => { if (!v) setCopySource(null); }}
        modalProps={{ destroyOnClose: true, transitionName: '', maskTransitionName: '' }}
        onFinish={async (values: any) => {
          if (!copySource) return false;
          try {
            const res = await api.copyApplicationDeployment(copySource.id, values.target_environment_ids ?? []);
            const skippedCount = res?.skipped?.length ?? 0;
            if (res?.created) {
              message.success(`已复制到 ${res.created} 个环境${skippedCount ? `，跳过 ${skippedCount} 个（已存在）` : ''}`);
            } else {
              message.warning('没有新增：选中的环境都已有配置');
            }
            if (deployApp) await loadDeployments(deployApp.id);
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error(e?.message || '复制失败');
            return false;
          }
        }}
      >
        {/* 用受控展示，不走表单值：ModalForm 的 initialValue 在弹窗首次挂载时
            取的是 copySource 为 null 的那一帧，预览会是空的 */}
        <ProForm.Item label="将复制的配置">
          <Input.TextArea
            readOnly rows={5}
            value={copySource ? [
              `构建源：${copySource.build_source === 'tag' ? 'Git Tag' : 'Git Branch'}`,
              `构建模板：${buildTplOptions.find((o) => o.value === copySource.build_template_id)?.label ?? '未指定'}`,
              `部署模板：${deployTplOptions.find((o) => o.value === copySource.deployment_template_id)?.label ?? '未指定'}`,
              `目标集群：${clusterOptions.find((o) => o.value === copySource.k8s_cluster_id)?.label ?? '未指定'}`,
              `命名空间：${copySource.k8s_namespace || '集群默认'}`,
            ].join(String.fromCharCode(10)) : ''}
          />
        </ProForm.Item>
        <ProFormSelect
          name="target_environment_ids" label="目标环境" rules={[{ required: true, message: '至少选一个环境' }]}
          mode="multiple" options={envOptions.filter((o) => o.value !== copySource?.environment_id)}
          placeholder="选择要复制到的环境（已有配置的环境不会覆盖）" width="lg"
        />
      </ModalForm>

      {/* 部署配置表单 */}
      <ModalForm<ApplicationDeploymentRequest>
        key={`deploy-${deployFormRecord?.id ?? 'new'}`}
        title={deployFormRecord ? '编辑部署配置' : '新增部署配置'}
        open={deployFormOpen} onOpenChange={setDeployFormOpen}
        modalProps={{ onCancel: () => setDeployFormOpen(false), transitionName: '', maskTransitionName: '',
          styles: { body: { maxHeight: 'min(62vh, 560px)', overflowY: 'auto', paddingRight: 6 } } }}
        initialValues={
          deployFormRecord
            ? { ...deployFormRecord }
            : { application_id: deployApp?.id, build_source: 'tag' }
        }
        onFinish={async (values) => {
          try {
            const data: ApplicationDeploymentRequest = {
              ...values,
              application_id: deployApp?.id ?? values.application_id,
            };
            if (deployFormRecord?.id) await api.updateApplicationDeployment(deployFormRecord.id, data);
            else {
              await api.createApplicationDeployment(data);
              Modal.success({
                title: '部署配置已创建',
                content: `环境：${envOptions.find((o) => o.value === data.environment_id)?.label ?? data.environment_id}；构建源：${data.build_source === 'tag' ? 'Git Tag' : 'Git Branch'}。下一次发布就按这条配置执行。`,
                okText: '知道了',
              });
            }
            if (deployApp) await loadDeployments(deployApp.id);
            actionRef.current?.reload();
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error('保存失败');
            return false;
          }
        }}
      >
        <ProFormDigit name="application_id" label="应用ID" disabled fieldProps={{ precision: 0 }} />
        <ProFormSelect name="environment_id" label="环境" rules={[{ required: true }]} placeholder="请选择环境" options={envOptions} showSearch fieldProps={{ optionFilterProp: 'label' }}
          tooltip="同一个应用在不同环境各有一条配置，互不影响" />
        <ProForm.Item name="build_source" label="构建源" rules={[{ required: true }]}
          extra={<span className="zb-field-hint">构建源决定每次部署拿到的代码是哪一份，选错会部署到非预期的版本</span>}>
          <RadioCards
            options={[
              { value: 'tag', title: 'Git Tag', desc: '按发布标签构建，同一标签每次产物一致' },
              { value: 'branch', title: 'Git Branch', desc: '跟随分支最新提交，每次部署内容可能不同' },
            ]}
          />
        </ProForm.Item>
        <ProFormSelect name="build_template_id" label="构建模板" options={buildTplOptions} showSearch placeholder="请选择构建模板" fieldProps={{ optionFilterProp: 'label' }}
          tooltip="不填则使用平台默认构建模板" />
        <ProFormSelect name="deployment_template_id" label="部署模板" options={deployTplOptions} showSearch placeholder="请选择部署模板" fieldProps={{ optionFilterProp: 'label' }}
          tooltip="决定生成的 k8s 资源形态（Deployment / StatefulSet）" />
        <ProForm.Group>
          <ProFormSelect name="k8s_cluster_id" label="目标集群" width="md" options={clusterOptions} showSearch
            placeholder="留空则每次发布时手选" fieldProps={{ optionFilterProp: 'label' }}
            tooltip="同一应用发到不同环境可以用不同集群；配好之后发布表单自动带出" />
          <ProFormText name="k8s_namespace" label="命名空间" width="md" placeholder="留空用集群默认"
            tooltip="这个环境部署到哪个 namespace" />
        </ProForm.Group>
        {/* 发布策略：默认都关，需要的人自己开 */}
        <ProForm.Group>
          <ProFormSwitch
            name="health_check_all_pods" label="健康检查覆盖全部 Pod" width="md"
            tooltip="默认只探一个 Pod（快）；打开后所有 Ready 副本都要通过，能发现个别副本是坏的"
          />
          <ProFormSwitch
            name="auto_rollback_on_failure" label="部署失败自动回滚" width="md"
            tooltip="部署/Pod 就绪/健康检查失败时，自动回滚到上一个成功版本；回滚任务自己失败不会再套娃"
          />
        </ProForm.Group>
        <ProFormDigit name="platform_credential_id" label="平台凭据ID" min={1} fieldProps={{ precision: 0 }}
          tooltip="私有镜像仓库需要填写；公共镜像可留空" />
        <ProFormTextArea name="description" label="描述" fieldProps={{ rows: 3, placeholder: '请输入描述' }} />
        <ProFormDependency name={['environment_id', 'build_source', 'build_template_id', 'deployment_template_id']}>
          {(v) => (
            <PreflightCard
              rows={[
                { label: '环境', ok: Boolean(v.environment_id), value: envOptions.find((o) => o.value === v.environment_id)?.label },
                { label: '构建源', ok: Boolean(v.build_source), value: v.build_source === 'tag' ? 'Git Tag（产物可复现）' : v.build_source === 'branch' ? 'Git Branch（跟随最新）' : undefined },
                {
                  label: '构建模板',
                  ok: Boolean(v.build_template_id),
                  blocking: false,
                  value: buildTplOptions.find((o) => o.value === v.build_template_id)?.label ?? '未选，用平台默认',
                },
                {
                  label: '部署模板',
                  ok: Boolean(v.deployment_template_id),
                  blocking: false,
                  value: deployTplOptions.find((o) => o.value === v.deployment_template_id)?.label ?? '未选，用平台默认',
                },
                { label: '健康检查', ok: true, blocking: false,
                  value: v.health_check_all_pods ? '巡检全部 Pod' : '只探一个 Pod（默认）' },
                { label: '失败策略', ok: true, blocking: false,
                  value: v.auto_rollback_on_failure ? '自动回滚上一版本' : '仅标记失败（默认）' },
              ]}
            />
          )}
        </ProFormDependency>
      </ModalForm>

      <Drawer
        title={historyTarget ? `变更历史 · 配置 #${historyTarget.id}` : '变更历史'}
        width={720}
        open={!!historyTarget}
        onClose={() => setHistoryTarget(null)}
      >
        {historyRows.length === 0 && !historyLoading ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有变更记录（历史从这次改动开始记）" />
        ) : (
          <Timeline
            items={historyRows.map((h) => ({
              color: ACTION_META[h.action]?.[0] ?? 'gray',
              children: (
                <div>
                  <Space size={8} wrap>
                    <Tag color={ACTION_META[h.action]?.[0]}>{ACTION_META[h.action]?.[1] ?? h.action}</Tag>
                    <Typography.Text strong>{h.operator || '—'}</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{fmtTime(h.created_at)}</Typography.Text>
                  </Space>
                  <div style={{ marginTop: 4, fontSize: 13 }}>{h.summary || '—'}</div>
                </div>
              ),
            }))}
          />
        )}
      </Drawer>
    </>
  );
}
