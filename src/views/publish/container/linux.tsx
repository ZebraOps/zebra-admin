import { useEffect, useRef, useState } from 'react';
import {ProTable, ModalForm, ProFormText, ProFormDigit, ProFormSelect, ProFormTextArea, ProFormSwitch, type ActionType, type ProColumns, ProFormDependency, ProForm} from '@ant-design/pro-components';
import { Button, Tag, message, Drawer, Tooltip, Space, Modal, Input, Popconfirm, Switch } from 'antd';
import CountdownButton from '@/components/CountdownButton';
import PreflightCard from '@/components/PreflightCard';
import { isHandledError } from '@/service/request';
import { usePermission } from '@/hooks/usePermission';
import {
  PlusOutlined, EditOutlined, DeleteOutlined,
  ApiOutlined, ContainerOutlined, ReloadOutlined, CodeOutlined, DashboardOutlined, ThunderboltOutlined, PlayCircleOutlined, PauseCircleOutlined,
  DesktopOutlined, FileTextOutlined, ExpandOutlined, CompressOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import * as api from '@/service/api/publish/linux-machine';
import type { LinuxMachine, DockerContainer } from '@/service/api/publish/linux-machine';
import usePageSize, { antdPagination } from '../../../hooks/usePageSize';
import ProTableTitle from '../../../components/ProTableTitle';
import NodeTerminal from './NodeTerminal';
import { HostMetricsDrawer, BatchCommandModal } from './HostInfra';
import useCapabilities from '@/hooks/useCapabilities';
import LogViewerBox from '@/components/LogViewerBox';
import { appendLogDedup } from '@/utils/logAppend';

export default function PublishContainerLinux() {
  const { hasComp } = usePermission();
  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  const actionRef = useRef<ActionType>(null);
  const [editRecord, setEditRecord] = useState<LinuxMachine | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [authType, setAuthType] = useState<string>('password');
  const [testingId, setTestingId] = useState<number | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  // 容器抽屉状态
  const can = useCapabilities();
  const [metricsOpen, setMetricsOpen] = useState(false);
  const [metricsMachine, setMetricsMachine] = useState<LinuxMachine | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerHost, setDrawerHost] = useState<LinuxMachine | null>(null);
  const [containers, setContainers] = useState<DockerContainer[]>([]);
  const [containersLoading, setContainersLoading] = useState(false);

  // exec 命令
  const [execTarget, setExecTarget] = useState<{ host: LinuxMachine; container: DockerContainer } | null>(null);
  const [execCommand, setExecCommand] = useState<string>('');
  const [execOutput, setExecOutput] = useState<string>('');
  const [execLoading, setExecLoading] = useState(false);

  // 终端（节点 SSH / 容器 docker exec）
  const [termOpen, setTermOpen] = useState(false);
  const [termPath, setTermPath] = useState<string | undefined>();
  const [termTitle, setTermTitle] = useState('');
  const [termMachineId, setTermMachineId] = useState<number | undefined>();
  const [termContainer, setTermContainer] = useState<string | undefined>();

  // 容器日志
  const [logOpen, setLogOpen] = useState(false);
  const [logTitle, setLogTitle] = useState('');
  const [logText, setLogText] = useState('');
  const [logLoading, setLogLoading] = useState(false);
  const [logFollow, setLogFollow] = useState(false);
  const [logFull, setLogFull] = useState(false);
  const logSinceRef = useRef<number>(0);
  const logHostRef = useRef<{ host: LinuxMachine; container: DockerContainer } | null>(null);

  const loadContainers = async (host: LinuxMachine) => {
    setContainersLoading(true);
    try {
      const list = await api.listLinuxContainers(host.id);
      setContainers(Array.isArray(list) ? list : []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '获取容器列表失败');
      setContainers([]);
    } finally {
      setContainersLoading(false);
    }
  };

  const handleViewContainers = async (row: LinuxMachine) => {
    setDrawerHost(row);
    setDrawerOpen(true);
    await loadContainers(row);
  };

  // 打开/刷新/跟随都走它：首次 tail 500，之后按 since 只取增量
  const loadContainerLogs = async (
    host: LinuxMachine,
    container: DockerContainer,
    mode: 'init' | 'refresh' | 'follow'
  ) => {
    setLogLoading(mode !== 'follow');
    try {
      const res = await api.fetchContainerLogs(host.id, container.id, {
        tail: 500,
        since: mode === 'follow' ? logSinceRef.current : 0,
      });
      const content = (res as any)?.content || '';
      if (mode === 'follow') {
        if (content.trim()) setLogText((prev) => appendLogDedup(prev, content));
      } else {
        setLogText(content);
      }
      logSinceRef.current = (res as any)?.since || Math.floor(Date.now() / 1000);
    } catch (e: any) {
      if (mode !== 'follow') setLogText(`读取失败：${e?.message || '未知错误'}`);
    } finally {
      if (mode !== 'follow') setLogLoading(false);
    }
  };

  // 跟随最新：只拉 since 之后的增量，避免每 2 秒重传整段日志
  useEffect(() => {
    if (!logOpen || !logFollow) return;
    const timer = setInterval(() => {
      const ctx = logHostRef.current;
      if (ctx) void loadContainerLogs(ctx.host, ctx.container, 'follow');
    }, 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logOpen, logFollow]);

  const handleTestConnection = async (row: LinuxMachine) => {
    setTestingId(row.id);
    try {
      const res = await api.testLinuxConnection(row.id);
      message.success((res as any)?.message || 'SSH 连接成功');
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || 'SSH 连接失败');
    } finally {
      setTestingId(null);
    }
  };

  const handleRunCommand = async () => {
    if (!execTarget || !execCommand.trim()) {
      message.warning('请输入要执行的命令');
      return;
    }
    setExecLoading(true);
    try {
      const res = await api.execContainerCommand(execTarget.host.id, execTarget.container.id, execCommand);
      setExecOutput((res as any)?.output ?? '');
      if ((res as any)?.error) message.warning(String((res as any).error));
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '命令执行失败');
    } finally {
      setExecLoading(false);
    }
  };

  const columns: ProColumns<LinuxMachine>[] = [
    { title: '主机名称', dataIndex: 'name' },
    { title: 'IP 地址', dataIndex: 'host', width: 140 },
    { title: '端口', dataIndex: 'port', width: 70, search: false },
    { title: '用户名', dataIndex: 'username', width: 100, search: false },
    {
      title: '认证方式', dataIndex: 'auth_type', width: 100, search: false,
      render: (val) => val ? <Tag>{String(val) === 'key' ? 'SSH 密钥' : '密码'}</Tag> : '-'
    },
    {
      title: '状态', dataIndex: 'is_active', width: 90,
      valueType: 'select',
      valueEnum: { 'true': { text: '活跃' }, 'false': { text: '停用' } },
      render: (_, row) => <Tag color={row.is_active ? 'success' : 'default'}>{row.is_active ? '活跃' : '停用'}</Tag>
    },
    { title: '描述', dataIndex: 'description', ellipsis: true, search: false },
    {
      title: '凭据', dataIndex: 'has_credential', width: 90, search: false,
      render: (_: unknown, row: any) => (row?.has_credential
        ? <span style={{ color: 'var(--zb-accent)' }}>已配置</span>
        : <span style={{ color: 'var(--zb-text-3)' }}>未配置</span>),
    },
    {
      title: t('common.actions', { defaultValue: '操作' }),
      key: 'actions', valueType: 'option', fixed: 'right', width: 280,
      render: (_, row) => [
        hasComp('infra_linux_test') && <Tooltip key="test" title="测试 SSH 连接">
          <Button
            type="link" size="small" icon={<ApiOutlined />}
            loading={testingId === row.id}
            onClick={() => handleTestConnection(row)}
          >测试</Button>
        </Tooltip>,
        <Button
          key="containers" type="link" size="small" icon={<ContainerOutlined />}
          onClick={() => handleViewContainers(row)}
        >容器</Button>,
        <Tooltip title="主机指标">
          hasComp('infra_linux_metrics') && <Button
            key="metrics" type="link" size="small" icon={<DashboardOutlined />}
            onClick={() => { setMetricsMachine(row); setMetricsOpen(true); }}
          >监控</Button>
        </Tooltip>,
        can['node.terminal'] ? (
        <Tooltip title="SSH 交互终端">
          <Button
            key="terminal" type="link" size="small" icon={<CodeOutlined />}
            onClick={() => {
              setTermPath(`/cicd/api/linux-machines/${row.id}/terminal`);
              setTermTitle(`${row.name}（${row.username}@${row.host}）`);
              setTermMachineId(row.id);
              setTermContainer(undefined);
              setTermOpen(true);
            }}
          />
        </Tooltip>
        ) : null,
        hasComp('infra_linux_edit') && <Button
          key="edit" type="link" size="small" icon={<EditOutlined />}
          onClick={() => { setEditRecord(row); setAuthType(row.auth_type || 'password'); setModalOpen(true); }}
        >{t('common.edit', { defaultValue: '编辑' })}</Button>,
        hasComp('infra_linux_delete') && <CountdownButton
          key="del" icon={<DeleteOutlined />}
          text={t('common.delete', { defaultValue: '删除' })}
          onConfirm={async () => {
            await api.deleteLinuxMachine(row.id);
            message.success('删除成功');
            actionRef.current?.reload();
          }}
        />
      ]
    }
  ];

  const containerColumns: ProColumns<DockerContainer>[] = [
    {
      title: '容器ID', dataIndex: 'id', width: 130,
      render: (val) => <span style={{ fontFamily: 'monospace' }}>{String(val ?? '').slice(0, 12)}</span>
    },
    {
      title: '名称', dataIndex: 'names',
      render: (val) => Array.isArray(val) ? val.join(', ') : String(val ?? '-')
    },
    { title: '镜像', dataIndex: 'image', ellipsis: true },
    {
      title: '状态', dataIndex: 'status', width: 200,
      render: (val) => {
        const s = String(val ?? '');
        const color = s.toLowerCase().includes('up') ? 'success' : s.toLowerCase().includes('exit') ? 'default' : 'processing';
        return <Tag color={color}>{s || '-'}</Tag>;
      }
    },
    { title: '端口', dataIndex: 'ports', ellipsis: true },
    {
      title: '操作', key: 'actions', valueType: 'option', fixed: 'right', width: 260,
      render: (_, row) => [
        can['container.action']
          ? <ContainerActionButtons host={drawerHost} container={row} onDone={() => { if (drawerHost) void loadContainers(drawerHost); }} />
          : null,
        <Button
          key="exec" type="link" size="small" icon={<CodeOutlined />}
          onClick={() => {
            if (drawerHost) {
              setExecTarget({ host: drawerHost, container: row });
              setExecCommand('ls -la');
              setExecOutput('');
            }
          }}
        >执行</Button>,
        can['container.terminal'] ? (
<Tooltip title="进入容器终端">
          <Button
            key="cterm" type="link" size="small" icon={<DesktopOutlined />}
            onClick={() => {
              if (!drawerHost) return;
              setTermPath(`/cicd/api/linux-machines/${drawerHost.id}/containers/${row.id}/terminal`);
              setTermTitle(`${drawerHost.name} / ${row.names?.join(',') || row.id}`);
              setTermMachineId(drawerHost.id);
              setTermContainer(row.id);
              setTermOpen(true);
            }}
          />
        </Tooltip>
) : null,
        <Tooltip title="查看容器日志">
          <Button
            key="clog" type="link" size="small" icon={<FileTextOutlined />}
            onClick={async () => {
              if (!drawerHost) return;
              setLogTitle(`${drawerHost.name} / ${row.names?.join(',') || row.id}`);
              setLogOpen(true);
              setLogFollow(false);
              logSinceRef.current = 0;
              logHostRef.current = { host: drawerHost, container: row };
              void loadContainerLogs(drawerHost, row, 'init');
            }}
          />
        </Tooltip>
      ]
    }
  ];

  return (
    <>
      <ProTable<LinuxMachine>
        rowKey="id" actionRef={actionRef} columns={columns}
        rowSelection={{ selectedRowKeys, onChange: keys => setSelectedRowKeys(keys) }}
        tableAlertOptionRender={() => (
          <Popconfirm
            title={`确认删除选中的 ${selectedRowKeys.length} 条记录？`}
            onConfirm={async () => {
              try {
                await Promise.all(selectedRowKeys.map(id => api.deleteLinuxMachine(id as number)));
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
            if (params.host) query.host = params.host;
            if (params.is_active !== undefined && params.is_active !== '') query.isActive = params.is_active;
            const res = await api.fetchLinuxMachines(query);
            return { data: (res as any)?.records ?? [], success: true, total: (res as any)?.total ?? 0 };
          } catch { return { data: [], success: false, total: 0 }; }
        }}
        headerTitle={<ProTableTitle en="Linux Hosts">{t('route.publish_container_linux', { defaultValue: '节点管理' })}</ProTableTitle>}
        toolBarRender={() => [
          hasComp('infra_linux_batch') && can['batch.command'] ? (
            <Button key="batch" icon={<ThunderboltOutlined />} onClick={() => setBatchOpen(true)}>批量执行</Button>
          ) : null,
          hasComp('infra_linux_add') ? <Button key="add" type="primary" icon={<PlusOutlined />} onClick={() => { setEditRecord(null); setAuthType('password'); setModalOpen(true); }}>
            {t('common.add', { defaultValue: '新增' })}
          </Button> : null
        ]}
        search={{ labelWidth: 80 }} scroll={{ x: 'max-content' }} pagination={antdPagination(pageSize)}
      />

      <ModalForm<Partial<LinuxMachine>>
        key={editRecord?.id ?? 'new'}
        title={editRecord ? '编辑 Linux 主机' : '新增 Linux 主机'}
        open={modalOpen} onOpenChange={setModalOpen}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '' }}
        initialValues={{ port: 22, auth_type: 'password', is_active: true, ...editRecord }}
        onFinish={async (values) => {
          try {
            if (editRecord?.id) await api.updateLinuxMachine(editRecord.id, values as any);
            else await api.createLinuxMachine(values as any);
            message.success('保存成功');
            actionRef.current?.reload();
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error('保存失败');
            return false;
          }
        }}
      >
        <ProFormText name="name" label="主机名称" rules={[{ required: true }]} placeholder="请输入主机名称" />
        <ProFormText name="host" label="IP 地址 / 主机名" rules={[{ required: true }]} placeholder="192.168.1.100" width="md"
          tooltip="平台从这个地址走 SSH；内网地址要先打通网络" />
        <ProFormDigit name="port" label="SSH 端口" min={1} max={65535} placeholder="22" fieldProps={{ precision: 0 }} />
        <ProFormText name="username" label="用户名" rules={[{ required: true }]} placeholder="root" width="md"
          tooltip="建议用有 sudo 权限的普通账号，不要直接用 root" />
        <ProFormSelect
          name="auth_type" label="认证方式" rules={[{ required: true }]} placeholder="请选择认证方式"
          options={[{ label: '密码', value: 'password' }, { label: 'SSH 密钥', value: 'key' }]}
          fieldProps={{ onChange: (v: string) => setAuthType(v) }}
        />
        {authType === 'password' && <ProFormText.Password name="password" label="密码" placeholder="请输入密码" />}
        {authType === 'key' && <ProFormTextArea
          name="private_key"
          label="SSH 私钥"
          tooltip="接口不再回显已保存的私钥；留空表示不修改，只有需要换钥匙时才粘贴新的"
          fieldProps={{ rows: 6, placeholder: '留空表示不修改；粘贴新私钥才会覆盖' }}
        />}
        <ProFormSwitch name="is_active" label="激活状态" tooltip="停用后不出现在部署任务的可选主机里" />
        <ProFormText name="description" label="描述" placeholder="请输入描述" />
        <ProFormDependency name={['name', 'host', 'port', 'username', 'auth_type', 'password', 'private_key', 'is_active']}>
          {(v) => (
            <PreflightCard
              rows={[
                { label: '主机名称', ok: Boolean(v.name), value: v.name },
                { label: '地址', ok: Boolean(v.host), value: v.host ? `${v.host}:${v.port || 22}` : undefined },
                { label: '登录用户', ok: Boolean(v.username), value: v.username },
                {
                  label: '认证方式',
                  ok: v.auth_type === 'key' ? (Boolean(v.private_key) || Boolean((editRecord as any)?.has_credential)) : (Boolean(v.password) || Boolean((editRecord as any)?.has_credential)),
                  value: v.auth_type === 'key'
                    ? (v.private_key ? 'SSH 私钥（已填）' : 'SSH 私钥（未填）')
                    : v.auth_type === 'password'
                      ? (v.password ? '密码（已填）' : '密码（未填）')
                      : undefined,
                },
                { label: '激活', ok: true, blocking: false, value: v.is_active === false ? '已停用' : '启用中' },
              ]}
            />
          )}
        </ProFormDependency>
      </ModalForm>

      {/* 容器列表抽屉 */}
      <Drawer
        title={`Docker 容器 — ${drawerHost?.name ?? ''}`}
        placement="right" width={1000}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        destroyOnClose
        extra={
          <Button
            icon={<ReloadOutlined />} loading={containersLoading}
            onClick={() => drawerHost && loadContainers(drawerHost)}
          >刷新</Button>
        }
      >
        <ProTable<DockerContainer>
          rowKey="id" search={false} columns={containerColumns}
          dataSource={containers} loading={containersLoading}
          pagination={antdPagination(pageSize)} options={false}
          scroll={{ x: 'max-content' }}
        />
      </Drawer>

      {/* 容器命令执行 */}
      <Modal
        title={`容器命令执行 — ${execTarget?.container?.names?.[0] ?? execTarget?.container?.id ?? ''}`}
        open={!!execTarget} width={780}
        onCancel={() => { setExecTarget(null); setExecOutput(''); }}
        footer={null} destroyOnClose
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input.TextArea
            rows={3} value={execCommand}
            onChange={(e) => setExecCommand(e.target.value)}
            placeholder="例如：ls -la /app"
          />
          <Button type="primary" icon={<CodeOutlined />} loading={execLoading} onClick={handleRunCommand}>
            执行命令
          </Button>
          <pre
            style={{
              background: '#1e1e1e', color: '#d4d4d4', padding: 12, borderRadius: 4,
              fontFamily: 'Menlo, Consolas, monospace', fontSize: 13,
              maxHeight: 360, overflow: 'auto', minHeight: 120, margin: 0,
            }}
          >{execOutput || '（暂无输出）'}</pre>
        </Space>
      </Modal>
      <NodeTerminal
        open={termOpen}
        path={termPath}
        title={termTitle}
        machineId={termMachineId}
        container={termContainer}
        onClose={() => setTermOpen(false)}
      />

      <HostMetricsDrawer
        open={metricsOpen}
        machine={metricsMachine}
        onClose={() => setMetricsOpen(false)}
      />

      <BatchCommandModal
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
      />

      <Modal
        title={
          <Space size={8}>
            <span>{`日志 · ${logTitle}`}</span>
            <Button
              type="text"
              size="small"
              icon={logFull ? <CompressOutlined /> : <ExpandOutlined />}
              onClick={() => setLogFull((v) => !v)}
              title={logFull ? '退出全屏' : '全屏展开'}
            />
          </Space>
        }
        open={logOpen}
        onCancel={() => { setLogFull(false); setLogOpen(false); }}
        footer={null}
        width={logFull ? '98%' : 980}
        style={logFull ? { top: 8, maxWidth: '98vw' } : undefined}
      >
        <Space style={{ marginBottom: 8 }}>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={logLoading}
            onClick={() => {
              const ctx = logHostRef.current;
              if (ctx) void loadContainerLogs(ctx.host, ctx.container, 'refresh');
            }}
          >
            刷新
          </Button>
          <Switch
            size="small"
            checked={logFollow}
            onChange={(v) => setLogFollow(v)}
          />
          <span style={{ color: 'var(--zb-text-2)' }}>跟随最新（每 2 秒）</span>
        </Space>
        <LogViewerBox
          text={logText}
          loading={logLoading}
          height={logFull ? 'calc(100vh - 220px)' : 520}
          autoScroll={logFollow}
        />
      </Modal>
    </>
  );
}


/** 容器启动 / 停止 / 重启：动作白名单在后端，前端只负责确认与刷新 */
function ContainerActionButtons({
  host, container, onDone,
}: { host: LinuxMachine | null; container: DockerContainer; onDone: () => void }) {
  const [loading, setLoading] = useState<string | null>(null);
  const doAction = (action: 'start' | 'stop' | 'restart', label: string) => {
    Modal.confirm({
      title: `确认${label}容器？`,
      content: `${container.names || container.id.slice(0, 12)}（${container.image}）`,
      okText: label,
      cancelText: '取消',
      onOk: async () => {
        if (!host?.id) return;
        setLoading(action);
        try {
          await api.containerAction(host.id, container.id, action);
          message.success(`${label}成功`);
          onDone();
        } catch (e: any) {
          if (!isHandledError(e)) message.error(e?.message || `${label}失败`);
        } finally {
          setLoading(null);
        }
      },
    });
  };
  return (
    <>
      <Button key="start" type="link" size="small" icon={<PlayCircleOutlined />}
        loading={loading === 'start'} onClick={() => doAction('start', '启动')}>启动</Button>
      <Button key="stop" type="link" size="small" icon={<PauseCircleOutlined />} danger
        loading={loading === 'stop'} onClick={() => doAction('stop', '停止')}>停止</Button>
      <Button key="restart" type="link" size="small" icon={<ReloadOutlined />}
        loading={loading === 'restart'} onClick={() => doAction('restart', '重启')}>重启</Button>
    </>
  );
}
