import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Button, Card, Descriptions, Drawer, Empty, Form, Input, InputNumber, message,
  Modal, Popconfirm, Select, Space, Table, Tag, Tooltip, Typography, Input as AntInput,
} from 'antd';
import {
  ArrowLeftOutlined, DeleteOutlined, EditOutlined, PlusOutlined, SettingOutlined,
} from '@ant-design/icons';
import * as repoApi from '@/service/api/publish/repos';
import type { Repo } from '@/service/api/publish/repos';
import * as appApi from '@/service/api/publish/applications';
import type { Application, ApplicationDeployment } from '@/service/api/publish/applications';
import { fetchEnvironments } from '@/service/api/publish/environment';
import { fetchBuildTemplates } from '@/service/api/publish/build-template';
import { fetchDeployTemplates } from '@/service/api/publish/deploy-template';
import { fetchK8sClusters } from '@/service/api/publish/k8s-cluster';
import { fetchParamTemplates } from '@/service/api/publish/param-template';
import { usePermission } from '@/hooks/usePermission';
import { isHandledError } from '@/service/request';
import ProTableTitle from '../../components/ProTableTitle';

type Option = { label: string; value: number };

export default function PublishProjectDetail() {
  const { id } = useParams();
  const repoId = Number(id);
  const navigate = useNavigate();
  const { hasComp } = usePermission();

  const [repo, setRepo] = useState<Repo | null>(null);
  const [apps, setApps] = useState<Application[]>([]);
  const [loading, setLoading] = useState(false);

  // 下拉数据：环境 / 集群 / 模板
  const [envOpts, setEnvOpts] = useState<Option[]>([]);
  const [clusterOpts, setClusterOpts] = useState<Option[]>([]);
  const [buildTplOpts, setBuildTplOpts] = useState<Option[]>([]);
  const [deployTplOpts, setDeployTplOpts] = useState<Option[]>([]);
  const [paramTplOpts, setParamTplOpts] = useState<Option[]>([]);

  // 应用新增/编辑
  const [appModal, setAppModal] = useState<{ open: boolean; record?: Application }>({ open: false });
  const [appForm] = Form.useForm();

  // 部署配置抽屉
  const [cfgApp, setCfgApp] = useState<Application | null>(null);
  const [cfgs, setCfgs] = useState<ApplicationDeployment[]>([]);
  const [cfgLoading, setCfgLoading] = useState(false);
  const [cfgModal, setCfgModal] = useState<{ open: boolean; record?: ApplicationDeployment }>({ open: false });
  const [cfgForm] = Form.useForm();

  const load = useCallback(async () => {
    if (!repoId) return;
    setLoading(true);
    try {
      const res: any = await repoApi.fetchRepoDetail(repoId);
      const data = res?.data ?? res;
      setRepo(data?.repo ?? null);
      setApps(data?.applications ?? []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '加载项目详情失败');
    } finally {
      setLoading(false);
    }
  }, [repoId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    void fetchEnvironments({ size: 100 }).then((res: any) => {
      const rows = res?.records ?? [];
      setEnvOpts(rows.map((r: any) => ({ label: r.name, value: r.id })));
    }).catch(() => setEnvOpts([]));
    void fetchK8sClusters({ size: 100 }).then((res: any) => {
      const rows = res?.records ?? [];
      setClusterOpts(rows.map((r: any) => ({
        label: r.environment ? `${r.name} [${r.environment}]` : r.name, value: r.id,
      })));
    }).catch(() => setClusterOpts([]));
    void fetchBuildTemplates({ size: 100 }).then((res: any) => {
      const rows = res?.records ?? [];
      setBuildTplOpts(rows.map((r: any) => ({ label: r.name, value: r.id })));
    }).catch(() => setBuildTplOpts([]));
    void fetchDeployTemplates({ size: 100 }).then((res: any) => {
      const rows = res?.records ?? [];
      setDeployTplOpts(rows.map((r: any) => ({ label: r.display_name || r.name, value: r.id })));
    }).catch(() => setDeployTplOpts([]));
    void fetchParamTemplates({ kind: 'deployment' }).then((res: any) => {
      const rows = res?.records ?? [];
      setParamTplOpts(rows.map((r: any) => ({ label: r.name, value: r.id })));
    }).catch(() => setParamTplOpts([]));
  }, []);

  const envName = useCallback((envId?: number | null) => {
    if (!envId) return '-';
    return envOpts.find((e) => e.value === envId)?.label ?? `环境 #${envId}`;
  }, [envOpts]);

  // ---------- 应用 CRUD ----------
  const openCreateApp = () => {
    setAppModal({ open: true });
    appForm.resetFields();
  };

  const openEditApp = (record: Application) => {
    setAppModal({ open: true, record });
    appForm.setFieldsValue(record as any);
  };

  const submitApp = async () => {
    const values = await appForm.validateFields();
    try {
      if (appModal.record) {
        await appApi.updateApplication(appModal.record.id, values);
        message.success('应用已更新');
      } else {
        // 项目 id 由页面带入：应用只能挂在当前项目下
        await appApi.createApplication({ ...values, repo_id: repoId } as any);
        message.success('应用已创建');
      }
      setAppModal({ open: false });
      await load();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '保存失败');
    }
  };

  const removeApp = async (record: Application) => {
    try {
      await appApi.deleteApplication(record.id);
      message.success('应用已删除');
      await load();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '删除失败');
    }
  };

  // ---------- 部署配置 ----------
  const openConfigs = async (record: Application) => {
    setCfgApp(record);
    setCfgLoading(true);
    try {
      const res: any = await appApi.listApplicationDeployments(record.id);
      setCfgs(res?.data ?? res ?? []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '加载部署配置失败');
      setCfgs([]);
    } finally {
      setCfgLoading(false);
    }
  };

  const reloadConfigs = async () => {
    if (cfgApp) await openConfigs(cfgApp);
  };

  const submitCfg = async () => {
    const raw = await cfgForm.validateFields();
    // 键值对 → params_override JSON（后端只存字符串，空对象存空串）
    const pairs = (raw.overridePairs ?? []).filter((p: any) => p?.key && String(p.key).trim() !== '');
    const overrideObj: Record<string, string> = {};
    pairs.forEach((p: any) => { overrideObj[String(p.key).trim().toUpperCase()] = String(p.value ?? ''); });
    const values = { ...raw, params_override: Object.keys(overrideObj).length ? JSON.stringify(overrideObj) : '' };
    delete (values as any).overridePairs;
    try {
      if (cfgModal.record) {
        await appApi.updateApplicationDeployment(cfgModal.record.id, values);
        message.success('部署配置已更新');
      } else {
        await appApi.createApplicationDeployment({
          ...values, application_id: cfgApp?.id,
        } as any);
        message.success('部署配置已创建');
      }
      setCfgModal({ open: false });
      await reloadConfigs();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '保存失败');
    }
  };

  const removeCfg = async (record: ApplicationDeployment) => {
    try {
      await appApi.deleteApplicationDeployment(record.id);
      message.success('部署配置已删除');
      await reloadConfigs();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '删除失败');
    }
  };

  // 已经配过的环境不再出现在「新增」下拉里
  const availableEnvOpts = useMemo(() => {
    const used = new Set(cfgs.map((c) => c.environment_id));
    return envOpts.filter((e) => !used.has(e.value));
  }, [cfgs, envOpts]);

  const appColumns = [
    {
      title: '应用名称', dataIndex: 'c_name', width: 200,
      render: (_: unknown, row: Application) => (
        <Space size={4}>
          <span>{row.c_name}</span>
          <Tag>{row.e_name}</Tag>
        </Space>
      ),
    },
    {
      title: '镜像', width: 240,
      render: (_: unknown, row: Application) => (
        <Tooltip title={row.image_name ? `${row.harbor_project ?? ''}/${row.image_name}` : '未配置镜像名'}>
          <span>{row.harbor_project ? `${row.harbor_project}/` : ''}{row.image_name || '-'}</span>
        </Tooltip>
      ),
    },
    {
      title: '端口', dataIndex: 'listen_port', width: 80,
      render: (val: number | undefined) => val || '-',
    },
    {
      title: '健康检查', width: 180,
      render: (_: unknown, row: Application) => (
        row.health_check_url
          ? <Tooltip title={row.health_check_url}><Tag color="processing">{row.health_check_type || 'http'}</Tag></Tooltip>
          : <Tag>未配置</Tag>
      ),
    },
    {
      title: '环境数', dataIndex: 'deployment_count', width: 90,
      render: (_v: unknown, row: any) => <Tag color={Number(row.deployment_count) > 0 ? 'processing' : 'default'}>{Number(row.deployment_count ?? 0)}</Tag>,
    },
    {
      title: '操作', key: 'actions', width: 220, fixed: 'right' as const,
      render: (_: unknown, row: Application) => (
        <Space size={0}>
          {hasComp('publish_app_edit') && (
            <Button type="link" size="small" icon={<SettingOutlined />} onClick={() => void openConfigs(row)}>
              部署配置
            </Button>
          )}
          {hasComp('publish_app_edit') && (
            <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openEditApp(row)}>
              编辑
            </Button>
          )}
          {hasComp('publish_app_delete') && (
            <Popconfirm
              title="删除应用？"
              description="会连带删除它的环境部署配置，历史发布记录保留"
              onConfirm={() => void removeApp(row)}
            >
              <Button type="link" size="small" danger icon={<DeleteOutlined />}>删除</Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  const cfgColumns = [
    {
      title: '环境', dataIndex: 'environment_id', width: 120,
      render: (val: number) => <Tag color="blue">{envName(val)}</Tag>,
    },
    {
      title: '集群', dataIndex: 'k8s_cluster_id', width: 160,
      render: (val: number | null) => clusterOpts.find((c) => c.value === val)?.label ?? '-',
    },
    { title: '命名空间', dataIndex: 'k8s_namespace', width: 140, render: (v: string) => v || '-' },
    {
      title: '构建模板', dataIndex: 'build_template_id', width: 160,
      render: (val: number | null) => buildTplOpts.find((t) => t.value === val)?.label ?? <Tag>项目默认</Tag>,
    },
    {
      title: '部署模板', dataIndex: 'deployment_template_id', width: 160,
      render: (val: number | null) => deployTplOpts.find((t) => t.value === val)?.label ?? <Tag>项目默认</Tag>,
    },
    {
      title: '开关', width: 200,
      render: (_: unknown, row: ApplicationDeployment) => (
        <Space size={4}>
          <Tag color={row.health_check_all_pods ? 'processing' : 'default'}>全量探活</Tag>
          <Tag color={row.auto_rollback_on_failure ? 'processing' : 'default'}>自动回滚</Tag>
        </Space>
      ),
    },
    {
      title: '操作', key: 'actions', width: 160, fixed: 'right' as const,
      render: (_: unknown, row: ApplicationDeployment) => (
        <Space size={0}>
          <Button type="link" size="small" onClick={() => {
            setCfgModal({ open: true, record: row });
            let pairs: { key: string; value: string }[] = [];
            try {
              pairs = Object.entries(JSON.parse(row.params_override || '{}'))
                .map(([key, value]) => ({ key, value: String(value) }));
            } catch { pairs = []; }
            cfgForm.setFieldsValue({ ...row, overridePairs: pairs } as any);
          }}>
            编辑
          </Button>
          <Popconfirm title="删除这条环境配置？" onConfirm={() => void removeCfg(row)}>
            <Button type="link" size="small" danger>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 12 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/publish/projects')}>
          返回项目列表
        </Button>
      </Space>

      <Card
        loading={loading}
        title={<ProTableTitle en="Project">{repo ? repo.c_name : '项目详情'}</ProTableTitle>}
        style={{ marginBottom: 16 }}
      >
        {repo ? (
          <Descriptions column={3} size="small" bordered>
            <Descriptions.Item label="中文名称">{repo.c_name || '-'}</Descriptions.Item>
            <Descriptions.Item label="英文标识">{repo.e_name || '-'}</Descriptions.Item>
            <Descriptions.Item label="仓库编号">{repo.repo_number || '-'}</Descriptions.Item>
            <Descriptions.Item label="Git 地址" span={2}>
              {repo.repo_url
                ? <Typography.Text copyable ellipsis style={{ maxWidth: 520 }}>{repo.repo_url}</Typography.Text>
                : '-'}
            </Descriptions.Item>
            <Descriptions.Item label="开发语言">{repo.repo_language || '-'}</Descriptions.Item>
            <Descriptions.Item label="部署平台">{repo.platform ? String(repo.platform).toUpperCase() : '-'}</Descriptions.Item>
            <Descriptions.Item label="默认分支">{repo.default_branch || '-'}</Descriptions.Item>
            <Descriptions.Item label="构建路径">{repo.repo_build_path || '仓库根目录'}</Descriptions.Item>
            <Descriptions.Item label="默认构建模板">{repo.build_template_name || <Tag>按关联表取第一个</Tag>}</Descriptions.Item>
            <Descriptions.Item label="默认部署模板">{repo.deployment_template_name || <Tag>按关联表取第一个</Tag>}</Descriptions.Item>
            <Descriptions.Item label="负责人">{repo.repo_manager || '-'}</Descriptions.Item>
            <Descriptions.Item label="归属部门">{repo.repo_department || '-'}</Descriptions.Item>
            <Descriptions.Item label="描述" span={2}>{repo.repo_desc || '-'}</Descriptions.Item>
            <Descriptions.Item label="创建时间">{repo.created_at || '-'}</Descriptions.Item>
          </Descriptions>
        ) : (
          <Empty description="项目不存在或已删除" />
        )}
      </Card>

      <Card
        title={`基于本仓库创建的应用（${apps.length}）`}
        extra={hasComp('publish_app_add') && (
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreateApp}>
            新建应用
          </Button>
        )}
      >
        <Table<Application>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={apps}
          columns={appColumns as any}
          pagination={false}
          locale={{ emptyText: '这个项目下还没有应用，先新建一个' }}
        
          scroll={{ x: 'max-content' }}/>
      </Card>

      {/* 应用 新增 / 编辑 */}
      <Modal
        open={appModal.open}
        title={appModal.record ? `编辑应用：${appModal.record.c_name}` : '新建应用'}
        onCancel={() => setAppModal({ open: false })}
        onOk={() => void submitApp()}
        okText="保存"
        destroyOnHidden
      >
        <Form form={appForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="c_name" label="应用名称" rules={[{ required: true, message: '请输入应用名称' }]}>
            <Input placeholder="例如：待办服务" />
          </Form.Item>
          <Form.Item name="e_name" label="英文标识" rules={[{ required: true, message: '请输入英文标识' }]}>
            <Input placeholder="例如：todo-service" />
          </Form.Item>
          <Form.Item name="harbor_project" label="Harbor 项目" tooltip="镜像推送到哪个项目下，例如 zebraops">
            <Input placeholder="zebraops" />
          </Form.Item>
          <Form.Item name="image_name" label="镜像名称" tooltip="不含 tag，发布时按版本号打 tag">
            <Input placeholder="todo-service" />
          </Form.Item>
          <Form.Item name="listen_port" label="容器端口">
            <InputNumber style={{ width: '100%' }} min={1} max={65535} placeholder="8000" />
          </Form.Item>
          <Form.Item name="health_check_url" label="健康检查地址">
            <Input placeholder="/health" />
          </Form.Item>
          <Form.Item name="deployment_param_template_id" label="部署参数档" tooltip="留空则用项目的默认参数档">
            <Select allowClear options={paramTplOpts} placeholder="项目默认" />
          </Form.Item>
          <Form.Item name="health_check_type" label="健康检查类型" initialValue="http">
            <Select options={[{ label: 'HTTP', value: 'http' }, { label: 'TCP', value: 'tcp' }]} />
          </Form.Item>
        </Form>
      </Modal>

      {/* 部署配置 */}
      <Drawer
        open={!!cfgApp}
        width={980}
        onClose={() => setCfgApp(null)}
        title={cfgApp ? `部署配置：${cfgApp.c_name}` : '部署配置'}
        extra={hasComp('publish_app_edit') && (
          <Button
            type="primary" icon={<PlusOutlined />}
            disabled={availableEnvOpts.length === 0}
            onClick={() => {
              setCfgModal({ open: true });
              cfgForm.resetFields();
              cfgForm.setFieldsValue({ build_source: 'tag', k8s_namespace: 'default', overridePairs: [] } as any);
            }}
          >
            新增环境配置
          </Button>
        )}
      >
        <Table<ApplicationDeployment>
          rowKey="id"
          size="small"
          loading={cfgLoading}
          dataSource={cfgs}
          columns={cfgColumns as any}
          pagination={false}
          locale={{ emptyText: '这个应用还没有任何环境配置，发布前必须先配一个' }}
        
          scroll={{ x: 'max-content' }}/>
      </Drawer>

      {/* 部署配置 新增 / 编辑 */}
      <Modal
        open={cfgModal.open}
        title={cfgModal.record ? '编辑环境配置' : '新增环境配置'}
        onCancel={() => setCfgModal({ open: false })}
        onOk={() => void submitCfg()}
        okText="保存"
        destroyOnHidden
      >
        <Form form={cfgForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="environment_id" label="环境" rules={[{ required: true, message: '请选择环境' }]}>
            <Select
              options={cfgModal.record ? envOpts : availableEnvOpts}
              disabled={!!cfgModal.record}
              placeholder="选择一个环境"
            />
          </Form.Item>
          <Form.Item name="k8s_cluster_id" label="K8s 集群">
            <Select allowClear options={clusterOpts} placeholder="选择集群" />
          </Form.Item>
          <Form.Item name="k8s_namespace" label="命名空间">
            <Input placeholder="default" />
          </Form.Item>
          <Form.Item name="build_template_id" label="构建模板" tooltip="留空则用项目默认模板">
            <Select allowClear options={buildTplOpts} placeholder="项目默认" />
          </Form.Item>
          <Form.Item name="deployment_template_id" label="部署模板" tooltip="留空则用项目默认模板">
            <Select allowClear options={deployTplOpts} placeholder="项目默认" />
          </Form.Item>
          <Form.Item label="环境级参数覆盖" tooltip="只写要改的键；留空表示完全用参数档">
            <Form.List name="overridePairs">
              {(fields, { add, remove }) => (
                <>
                  {fields.map((field) => (
                    <Space key={field.key} align="baseline" style={{ marginBottom: 8 }}>
                      <Form.Item name={[field.name, 'key']} noStyle>
                        <AntInput placeholder="REPLICAS" style={{ width: 220 }} />
                      </Form.Item>
                      <Form.Item name={[field.name, 'value']} noStyle>
                        <AntInput placeholder="3" style={{ width: 180 }} />
                      </Form.Item>
                      <Button type="link" danger size="small" onClick={() => remove(field.name)}>删除</Button>
                    </Space>
                  ))}
                  <Button type="dashed" block onClick={() => add({ key: '', value: '' })}>添加一个覆盖项</Button>
                </>
              )}
            </Form.List>
          </Form.Item>
          <Form.Item name="build_source" label="发布源" initialValue="tag" extra="三选一：手选标签 / 手选分支 / 按前缀自动取最新标签">
            <Select
              options={[
                { label: 'tag（发布时选标签）', value: 'tag' },
                { label: 'branch（发布时选分支）', value: 'branch' },
                { label: 'release（按前缀自动取最新 tag）', value: 'release' },
              ]}
            />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.build_source !== cur.build_source}>
            {({ getFieldValue }) => getFieldValue('build_source') === 'release' ? (
              <Form.Item
                name="release_prefix"
                label="tag 前缀"
                rules={[{ required: true, message: '先填前缀，例如 v1.' }]}
                extra="发布时会自动挑「以此前缀开头、版本号最大」的标签，不用每次手选"
              >
                <Input placeholder="例如 v1. 或 release-" />
              </Form.Item>
            ) : null}
          </Form.Item>
          <Form.Item name="health_check_all_pods" label="全量 Pod 健康检查" initialValue={false}>
            <Select options={[{ label: '否（只探一个 Pod）', value: false }, { label: '是', value: true }]} />
          </Form.Item>
          <Form.Item name="auto_rollback_on_failure" label="失败自动回滚" initialValue={false}>
            <Select options={[{ label: '否', value: false }, { label: '是', value: true }]} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
