import { useEffect, useRef, useState } from 'react';
import { ModalForm, ProFormText, ProFormTextArea, ProFormSelect, type ActionType, type ProColumns, ProFormDependency, ProForm } from '@ant-design/pro-components';
import CodeEditor from '@/components/CodeEditor';
import CodeDiff from '@/components/CodeDiff';
import ProTable from '@/components/ZProTable';
import { Button, Tag, message, Drawer, Modal, Space, Popconfirm, Select, Typography, Alert, Spin, Segmented } from 'antd';
import CountdownButton from '@/components/CountdownButton';
import PreflightCard from '@/components/PreflightCard';
import { isHandledError } from '@/service/request';
import { useAuthStore } from '@/store/auth';
import {
  PlusOutlined, EditOutlined, DeleteOutlined, HistoryOutlined, LinkOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import * as api from '@/service/api/publish/deploy-template';
import type { DeployTemplate, DeployTemplateRepo } from '@/service/api/publish/deploy-template';
import { fetchRepos } from '@/service/api/publish/repos';
import { fetchLanguages } from '@/service/api/publish/language';
import { fetchApplications } from '@/service/api/publish/applications';
import { fetchEnvironments } from '@/service/api/publish/environment';
import { previewDeploy } from '@/service/api/publish/deploy-task';
import usePageSize, { antdPagination } from '../../../hooks/usePageSize';
import ProTableTitle from '../../../components/ProTableTitle';

const STATUS_COLORS: Record<string, string> = { active: 'success', inactive: 'default' };

interface DeployTemplateHistoryItem {
  id: number;
  template_id?: number;
  deployment_template_id?: number;
  modifier?: string;
  change_reason?: string;
  version?: string;
  created_at?: string;
  // 历史里存了整份内容，回滚就是把它写回去
  content?: string;
  display_name?: string;
  description?: string;
}

export default function PublishTemplatesDeployment() {
  const currentUserName = useAuthStore((st) => st.userInfo?.userName ?? '');

  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  // 渲染预览：看模板在真实参数下渲染成什么（改模板前必看）
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewAppId, setPreviewAppId] = useState<number | undefined>();
  const [previewEnvId, setPreviewEnvId] = useState<number | undefined>();
  const [previewAppOpts, setPreviewAppOpts] = useState<{ label: string; value: number }[]>([]);
  const [previewEnvOpts, setPreviewEnvOpts] = useState<{ label: string; value: number }[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<{ manifest?: string; unresolved?: string[]; warnings?: string[] } | null>(null);
  const actionRef = useRef<ActionType>(null);
  const [editRecord, setEditRecord] = useState<DeployTemplate | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [languageOptions, setLanguageOptions] = useState<{ label: string; value: string }[]>([]);

  // 历史抽屉
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTpl, setHistoryTpl] = useState<DeployTemplate | null>(null);
  const [historyList, setHistoryList] = useState<DeployTemplateHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [viewingHistory, setViewingHistory] = useState<DeployTemplateHistoryItem | null>(null);
  // 历史弹窗的两种看法：和当前版本对比（默认）/ 只看这一版
  const [histMode, setHistMode] = useState<'diff' | 'single'>('diff');

  // 关联仓库抽屉
  const [reposOpen, setReposOpen] = useState(false);
  const [reposTpl, setReposTpl] = useState<DeployTemplate | null>(null);
  const [linkedRepos, setLinkedRepos] = useState<DeployTemplateRepo[]>([]);
  const [linkedLoading, setLinkedLoading] = useState(false);
  const [associateOpen, setAssociateOpen] = useState(false);
  const [associateRepoId, setAssociateRepoId] = useState<number | undefined>();
  const [allRepos, setAllRepos] = useState<{ label: string; value: number }[]>([]);

  useEffect(() => {
    fetchRepos({ size: 200 }).then((res) => {
      setAllRepos(((res as any)?.records ?? []).map((e: any) => ({
        label: `${e.c_name} (${e.e_name})`, value: e.id,
      })));
    }).catch(() => {});
    fetchLanguages({ size: 200 }).then((res) => {
      setLanguageOptions(((res as any)?.records ?? []).map((e: any) => ({
        label: e.display_name || e.name,
        value: e.name,
      })));
    }).catch(() => {});
  }, []);

  const languageEnum = languageOptions.reduce((acc, o) => {
    acc[o.value] = { text: o.label };
    return acc;
  }, {} as Record<string, { text: string }>);

  const loadHistory = async (tpl: DeployTemplate) => {
    setHistoryLoading(true);
    try {
      const list = await api.fetchDeployTemplateHistory(tpl.id);
      const records = (list as any)?.records ?? (Array.isArray(list) ? list : []);
      setHistoryList(records);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '获取历史失败');
      setHistoryList([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const loadLinkedRepos = async (tpl: DeployTemplate) => {
    setLinkedLoading(true);
    try {
      const list = await api.fetchReposByDeployTemplate(tpl.id);
      setLinkedRepos(Array.isArray(list) ? list : []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '获取关联仓库失败');
      setLinkedRepos([]);
    } finally {
      setLinkedLoading(false);
    }
  };

  const handleAssociate = async () => {
    if (!reposTpl || !associateRepoId) {
      message.warning('请选择仓库');
      return;
    }
    try {
      await api.associateDeployTemplateRepo(reposTpl.id, associateRepoId);
      message.success('关联成功');
      setAssociateOpen(false);
      setAssociateRepoId(undefined);
      await loadLinkedRepos(reposTpl);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '关联失败');
    }
  };

  const columns: ProColumns<DeployTemplate>[] = [
    { title: '模板名称', dataIndex: 'name' },
    { title: '显示名称', dataIndex: 'display_name', search: false },
    {
      title: '类型', dataIndex: 'template_type', width: 110,
      valueType: 'select',
      valueEnum: { k8s: { text: 'K8S' }, helm: { text: 'HELM' }, docker: { text: 'DOCKER' } },
      render: (_, row) => row.template_type ? <Tag>{String(row.template_type).toUpperCase()}</Tag> : '-'
    },
    { title: '版本', dataIndex: 'version', width: 80, search: false },
    {
      title: '状态', dataIndex: 'status', width: 90,
      valueType: 'select',
      valueEnum: { active: { text: '激活' }, inactive: { text: '停用' } },
      render: (_, row) => row.status ? <Tag color={STATUS_COLORS[String(row.status)] ?? 'default'}>{String(row.status)}</Tag> : '-'
    },
    { title: '描述', dataIndex: 'description', ellipsis: true, search: false },
    { title: '创建人', dataIndex: 'creator', width: 110, search: false },
    { title: '修改人', dataIndex: 'updater', width: 110, search: false },
    {
      title: t('common.actions', { defaultValue: '操作' }),
      key: 'actions', valueType: 'option', fixed: 'right', width: 280,
      render: (_, row) => [
        <Button
          key="repos" type="link" size="small" icon={<LinkOutlined />}
          onClick={() => { setReposTpl(row); setReposOpen(true); loadLinkedRepos(row); }}
        >仓库</Button>,
        <Button
          key="history" type="link" size="small" icon={<HistoryOutlined />}
          onClick={() => { setHistoryTpl(row); setHistoryOpen(true); loadHistory(row); }}
        >历史</Button>,
        <Button
          key="edit" type="link" size="small" icon={<EditOutlined />}
          onClick={() => { setEditRecord(row); setModalOpen(true); }}
        >{t('common.edit', { defaultValue: '编辑' })}</Button>,
        <CountdownButton
          key="del" icon={<DeleteOutlined />}
          text={t('common.delete', { defaultValue: '删除' })}
          onConfirm={async () => {
            await api.deleteDeployTemplate(row.id);
            message.success('删除成功');
            actionRef.current?.reload();
          }}
        />
      ]
    }
  ];

  // 回滚：把这一版的内容重新写回模板（会产生一条新的历史，不丢任何一版）
  const rollbackTo = async (row: DeployTemplateHistoryItem) => {
    if (!historyTpl?.id) return;
    try {
      await api.updateDeployTemplate(historyTpl.id, {
        content: row.content ?? '',
        display_name: row.display_name ?? historyTpl.display_name,
        description: row.description ?? historyTpl.description,
        version: row.version ?? historyTpl.version,
        change_reason: `回滚到历史版本 #${row.id}`,
      } as any);
      message.success('已回滚到该版本');
      setHistoryOpen(false);
      actionRef.current?.reload();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '回滚失败');
    }
  };

  const historyColumns: ProColumns<DeployTemplateHistoryItem>[] = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '修改人', dataIndex: 'modifier', width: 120 },
    { title: '版本', dataIndex: 'version', width: 100 },
    { title: '修改原因', dataIndex: 'change_reason', width: 160, ellipsis: true },
    {
      // 以前只能看到「谁改的、什么时候改的」，看不到改成了什么
      title: '内容', dataIndex: 'content', width: 110, ellipsis: true,
      render: (_: unknown, row: DeployTemplateHistoryItem) => {
        const text = row.content ?? '';
        const kinds = ['Deployment', 'Service', 'HorizontalPodAutoscaler'];
        const has = kinds.filter((k) => text.includes(`kind: ${k}`)).map((k) => k === 'HorizontalPodAutoscaler' ? 'HPA' : k);
        return (
          <Space size={4}>
            <Button size="small" type="link" onClick={() => setViewingHistory(row)}>查看</Button>
            <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>{has.join('/') || '空'}</span>
          </Space>
        );
      },
    },
    { title: '修改时间', dataIndex: 'created_at', valueType: 'dateTime', width: 170 },
    {
      title: '操作', key: 'actions', valueType: 'option', fixed: 'right', width: 140,
      render: (_, row) => [
        <Popconfirm
          key="rollback"
          title={`回滚到 #${row.id}？`}
          description="会用这一版的内容覆盖当前模板，并留下一条新的历史记录"
          onConfirm={() => void rollbackTo(row)}
        >
          <Button type="link" size="small" icon={<HistoryOutlined />}>回滚</Button>
        </Popconfirm>,
      ],
    },
  ];

  const linkedRepoColumns: ProColumns<DeployTemplateRepo>[] = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '中文名称', dataIndex: 'c_name' },
    { title: '英文名称', dataIndex: 'e_name' },
    {
      title: '部署平台', dataIndex: 'platform', width: 90,
      render: (val) => val ? <Tag>{String(val).toUpperCase()}</Tag> : '-'
    },
    {
      title: '语言', dataIndex: 'repo_language', width: 100,
      valueType: 'select', valueEnum: languageEnum,
    },
    {
      title: '操作', key: 'actions', valueType: 'option', fixed: 'right', width: 110,
      render: (_, row) => [
        <CountdownButton
          key="del" icon={<DeleteOutlined />} text="取消关联"
          onConfirm={async () => {
            if (!reposTpl) return;
            try {
              await api.disassociateDeployTemplateRepo(reposTpl.id, row.id);
              message.success('已取消关联');
              await loadLinkedRepos(reposTpl);
            } catch (e: any) {
              if (!isHandledError(e)) message.error(e?.message || '操作失败');
            }
          }}
        />
      ]
    }
  ];

  return (
    <>
      <ProTable<DeployTemplate>
        rowKey="id" actionRef={actionRef} columns={columns}
        rowSelection={{ selectedRowKeys, onChange: keys => setSelectedRowKeys(keys) }}
        tableAlertOptionRender={() => (
          <Popconfirm
            title={`确认删除选中的 ${selectedRowKeys.length} 条记录？`}
            onConfirm={async () => {
              try {
                await Promise.all(selectedRowKeys.map(id => api.deleteDeployTemplate(id as number)));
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
            if (params.template_type) query.template_type = params.template_type;
            if (params.status) query.status = params.status;
            const res = await api.fetchDeployTemplates(query);
            return { data: (res as any)?.records ?? [], success: true, total: (res as any)?.total ?? 0 };
          } catch { return { data: [], success: false, total: 0 }; }
        }}
        headerTitle={<ProTableTitle en="Deployment Templates">{t('route.publish_templates_deployment', { defaultValue: '部署模板' })}</ProTableTitle>}
        toolBarRender={() => [
          <Button
            key="preview" icon={<LinkOutlined />}
            onClick={async () => {
              setPreviewOpen(true);
              if (previewAppOpts.length === 0) {
                const res: any = await fetchApplications({ size: 200 }).catch(() => null);
                setPreviewAppOpts((res?.records ?? []).map((a: any) => ({ label: `${a.c_name}（${a.e_name}）`, value: a.id })));
              }
              if (previewEnvOpts.length === 0) {
                const res: any = await fetchEnvironments({ size: 100 }).catch(() => null);
                setPreviewEnvOpts((res?.records ?? []).map((e: any) => ({ label: e.name, value: e.id })));
              }
            }}
          >
            渲染预览
          </Button>,
          <Button key="add" type="primary" icon={<PlusOutlined />} onClick={() => { setEditRecord(null); setModalOpen(true); }}>
            {t('common.add', { defaultValue: '新增' })}
          </Button>
        ]}
        search={{ labelWidth: 80 }} scroll={{ x: 'max-content' }} pagination={antdPagination(pageSize)}
      />

      <ModalForm<Partial<DeployTemplate>>
        key={editRecord?.id ?? 'new'}
        title={editRecord ? '编辑部署模板' : '新增部署模板'}
        open={modalOpen} onOpenChange={setModalOpen}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '' }}
        initialValues={{
          ...(editRecord ?? {}),
          creator: editRecord?.creator ?? currentUserName,
          updater: editRecord?.updater ?? '',
        }}
        onFinish={async (values) => {
          try {
            if (editRecord?.id) await api.updateDeployTemplate(editRecord.id, values as any);
            else await api.createDeployTemplate(values as any);
            message.success('保存成功');
            actionRef.current?.reload();
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error('保存失败');
            return false;
          }
        }}
      >
        <ProFormText name="name" label="模板名称" rules={[{ required: true }]} placeholder="请输入模板名称" />
        <ProFormText name="display_name" label="显示名称" placeholder="请输入显示名称" />
        <ProFormSelect
          name="template_type" label="模板类型" placeholder="请选择模板类型"
          options={[
            { label: 'K8s YAML', value: 'k8s' },
            { label: 'Helm Chart', value: 'helm' },
            { label: 'Docker Compose', value: 'docker' },
          ]}
        />
        <ProFormText name="version" label="版本" placeholder="1.0" width="md"
          tooltip="仅用于区分同名模板，不影响部署行为" />
        <ProFormSelect
          name="status" label="状态" placeholder="请选择状态"
          options={[{ label: '激活', value: 'active' }, { label: '停用', value: 'inactive' }]}
          initialValue="active"
        />
        <ProForm.Item name="content" label="模板内容 (YAML/JSON)"
                       tooltip="保存时后端会做一次语法校验">
          <CodeEditor language="yaml" height={320} title="编辑部署模板"
                      placeholder={'apiVersion: apps/v1\nkind: Deployment\n# 支持占位符与条件段'} />
        </ProForm.Item>
        <ProFormText name="description" label="描述" placeholder="请输入描述" />
        {/* 创建人/修改人由服务端按登录身份写入，页面上只看不改 */}
        <ProForm.Group>
          <ProFormText
            name="creator" label="创建人" width="md" disabled
            placeholder="保存后自动记录为当前登录用户"
            initialValue={editRecord?.creator ?? currentUserName}
          />
          <ProFormText
            name="updater" label="修改人" width="md" disabled
            placeholder="保存后自动记录为当前登录用户"
            initialValue={editRecord?.updater ?? ''}
          />
        </ProForm.Group>
        <ProFormDependency name={['name', 'display_name', 'version', 'content']}>
          {(v) => (
            <PreflightCard
              rows={[
                { label: '模板名称', ok: Boolean(v.name), value: v.name },
                { label: '显示名称', ok: true, blocking: false, value: v.display_name || '未填写，列表里显示名称' },
                { label: '版本', ok: true, blocking: false, value: v.version || '未标注' },
                {
                  label: '模板内容',
                  ok: Boolean((v.content || '').trim()),
                  value: (v.content || '').trim() ? `${(v.content || '').trim().length} 字符` : undefined,
                },
              ]}
            />
          )}
        </ProFormDependency>
      </ModalForm>

      {/* 历史抽屉 */}
      <Drawer
        title={`修改历史 — ${historyTpl?.name ?? ''}`}
        placement="right" width={900}
        open={historyOpen} onClose={() => setHistoryOpen(false)}
        destroyOnClose
      >
        <ProTable<DeployTemplateHistoryItem>
          rowKey="id" search={false} columns={historyColumns}
          dataSource={historyList} loading={historyLoading}
          pagination={antdPagination(pageSize)} options={false}
        />
      </Drawer>

      {/* 历史版本内容（只读） */}
      <Modal
        open={!!viewingHistory}
        title={`历史内容 #${viewingHistory?.id ?? ''} — ${viewingHistory?.modifier || '未知'} · ${viewingHistory?.created_at || ''}`}
        onCancel={() => setViewingHistory(null)}
        footer={[
          <Button key="close" onClick={() => setViewingHistory(null)}>关闭</Button>,
          <Popconfirm
            key="rb"
            title={`回滚到 #${viewingHistory?.id ?? ''}？`}
            description="会用这一版覆盖当前模板，并留下一条新历史"
            onConfirm={() => { const row = viewingHistory; setViewingHistory(null); if (row) void rollbackTo(row); }}
          >
            <Button type="primary" icon={<HistoryOutlined />}>回滚到这一版</Button>
          </Popconfirm>,
        ]}
        width={860}
        destroyOnClose
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
          <Segmented
            size="small"
            value={histMode}
            onChange={(v: string | number) => setHistMode(v as 'diff' | 'single')}
            options={[{ label: '和历史对比', value: 'diff' }, { label: '只看这一版', value: 'single' }]}
          />
        </div>
        {histMode === 'diff' ? (
          <CodeDiff
            oldValue={viewingHistory?.content || ''}
            newValue={historyTpl?.content || ''}
            language="yaml"
            height={460}
            oldLabel={`历史 #${viewingHistory?.id ?? ''}`}
            newLabel="当前模板"
          />
        ) : (
          <CodeEditor
            value={viewingHistory?.content || '(这一版没有内容快照)'}
            language="yaml"
            height={460}
            readOnly
            title={`历史版本 #${viewingHistory?.id ?? ''}`}
          />
        )}
      </Modal>

      {/* 关联仓库抽屉 */}
      <Drawer
        title={`关联仓库 — ${reposTpl?.name ?? ''}`}
        placement="right" width={900}
        open={reposOpen} onClose={() => setReposOpen(false)}
        destroyOnClose
        extra={
          <Space>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setAssociateOpen(true)}>
              关联仓库
            </Button>
          </Space>
        }
      >
        <ProTable<DeployTemplateRepo>
          rowKey="id" search={false} columns={linkedRepoColumns}
          dataSource={linkedRepos} loading={linkedLoading}
          pagination={antdPagination(pageSize)} options={false}
          scroll={{ x: 'max-content' }}
        />
      </Drawer>

      {/* 选择仓库进行关联 */}
      <Modal
        title="选择关联仓库"
        open={associateOpen}
        onCancel={() => { setAssociateOpen(false); setAssociateRepoId(undefined); }}
        onOk={handleAssociate} okText="确认关联"
        destroyOnClose
      >
        <ProFormSelect
          label="仓库" name="repoId" options={allRepos}
          showSearch
          fieldProps={{
            optionFilterProp: 'label',
            value: associateRepoId,
            onChange: (v) => setAssociateRepoId(v as number),
          }}
        />
      </Modal>
      {/* 渲染预览：选应用 + 环境，看这套模板的真实渲染结果 */}
      <Modal
        title="渲染预览（不碰集群）"
        open={previewOpen}
        width={900}
        onCancel={() => setPreviewOpen(false)}
        footer={<Button onClick={() => setPreviewOpen(false)}>关闭</Button>}
        destroyOnClose
      >
        <Space style={{ marginBottom: 12 }} wrap>
          <Select
            style={{ width: 260 }} placeholder="选择应用" showSearch optionFilterProp="label"
            value={previewAppId} options={previewAppOpts}
            onChange={(v) => setPreviewAppId(v)}
          />
          <Select
            style={{ width: 180 }} placeholder="选择环境"
            value={previewEnvId} options={previewEnvOpts}
            onChange={(v) => setPreviewEnvId(v)}
          />
          <Button
            type="primary" loading={previewLoading}
            disabled={!previewAppId || !previewEnvId}
            onClick={async () => {
              setPreviewLoading(true);
              try {
                const res: any = await previewDeploy({ project_id: previewAppId as number, env_id: previewEnvId as number });
                setPreviewData(res?.data ?? res);
              } catch (e: any) {
                if (!isHandledError(e)) message.error(e?.message || '预览失败');
              } finally {
                setPreviewLoading(false);
              }
            }}
          >
            生成预览
          </Button>
        </Space>

        <Spin spinning={previewLoading}>
          {previewData?.unresolved?.length ? (
            <Alert
              type="error" showIcon style={{ marginBottom: 8 }}
              message={`有 ${previewData.unresolved.length} 个占位符没有值：${previewData.unresolved.join(', ')}`}
              description="发布会原样留下 {{X}}，K8s 会拒绝。请检查项目/应用的参数模板，或环境级覆盖。"
            />
          ) : null}
          {previewData?.warnings?.length ? (
            <Alert type="warning" showIcon style={{ marginBottom: 8 }} message={previewData.warnings.join('；')} />
          ) : null}
          {previewData?.manifest ? (
            <Typography.Paragraph>
              <pre style={{ maxHeight: 480, overflow: 'auto', background: '#0b1021', color: '#d6e2ff', padding: 12, borderRadius: 6, fontSize: 12 }}>
                {previewData.manifest}
              </pre>
            </Typography.Paragraph>
          ) : (
            <Typography.Text type="secondary">选好应用和环境后点「生成预览」</Typography.Text>
          )}
        </Spin>
      </Modal>

    </>
  );
}
