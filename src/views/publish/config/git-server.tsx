import { useRef, useState } from 'react';
import { ModalForm, ProFormText, ProFormTextArea, ProFormSelect, ProFormRadio, ProFormSwitch, ProForm, type ActionType, type ProColumns } from '@ant-design/pro-components';
import ProTable from '@/components/ZProTable';
import { Button, message, Tag, Space, Typography, Alert, Modal } from 'antd';
import CountdownButton from '@/components/CountdownButton';
import { isHandledError } from '@/service/request';
import { usePermission } from '@/hooks/usePermission';
import { PlusOutlined, EditOutlined, DeleteOutlined, ApiOutlined, SyncOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import * as api from '@/service/api/publish/git-server';
import { SUPPORTED_GIT_PLATFORMS } from '@/service/api/publish/git-server';
import type { GitServer } from '@/service/api/publish/git-server';
import { fmtTime } from '@/utils/time';
import usePageSize, { antdPagination } from '../../../hooks/usePageSize';
import ProTableTitle from '../../../components/ProTableTitle';

const PLATFORM_LABEL: Record<string, string> = {
  gitlab: 'GitLab',
  github: 'GitHub',
  gitee: 'Gitee',
  gitea: 'Gitea',
  other: '其它（兼容 Git 的 HTTP 接口）',
};

const PLATFORM_PLACEHOLDER: Record<string, string> = {
  gitlab: 'https://gitlab.example.com（不用带 /api/v4）',
  github: 'https://api.github.com（留空按官方地址）',
  gitee: 'https://gitee.com/api/v5（留空按官方地址）',
  gitea: 'https://gitea.example.com',
  other: 'https://git.example.com/api',
};

export default function PublishConfigGitServer() {
  const { hasComp } = usePermission();
  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const actionRef = useRef<ActionType>(null);
  const [editRecord, setEditRecord] = useState<GitServer | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [draftResult, setDraftResult] = useState<api.GitProbeResult | null>(null);
  const [draftTesting, setDraftTesting] = useState(false);
  const [syncingId, setSyncingId] = useState<number | null>(null);

  /** 列表行上的「测试连接」：用库里已保存的配置，结果同时写回该行 */
  const handleTest = async (row: GitServer) => {
    setTestingId(row.id ?? null);
    try {
      const res = await api.testGitServer(row.id!);
      if (res.ok) message.success(res.message);
      else message.error(res.message);
      actionRef.current?.reload();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '测试失败');
    } finally {
      setTestingId(null);
    }
  };

  /** 同步仓库：把这个站点下的项目拉进「项目管理 → 项目列表」 */
  const handleSync = async (row: GitServer) => {
    setSyncingId(row.id ?? null);
    try {
      const res = await api.syncGitServerRepos(row.id!);
      const lines = [
        `拉取 ${res.fetched} 个站点项目`,
        `新增 ${res.created} 个`,
        `更新 ${res.updated} 个`,
      ];
      if (res.skipped) lines.push(`跳过 ${res.skipped} 个`);
      Modal.success({
        title: '同步完成',
        width: 560,
        // 同步完最自然的下一个动作就是去看结果，直接给个跳转
        okText: '去项目列表',
        cancelText: '留在此页',
        okCancel: true,
        onOk: () => navigate('/publish/repos'),
        onCancel: () => undefined,
        content: (
          <div>
            <div>{lines.join('，')}</div>
            {res.details?.length ? (
              <div style={{ marginTop: 8, maxHeight: 220, overflow: 'auto' }}>
                {res.details.map((d, i) => (
                  <div key={i}><Typography.Text type="secondary" style={{ fontSize: 12 }}>{d}</Typography.Text></div>
                ))}
              </div>
            ) : (
              <div style={{ marginTop: 8 }}><Typography.Text type="secondary" style={{ fontSize: 12 }}>
                到「项目管理 → 项目列表」查看
              </Typography.Text></div>
            )}
          </div>
        ),
      });
      actionRef.current?.reload();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '同步失败');
    } finally {
      setSyncingId(null);
    }
  };

  const columns: ProColumns<GitServer>[] = [
    { title: '名称', dataIndex: 'name', width: 180 },
    {
      title: '形态', dataIndex: 'deploy_type', width: 90, search: false,
      render: (_, row) => (
        row.deploy_type === 'local'
          ? <Tag color="blue">本地</Tag>
          : <Tag color="green">云上</Tag>
      ),
    },
    {
      title: '平台', dataIndex: 'platform', width: 100, search: false,
      render: (_, row) => PLATFORM_LABEL[row.platform] ?? row.platform,
    },
    { title: 'API 地址', dataIndex: 'api_url', ellipsis: true },
    {
      title: '凭证', dataIndex: 'has_token', width: 100, search: false,
      render: (_, row) => (
        <Space size={4}>
          {row.has_token ? <Tag color="green">已配置</Tag> : <Tag>未配置</Tag>}
          {row.insecure_skip_verify ? <Tag color="orange">跳过校验</Tag> : null}
        </Space>
      ),
    },
    {
      title: '最近测试', dataIndex: 'last_test_at', width: 240, search: false,
      render: (_, row) => {
        if (!row.last_test_at || String(row.last_test_at).startsWith('0001')) {
          return <Typography.Text type="secondary">未测试</Typography.Text>;
        }
        return (
          <Space size={6} wrap>
            {row.last_test_ok
              ? <Tag color="green">通过</Tag>
              : <Tag color="red">失败</Tag>}
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {fmtTime(row.last_test_at)}
            </Typography.Text>
            {!row.last_test_ok && row.last_test_msg ? (
              <Typography.Text type="danger" style={{ fontSize: 12 }} ellipsis={{ tooltip: row.last_test_msg }}>
                {row.last_test_msg}
              </Typography.Text>
            ) : null}
          </Space>
        );
      },
    },
    { title: '描述', dataIndex: 'description', search: false, ellipsis: true },
    {
      title: t('common.actions', { defaultValue: '操作' }), key: 'actions', valueType: 'option',
      // 四个动作平铺：测试连接 / 同步仓库 / 编辑 / 删除。
      // 平铺就要给足宽度，否则按钮会溢出单元格被滚动容器裁掉（小屏看不到最后一个）。
      fixed: 'right', width: 360,
      render: (_, row) => [
        hasComp('infra_git_test') && <Button
          key="test" type="link" size="small" icon={<ApiOutlined />}
          loading={testingId === row.id}
          onClick={() => handleTest(row)}
        >测试连接</Button>,
        hasComp('infra_git_sync') && <Button
          key="sync" type="link" size="small" icon={<SyncOutlined />}
          loading={syncingId === row.id}
          disabled={!SUPPORTED_GIT_PLATFORMS.includes(row.platform)}
          title={SUPPORTED_GIT_PLATFORMS.includes(row.platform)
            ? '把这个站点下的项目同步到项目列表'
            : '该平台暂不支持同步（支持 GitLab / GitHub / Gitee / Gitea）'}
          onClick={() => {
            // 同步会往「项目管理 → 项目列表」写数据（新建/更新），属于有副作用的操作，
            // 加一次确认，并说清楚它不会删任何东西
            Modal.confirm({
              title: `从「${row.name}」同步仓库？`,
              content: (
                <div style={{ lineHeight: 1.8 }}>
                  将读取该站点的仓库列表，<b>新建</b>尚未导入的项目、<b>更新</b>已存在项目的地址与分支信息。
                  <br />
                  不会删除任何已有项目。
                </div>
              ),
              okText: '开始同步',
              cancelText: '取消',
              onOk: async () => {
                await handleSync(row);
              },
            });
          }}
        >同步仓库</Button>,
        hasComp('infra_git_edit') && <Button
          key="edit" type="link" size="small" icon={<EditOutlined />}
          onClick={() => { setDraftResult(null); setEditRecord(row); setModalOpen(true); }}
        >{t('common.edit', { defaultValue: '编辑' })}</Button>,
        hasComp('infra_git_delete') && <CountdownButton
          key="del"
          icon={<DeleteOutlined />}
          text={t('common.delete', { defaultValue: '删除' })}
          onConfirm={async () => {
            await api.deleteGitServer(row.id!);
            message.success('删除成功');
            actionRef.current?.reload();
          }}
        />,
      ],
    },
  ];

  return (
    <>
      <ProTable<GitServer>
        rowKey="id" actionRef={actionRef} columns={columns}
        scroll={{ x: 1500 }}
        search={{ labelWidth: 'auto' }}
        headerTitle={<ProTableTitle en="CODE REPOSITORIES">{t('route.publish_config_git', { defaultValue: '代码仓库' })}</ProTableTitle>}
        toolBarRender={() => [
          hasComp('infra_git_add') && <Button
            key="add" type="primary" icon={<PlusOutlined />}
            onClick={() => { setDraftResult(null); setEditRecord(null); setModalOpen(true); }}
          >新增</Button>,
        ]}
        request={async (params) => {
          try {
            const query: Record<string, unknown> = {
              page: params.current ?? 1,
              current: params.current ?? 1,
              size: params.pageSize ?? 20,
            };
            if (params.name) query.keyword = params.name;
            const res = await api.fetchGitServers(query);
            return { data: res?.records ?? [], total: res?.total ?? 0, success: true };
          } catch {
            return { data: [], total: 0, success: false };
          }
        }}
        pagination={{ ...antdPagination(pageSize), showSizeChanger: true }}
      />

      <ModalForm<GitServer>
        // key 必须跟着记录变：ModalForm 的 initialValues 只在挂载时生效，
        // 不给 key 的话先点「新增」再点「编辑」，表单里还是上一次的值（描述回显不出来）
        key={editRecord?.id ?? 'new'}
        title={editRecord ? `编辑代码仓库 · ${editRecord.name}` : '新增代码仓库'}
        open={modalOpen}
        initialValues={editRecord ?? { deploy_type: 'cloud', platform: 'gitlab', default_branch: 'main' }}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '', width: 720 }}
        onOpenChange={(v) => { setModalOpen(v); if (!v) setDraftResult(null); }}
        onFinish={async (values) => {
          try {
            if (editRecord?.id) {
              await api.updateGitServer(editRecord.id, values);
              message.success('保存成功');
            } else {
              await api.createGitServer(values);
              message.success('创建成功');
            }
            actionRef.current?.reload();
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error(e?.message || '保存失败');
            return false;
          }
        }}
        submitter={{
          // 测试连接放左边：它不改数据，和「确定」不是同级动作，挤在一起容易误点
          render: (props, dom) => [
            <Button
              key="draft-test"
              icon={<ApiOutlined />}
              loading={draftTesting}
              onClick={async () => {
                const values = props.form?.getFieldsValue?.() as GitServer;
                if (!values?.api_url && values?.platform === 'other') {
                  message.warning('先填 API 地址');
                  return;
                }
                setDraftTesting(true);
                try {
                  const res = await api.testGitServerDraft({ ...values, id: editRecord?.id });
                  setDraftResult(res);
                } catch (e: any) {
                  if (!isHandledError(e)) message.error(e?.message || '测试失败');
                } finally {
                  setDraftTesting(false);
                }
              }}
            >测试连接</Button>,
            ...dom,
          ],
        }}
      >
        <ProForm.Group>
          <ProFormText name="name" label="名称" width="md" rules={[{ required: true }]}
            placeholder="公司 GitLab / GitHub" />
          <ProFormRadio.Group
            name="deploy_type" label="形态" width="md"
            options={[{ label: '本地（自建/内网）', value: 'local' }, { label: '云上（公网 SaaS）', value: 'cloud' }]}
            tooltip="本地常用于自建 GitLab，可能需要跳过自签证书校验；云上填官方地址即可"
          />
        </ProForm.Group>
        <ProFormSelect
          name="platform" label="平台" width="md" rules={[{ required: true }]}
          options={Object.entries(PLATFORM_LABEL).map(([value, label]) => ({ value, label }))}
          tooltip="决定用哪个接口做连通性测试"
        />
        <ProFormText
          name="api_url" label="API 地址"
          placeholder={PLATFORM_PLACEHOLDER.gitlab}
          tooltip="本地填站点根地址（如 https://gitlab.example.com），云上多数留空即可"
        />
        <ProFormText name="web_url" label="网页地址" placeholder="https://gitlab.example.com"
          tooltip="点进去看仓库时用，可留空" />
        <ProForm.Group>
          <ProFormText
            name="username" label="账号" width="md" placeholder="可留空"
            // 关掉浏览器自动填充：同一个域名下存着平台登录口令，
            // Chrome 会把 admin/口令自动填进这两个框，看着像我们存了假数据
            fieldProps={{ autoComplete: 'off' }}
          />
          <ProFormText.Password
            name="token" label="访问令牌" width="md"
            placeholder={editRecord?.has_token ? '已配置，留空表示不修改' : 'PRIVATE-TOKEN / PAT（glpat-… 或 ghp_…）'}
            tooltip="读取后一律打码；编辑时留空不会清掉已存的令牌。这里是 Git 站点的令牌，不是本平台的登录口令"
            fieldProps={{ autoComplete: 'new-password' }}
          />
        </ProForm.Group>
        <ProForm.Group>
          <ProFormText name="default_branch" label="默认分支" width="md" placeholder="main" />
          <ProFormSwitch
            name="insecure_skip_verify" label="跳过证书校验" width="md"
            tooltip="自建站点用自签证书时才打开；云上不要开"
          />
        </ProForm.Group>
        <ProFormTextArea name="description" label="描述" fieldProps={{ rows: 2 }} />

        {draftResult ? (
          <Alert
            style={{ marginTop: 4 }}
            type={draftResult.ok ? 'success' : 'error'}
            showIcon
            message={draftResult.ok ? '连通性测试通过' : '连通性测试失败'}
            description={
              <span style={{ fontSize: 12 }}>
                {draftResult.message}（{draftResult.api_url}，{draftResult.latency_ms}ms）
              </span>
            }
          />
        ) : null}
      </ModalForm>
    </>
  );
}
