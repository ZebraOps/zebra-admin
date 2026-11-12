import { useEffect, useMemo, useRef, useState } from 'react';
import { ModalForm, ProFormText, ProFormSelect, ProFormTreeSelect, ProFormDependency, ProForm, type ActionType, type ProColumns } from '@ant-design/pro-components';
import ProTable from '@/components/ZProTable';
import { Button, Tag, message, Drawer, Space, Modal, Popconfirm, Alert } from 'antd';
import CountdownButton from '@/components/CountdownButton';
import GitProjectImport from '@/components/GitProjectImport';
import PreflightCard from '@/components/PreflightCard';
import { isHandledError } from '@/service/request';
import { usePermission } from '@/hooks/usePermission';
import {
  PlusOutlined, EditOutlined, DeleteOutlined, LinkOutlined, SyncOutlined,
} from '@ant-design/icons';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import * as api from '@/service/api/publish/repos';
import type { Repo, RepoTemplate } from '@/service/api/publish/repos';
import {
  fetchBuildTemplates, associateBuildTemplateRepo, disassociateBuildTemplateRepo,
} from '@/service/api/publish/build-template';
import { fetchLanguages } from '@/service/api/publish/language';
import { fetchOrgTree } from '@/service/api/rbac/org';
import type { OrgNode } from '@/service/api/rbac/org';
import usePageSize, { antdPagination } from '../../hooks/usePageSize';
import ProTableTitle from '../../components/ProTableTitle';
import UserSelect, { useUserName } from '@/components/UserSelect';

export default function PublishProjects() {
  const { hasComp } = usePermission();
  // 从代码仓库导入（选站点 → 搜项目 → 勾选）
  const [importOpen, setImportOpen] = useState(false);
  // 新增仓库：先选代码仓库 → 选项目 → 自动带出地址等字段（别再让人手敲）
  const formRef = useRef<any>(undefined);
  const [gitServers, setGitServers] = useState<import('@/service/api/publish/git-server').GitServer[]>([]);
  // 「仓库来源」筛选用：要包含没配令牌的站点（例如公司内网 GitLab），否则历史项目筛不出来
  const [allGitServers, setAllGitServers] = useState<import('@/service/api/publish/git-server').GitServer[]>([]);
  const [projectServerId, setProjectServerId] = useState<number | undefined>(undefined);
  const [projectOptions, setProjectOptions] = useState<{ label: string; value: string }[]>([]);
  const [projectLoading, setProjectLoading] = useState(false);

  useEffect(() => {
    void import('@/service/api/publish/git-server').then((m) =>
      m.fetchGitServers({}).then((res) => {
        const all = res?.records ?? [];
        setAllGitServers(all);
        // 新增表单只列有令牌的站点（没令牌挑不出项目）
        setGitServers(all.filter((x) => x.has_token));
      }).catch(() => { setAllGitServers([]); setGitServers([]); }),
    );
  }, []);

  // 「仓库来源」下拉：全部站点 + 手工新增（git_server_id=0）
  const sourceEnum = useMemo(() => {
    const e: Record<string, { text: string }> = {};
    allGitServers.forEach((g) => { if (g.id) e[String(g.id)] = { text: g.name }; });
    e['0'] = { text: '手工新增' };
    return e;
  }, [allGitServers]);

  const SERVER_PLATFORM_COLOR: Record<string, string> = {
    gitlab: '#fc6d26', github: '#57606a', gitee: '#c71d23', gitea: '#609926',
  };

  const loadProjects = (serverId?: number, search = '') => {
    if (!serverId) {
      setProjectOptions([]);
      return;
    }
    setProjectLoading(true);
    void import('@/service/api/publish/git-server').then((m) =>
      m.fetchGitProjects(serverId, { page: 1, size: 20, search })
        .then((res) => setProjectOptions((res?.records ?? []).map((r) => ({
          label: `${r.name}（${r.full_path}）`,
          value: r.full_path,
        }))))
        .catch(() => setProjectOptions([]))
        .finally(() => setProjectLoading(false)),
    );
  };

  const applyProject = (serverId?: number, path?: string) => {
    if (!serverId || !path) return;
    void import('@/service/api/publish/git-server').then((m) =>
      m.fetchGitProject(serverId, path).then((d) => {
        formRef.current?.setFieldsValue?.({
          c_name: d.name || d.e_name,
          e_name: d.e_name || d.name,
          repo_url: d.http_url,
          repo_ssh_url: d.ssh_url,
          repo_desc: d.description,
          repo_language: d.language || undefined,
          git_server_id: serverId,
          external_path: d.full_path,
          external_id: d.external_id,
          default_branch: d.default_branch,
        });
      }).catch(() => { /* 取不到就让用户自己填 */ }),
    );
  };
  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  const actionRef = useRef<ActionType>(null);

  // 从发布任务页点「应用」会带 ?repo_id=N 新开这个页面：定位到那一行并高亮，
  // 否则用户落地后还要自己在一堆项目里找。
  const [searchParams, setSearchParams] = useSearchParams();
  const focusRepoId = Number(searchParams.get('repo_id') ?? '') || undefined;
  const [focusName, setFocusName] = useState<string>('');
  const [editRecord, setEditRecord] = useState<Repo | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  // 关联模板抽屉
  const [tmplDrawerOpen, setTmplDrawerOpen] = useState(false);
  const [tmplRepo, setTmplRepo] = useState<Repo | null>(null);
  const [tmplList, setTmplList] = useState<RepoTemplate[]>([]);
  const [tmplLoading, setTmplLoading] = useState(false);
  const [allBuildTemplates, setAllBuildTemplates] = useState<{ label: string; value: number }[]>([]);
  const [associateModalOpen, setAssociateModalOpen] = useState(false);
  const [associateTplId, setAssociateTplId] = useState<number | undefined>();

  useEffect(() => {
    if (!focusRepoId) { setFocusName(''); return; }
    api.fetchRepos({ size: 200 })
      .then((res: any) => {
        const list: Repo[] = Array.isArray(res) ? res : (res?.records ?? []);
        const hit = list.find((r) => r.id === focusRepoId);
        setFocusName(hit ? `${hit.c_name}（${hit.e_name}）` : '');
      })
      .catch(() => setFocusName(''));
  }, [focusRepoId]);

  const [languageOptions, setLanguageOptions] = useState<{ label: string; value: string }[]>([]);
  const [orgTreeData, setOrgTreeData] = useState<OrgNode[]>([]);
  // 归属部门过滤的可选值（组织树 + 库里实际值）
  const [deptValues, setDeptValues] = useState<{ name: string; count: number }[]>([]);

  function toDeptTreeSelectData(nodes: OrgNode[]): any[] {
    return nodes.map(n => ({
      title: n.org_name,
      value: n.org_name,
      children: n.children?.length ? toDeptTreeSelectData(n.children) : undefined,
    }));
  }

  useEffect(() => {
    fetchBuildTemplates({ size: 200 }).then((res) => {
      setAllBuildTemplates(((res as any)?.records ?? []).map((e: any) => ({
        label: `${e.name}${e.language ? ` (${e.language})` : ''}`,
        value: e.id,
      })));
    }).catch(() => {});
    fetchLanguages({ size: 200 }).then((res) => {
      setLanguageOptions(((res as any)?.records ?? []).map((e: any) => ({
        label: e.display_name || e.name,
        value: e.name,
      })));
    }).catch(() => {});
    fetchOrgTree().then((res) => {
      const data = Array.isArray(res) ? res : (res as any)?.data ?? [];
      setOrgTreeData(data);
    }).catch(() => {});
    // 组织过滤的候选值：组织树里的部门名 + 项目里实际出现过的值（历史数据可能是手填的）
    api.fetchDepartments().then((list) => {
      const rows = ((list as any)?.data ?? list ?? []) as { name: string; count: number }[];
      setDeptValues(rows.filter((r) => r && r.name));
    }).catch(() => {});
  }, []);

  // 组织过滤选项：只列「真的有项目」的部门，并带条数。
  // 早期版本把整棵组织树都塞进下拉，选「斑马科技」这种父级部门一个项目都查不到——
  // 因为 repos.repo_department 存的是自由文本（库里实际是「Python组」），两者不是同一份数据。
  // 组织树只在库里一条值都没有时才兜底。
  const deptOptions = useMemo(() => {
    if (deptValues.length) {
      return deptValues.map((d) => ({ label: `${d.name}（${d.count}）`, value: d.name }));
    }
    const names: string[] = [];
    const walk = (nodes: OrgNode[]) => nodes.forEach((n) => {
      if (n.org_name) names.push(n.org_name);
      if (n.children?.length) walk(n.children);
    });
    walk(orgTreeData || []);
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
      .map((v) => ({ label: v, value: v }));
  }, [orgTreeData, deptValues]);

  const languageEnum = languageOptions.reduce((acc, o) => {
    acc[o.value] = { text: o.label };
    return acc;
  }, {} as Record<string, { text: string }>);

  const loadRepoTemplates = async (repo: Repo) => {
    setTmplLoading(true);
    try {
      const list = await api.fetchRepoTemplates(repo.id);
      setTmplList(Array.isArray(list) ? list : []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '获取关联模板失败');
      setTmplList([]);
    } finally {
      setTmplLoading(false);
    }
  };

  const handleViewTemplates = async (row: Repo) => {
    setTmplRepo(row);
    setTmplDrawerOpen(true);
    await loadRepoTemplates(row);
  };

  const handleAssociate = async () => {
    if (!tmplRepo || !associateTplId) {
      message.warning('请选择要关联的模板');
      return;
    }
    try {
      await associateBuildTemplateRepo(associateTplId, tmplRepo.id);
      message.success('关联成功');
      setAssociateModalOpen(false);
      setAssociateTplId(undefined);
      await loadRepoTemplates(tmplRepo);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '关联失败');
    }
  };

  // 负责人存的是 username，表格里显示成「昵称（username）」
  const renderUserName = useUserName();

  const columns: ProColumns<Repo>[] = [
    {
      title: '归属部门', dataIndex: 'repo_department', hideInTable: true,
      valueType: 'select',
      fieldProps: { options: deptOptions, showSearch: true, allowClear: true, placeholder: '按组织过滤' },
    },
    {
      title: '项目名称', dataIndex: 'c_name', width: 220,
      render: (_, row) => (
        <Space size={4}>
          <a onClick={() => window.open(`/publish/projects/${row.id}`, '_blank')}>{row.c_name}</a>
          <Tag>{row.e_name}</Tag>
        </Space>
      ),
    },
    { title: '仓库地址', dataIndex: 'repo_url', ellipsis: true, search: false },
    {
      title: '开发语言', dataIndex: 'repo_language', width: 100,
      valueType: 'select', valueEnum: languageEnum,
    },
    {
      title: '应用数', dataIndex: 'app_count', width: 100, search: false,
      render: (_v, row) => (
        <a onClick={() => window.open(`/publish/projects/${row.id}`, '_blank')}>
          {Number(row.app_count ?? 0)} 个
        </a>
      ),
    },
    { title: '创建时间', dataIndex: 'created_at', valueType: 'dateTime', width: 160, search: false },
    {
      title: t('common.actions', { defaultValue: '操作' }),
      key: 'actions', valueType: 'option', fixed: 'right', width: 200,
      render: (_, row) => [
        hasComp('publish_app_edit') && <Button
          key="edit" type="link" size="small" icon={<EditOutlined />}
          onClick={() => { setEditRecord(row); setModalOpen(true); }}
        >{t('common.edit', { defaultValue: '编辑' })}</Button>,
        <Button
          key="detail" type="link" size="small" icon={<LinkOutlined />}
          onClick={() => window.open(`/publish/projects/${row.id}`, '_blank')}
        >详情</Button>,
        hasComp('publish_app_delete') && <CountdownButton
          key="del" icon={<DeleteOutlined />}
          text={t('common.delete', { defaultValue: '删除' })}
          onConfirm={async () => {
            try {
              await api.deleteRepo(row.id);
              message.success('删除成功');
              actionRef.current?.reload();
            } catch (e: any) {
              if (!isHandledError(e)) message.error(e?.message || '删除失败');
            }
          }}
        />
      ]
    }
  ];

  const tmplColumns: ProColumns<RepoTemplate>[] = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '模板名称', dataIndex: 'name' },
    { title: '语言', dataIndex: 'language', width: 100 },
    { title: '创建人', dataIndex: 'creator', width: 100 },
    { title: '创建时间', dataIndex: 'created_at', valueType: 'dateTime', width: 170 },
    {
      title: '操作', key: 'actions', valueType: 'option', fixed: 'right', width: 110,
      render: (_, row) => [
        <CountdownButton
          key="del" icon={<DeleteOutlined />} text="取消关联"
          onConfirm={async () => {
            if (!tmplRepo) return;
            try {
              await disassociateBuildTemplateRepo(row.id, tmplRepo.id);
              message.success('已取消关联');
              await loadRepoTemplates(tmplRepo);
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
      {focusRepoId ? (
        <Alert
          type="info" showIcon style={{ marginBottom: 12 }}
          message={focusName ? `已定位到项目：${focusName}` : `已定位到项目 #${focusRepoId}`}
          action={
            <Button size="small" type="link" onClick={() => setSearchParams({})}>取消定位</Button>
          }
        />
      ) : null}
      <ProTable<Repo>
        rowKey="id" actionRef={actionRef} columns={columns}
        rowClassName={(row) => (row.id === focusRepoId ? 'zb-row-focus' : '')}
        rowSelection={{ selectedRowKeys, onChange: keys => setSelectedRowKeys(keys) }}
        tableAlertOptionRender={() => (
          <Popconfirm
            title={`确认删除选中的 ${selectedRowKeys.length} 条记录？`}
            onConfirm={async () => {
              try {
                await Promise.all(selectedRowKeys.map(id => api.deleteRepo(id as number)));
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
            if (params.c_name) query.c_name = params.c_name;
            if (params.e_name) query.e_name = params.e_name;
            if (params.repo_language) query.language = params.repo_language;
            if (params.repo_manager) query.repo_manager = params.repo_manager;
            if (params.repo_department) query.repo_department = params.repo_department;
            // git_server_id=0 是「手工新增」，是有效筛选值，不能当空值丢掉
            if (params.git_server_id !== undefined && params.git_server_id !== null && params.git_server_id !== '') {
              query.git_server_id = params.git_server_id;
            }
            const res = await api.fetchRepos(query);
            return { data: (res as any)?.records ?? [], success: true, total: (res as any)?.total ?? 0 };
          } catch { return { data: [], success: false, total: 0 }; }
        }}
        headerTitle={<ProTableTitle en="Projects">{t('route.publish_projects', { defaultValue: '项目列表' })}</ProTableTitle>}
        toolBarRender={() => [
          hasComp('publish_app_sync') && <Button key="import" icon={<SyncOutlined />} onClick={() => setImportOpen(true)}>
            从代码仓库导入
          </Button>,
          hasComp('publish_app_add') && <Button key="add" icon={<PlusOutlined />} onClick={() => { setEditRecord(null); setModalOpen(true); }}>
            手工新增
          </Button>
        ]}
        search={{ labelWidth: 80 }} scroll={{ x: 'max-content' }} pagination={antdPagination(pageSize)}
      />

      <GitProjectImport
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => actionRef.current?.reload()}
      />

      <ModalForm<Partial<Repo>>
        key={editRecord?.id ?? 'new'}
        formRef={formRef}
        title={editRecord ? '编辑仓库' : '新增仓库'}
        open={modalOpen} onOpenChange={setModalOpen}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '' }}
        initialValues={editRecord ?? {}}
        onFinish={async (values) => {
          try {
            if (editRecord?.id) await api.updateRepo(editRecord.id, values);
            else await api.createRepo(values as any);
            message.success('保存成功');
            actionRef.current?.reload();
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error('保存失败');
            return false;
          }
        }}
      >
        {!editRecord ? (
          <ProForm.Group>
            <ProFormSelect
              name="git_server_id" label="代码仓库" width="md"
              options={gitServers.map((g) => ({ label: g.name, value: g.id as number }))}
              showSearch fieldProps={{ optionFilterProp: 'label' }}
              placeholder="先选一个 Git 站点"
              tooltip="只列已配令牌的站点；选完站点才能挑项目"
              onChange={(v) => { setProjectServerId(v as number); loadProjects(v as number); }}
            />
            <ProFormSelect
              name="external_path" label="项目" width="md"
              options={projectOptions}
              showSearch
              placeholder={projectServerId ? '选一个项目（可搜）' : '先选代码仓库'}
              disabled={!projectServerId}
              fieldProps={{
                loading: projectLoading,
                filterOption: false,
                onSearch: (text: string) => loadProjects(projectServerId, text),
                onFocus: () => { if (projectServerId && projectOptions.length === 0) loadProjects(projectServerId); },
              }}
              tooltip="默认展示 20 个，输入关键字搜索；选中后自动填好地址、描述、语言"
              onChange={(v) => applyProject(projectServerId, v as string)}
            />
          </ProForm.Group>
        ) : null}
        <ProForm.Group>
          <ProFormText name="c_name" label="中文名称" rules={[{ required: true }]} placeholder="请输入中文名称" width="md" />
          <ProFormText name="e_name" label="英文名称" rules={[{ required: true }]} placeholder="请输入英文名称" width="md"
            tooltip="用于生成任务名与镜像前缀，创建后改动会影响已有流水线" />
        </ProForm.Group>
        <ProFormText name="repo_url" label="仓库 HTTP 地址" placeholder="https://github.com/org/repo.git"
          tooltip="平台按这个地址拉代码；填错会导致构建阶段 clone 失败" />
        <ProFormText name="repo_ssh_url" label="仓库 SSH 地址" placeholder="git@github.com:org/repo.git"
          tooltip="私有仓库走 SSH 时需要，且要先把公钥加到代码托管平台" />
        <ProForm.Group>
          <ProFormSelect
            name="platform" label="部署平台" width="md"
            options={[{ label: 'K8s', value: 'k8s' }, { label: 'Linux', value: 'linux' }]}
            initialValue="k8s"
            tooltip="决定部署时生成 k8s 资源还是走 Linux 主机脚本"
          />
          <ProFormSelect name="repo_language" label="开发语言" options={languageOptions} showSearch width="md"
            placeholder="请选择开发语言" fieldProps={{ optionFilterProp: 'label' }}
            tooltip="决定默认构建模板用哪种编译方式" />
        </ProForm.Group>
        <UserSelect
          name="repo_manager" label="负责人" width="md" placeholder="从用户里选择负责人"
          tooltip="存的是登录名；改昵称不影响已保存的值"
        />
        <ProFormTreeSelect
          name="repo_department" label="归属部门"
          fieldProps={{
            treeData: toDeptTreeSelectData(orgTreeData),
            allowClear: true,
            placeholder: '请选择部门',
            treeDefaultExpandAll: true,
            showSearch: true,
            treeNodeFilterProp: 'title',
          }}
        />
        <ProFormText name="repo_desc" label="描述" placeholder="请输入描述" />
        <ProFormDependency name={['c_name', 'e_name', 'repo_url', 'repo_ssh_url', 'repo_language', 'platform', 'repo_manager']}>
          {(v) => (
            <PreflightCard
              rows={[
                { label: '中文名称', ok: Boolean(v.c_name), value: v.c_name },
                { label: '英文名称', ok: Boolean(v.e_name), value: v.e_name },
                { label: '拉取地址', ok: Boolean(v.repo_url || v.repo_ssh_url), value: v.repo_url || v.repo_ssh_url },
                { label: '部署平台', ok: Boolean(v.platform), value: v.platform === 'k8s' ? 'K8s' : v.platform === 'linux' ? 'Linux 主机' : undefined },
                { label: '开发语言', ok: Boolean(v.repo_language), value: languageOptions.find((o) => o.value === v.repo_language)?.label },
                {
                  label: '负责人 / 部门',
                  ok: true,
                  blocking: false,
                  value: v.repo_manager ? `${renderUserName(v.repo_manager)}${v.repo_department ? ` · ${v.repo_department}` : ''}` : '未指定，出问题不好找人',
                },
              ]}
            />
          )}
        </ProFormDependency>
      </ModalForm>

      {/* 关联模板抽屉 */}
      <Drawer
        title={`关联构建模板 — ${tmplRepo?.c_name ?? ''}`}
        placement="right" width={900}
        open={tmplDrawerOpen}
        onClose={() => setTmplDrawerOpen(false)}
        destroyOnClose
        extra={
          <Space>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setAssociateModalOpen(true)}>
              关联模板
            </Button>
          </Space>
        }
      >
        <ProTable<RepoTemplate>
          rowKey="id" search={false} columns={tmplColumns}
          dataSource={tmplList} loading={tmplLoading}
          pagination={antdPagination(pageSize)} options={false}
          scroll={{ x: 'max-content' }}
        />
      </Drawer>

      {/* 选择模板进行关联 */}
      <Modal
        title="选择构建模板"
        open={associateModalOpen}
        onCancel={() => { setAssociateModalOpen(false); setAssociateTplId(undefined); }}
        onOk={handleAssociate} okText="确认关联"
        destroyOnClose
      >
        <ProFormSelect
          label="构建模板" name="tplId" options={allBuildTemplates}
          showSearch fieldProps={{ optionFilterProp: 'label', value: associateTplId, onChange: (v) => setAssociateTplId(v as number) }}
        />
      </Modal>
    </>
  );
}
