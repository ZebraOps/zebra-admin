import { useEffect, useRef, useState } from 'react';
import { ModalForm, ProFormText, ProFormTextArea, ProFormSelect, ProFormDependency, ProForm, type ActionType, type ProColumns } from '@ant-design/pro-components';
import CodeEditor from '@/components/CodeEditor';
import CodeDiff from '@/components/CodeDiff';
import ProTable from '@/components/ZProTable';
import { Button, message, Drawer, Tag, Popconfirm, Modal, Segmented } from 'antd';
import CountdownButton from '@/components/CountdownButton';
import PreflightCard from '@/components/PreflightCard';
import { isHandledError } from '@/service/request';
import { useAuthStore } from '@/store/auth';
import {
  PlusOutlined, EditOutlined, DeleteOutlined, HistoryOutlined, RollbackOutlined, EyeOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import * as api from '@/service/api/publish/build-template';
import type { BuildTemplate } from '@/service/api/publish/build-template';
import { fetchLanguages } from '@/service/api/publish/language';
import usePageSize, { antdPagination } from '../../../hooks/usePageSize';
import ProTableTitle from '../../../components/ProTableTitle';

interface TemplateHistory {
  id: number;
  template_id: number;
  modifier?: string;
  dockerfile?: string;
  pipeline?: string;
  created_at?: string;
}

export default function PublishTemplatesBuild() {
  const currentUserName = useAuthStore((st) => st.userInfo?.userName ?? '');

  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  const actionRef = useRef<ActionType>(null);
  const [editRecord, setEditRecord] = useState<BuildTemplate | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [languageOptions, setLanguageOptions] = useState<{ label: string; value: string }[]>([]);

  useEffect(() => {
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

  // 历史抽屉
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTpl, setHistoryTpl] = useState<BuildTemplate | null>(null);
  const [historyList, setHistoryList] = useState<TemplateHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  // 「查看」弹窗：和部署模板一致，可切换「对比当前 / 只看这一版」
  const [viewingHistory, setViewingHistory] = useState<TemplateHistory | null>(null);
  const [histMode, setHistMode] = useState<'diff' | 'single'>('diff');

  const loadHistory = async (tpl: BuildTemplate) => {
    setHistoryLoading(true);
    try {
      const res = await api.fetchBuildTemplateHistory(tpl.id);
      // 后端返回的是 {total, records} 分页
      const records = (res as any)?.records ?? (Array.isArray(res) ? res : []);
      setHistoryList(records);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '获取历史失败');
      setHistoryList([]);
    } finally {
      setHistoryLoading(false);
    }
  };
  // 回退到某一版：用该版本的 Dockerfile / Pipeline 覆盖当前模板（后端会再留一条历史）
  const rollbackTo = async (rec: TemplateHistory) => {
    if (!historyTpl) return;
    try {
      await api.updateBuildTemplate(historyTpl.id, {
        dockerfile: rec.dockerfile ?? '',
        pipeline: rec.pipeline ?? '',
      } as any);
      message.success(`已回退到 #${rec.id}`);
      await loadHistory(historyTpl);
      actionRef.current?.reload();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '回退失败');
    }
  };

  const columns: ProColumns<BuildTemplate>[] = [
    { title: '模板名称', dataIndex: 'name' },
    {
      title: '语言', dataIndex: 'language', width: 100,
      valueType: 'select', valueEnum: languageEnum,
    },
    { title: '创建人', dataIndex: 'creator', width: 100 },
    { title: '修改人', dataIndex: 'updater', width: 100 },
    { title: '创建时间', dataIndex: 'created_at', valueType: 'dateTime', width: 160, search: false },
    {
      title: t('common.actions', { defaultValue: '操作' }),
      key: 'actions', valueType: 'option', fixed: 'right', width: 220,
      render: (_, row) => [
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
            await api.deleteBuildTemplate(row.id);
            message.success('删除成功');
            actionRef.current?.reload();
          }}
        />
      ]
    }
  ];

  const historyColumns: ProColumns<TemplateHistory>[] = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '修改人', dataIndex: 'modifier', width: 120 },
    { title: '修改时间', dataIndex: 'created_at', valueType: 'dateTime', width: 170 },
    {
      title: 'Dockerfile', dataIndex: 'dockerfile', ellipsis: true,
      render: (val) => val ? <Tag color="blue">已变更</Tag> : <Tag>无</Tag>,
    },
    {
      title: 'Pipeline', dataIndex: 'pipeline', ellipsis: true,
      render: (val) => val ? <Tag color="purple">已变更</Tag> : <Tag>无</Tag>,
    },
    {
      title: '操作', key: 'actions', valueType: 'option', fixed: 'right', width: 140,
      render: (_: unknown, record: TemplateHistory) => [
        <Button
          key="view"
          type="link"
          size="small"
          icon={<EyeOutlined />}
          onClick={() => { setHistMode('diff'); setViewingHistory(record); }}
        >
          查看
        </Button>,
        <Popconfirm
          key="rollback"
          title={`回退到 #${record.id}？`}
          description="用这版的 Dockerfile / Pipeline 覆盖当前模板，并留下一条新历史"
          onConfirm={() => void rollbackTo(record)}
        >
          <Button type="link" size="small" icon={<RollbackOutlined />}>回退</Button>
        </Popconfirm>,
      ],
    },
  ];

  return (
    <>
      <ProTable<BuildTemplate>
        rowKey="id" actionRef={actionRef} columns={columns}
        rowSelection={{ selectedRowKeys, onChange: keys => setSelectedRowKeys(keys) }}
        tableAlertOptionRender={() => (
          <Popconfirm
            title={`确认删除选中的 ${selectedRowKeys.length} 条记录？`}
            onConfirm={async () => {
              try {
                await Promise.all(selectedRowKeys.map(id => api.deleteBuildTemplate(id as number)));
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
            if (params.language) query.language = params.language;
            if (params.creator) query.creator = params.creator;
            if (params.updater) query.updater = params.updater;
            const res = await api.fetchBuildTemplates(query);
            return { data: (res as any)?.records ?? [], success: true, total: (res as any)?.total ?? 0 };
          } catch { return { data: [], success: false, total: 0 }; }
        }}
        headerTitle={<ProTableTitle en="Build Templates">{t('route.publish_templates_build', { defaultValue: '构建模板' })}</ProTableTitle>}
        toolBarRender={() => [
          <Button key="add" type="primary" icon={<PlusOutlined />} onClick={() => { setEditRecord(null); setModalOpen(true); }}>
            {t('common.add', { defaultValue: '新增' })}
          </Button>
        ]}
        search={{ labelWidth: 80 }} scroll={{ x: 'max-content' }} pagination={antdPagination(pageSize)}
      />

      <ModalForm<Partial<BuildTemplate>>
        key={editRecord?.id ?? 'new'}
        title={editRecord ? '编辑构建模板' : '新增构建模板'}
        open={modalOpen} onOpenChange={setModalOpen}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '' }}
        initialValues={{
          ...(editRecord ?? {}),
          creator: editRecord?.creator ?? currentUserName,
        }}
        onFinish={async (values) => {
          try {
            if (editRecord?.id) await api.updateBuildTemplate(editRecord.id, values as any);
            else await api.createBuildTemplate(values as any);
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
        <ProFormSelect
          name="language" label="开发语言" rules={[{ required: true }]} placeholder="请选择开发语言"
          options={languageOptions} showSearch fieldProps={{ optionFilterProp: 'label' }}
        />
        {/* 创建人由服务端按登录身份写入（网关注入 X-User-Name），这里只显示、不改 */}
        <ProFormText
          name="creator" label="创建人" width="md" disabled
          placeholder="保存后自动记录为当前登录用户"
          tooltip="创建人不可手填：服务端按当前登录用户记录，避免写错人"
          initialValue={editRecord?.creator ?? currentUserName}
        />
        <ProForm.Item name="dockerfile" label="Dockerfile"
                       tooltip="留空则用基础镜像直接构建；填了就以这里为准">
          <CodeEditor language="dockerfile" height={220} title="编辑 Dockerfile"
                      placeholder={'FROM golang:1.25-alpine\nWORKDIR /app\nCOPY . .\nRUN go build -o main .\nCMD ["/app/main"]'} />
        </ProForm.Item>
        <ProForm.Item name="pipeline" label="Pipeline (Jenkinsfile)">
          <CodeEditor language="groovy" height={220} title="编辑 Pipeline (Jenkinsfile)"
                      placeholder={'pipeline {\n  agent any\n  stages {\n    stage("Build") { steps { sh "make build" } }\n  }\n}'} />
        </ProForm.Item>
        <ProFormDependency name={['name', 'language', 'dockerfile', 'pipeline']}>
          {(v) => (
            <PreflightCard
              rows={[
                { label: '模板名称', ok: Boolean(v.name), value: v.name },
                { label: '开发语言', ok: Boolean(v.language), value: languageOptions.find((o) => o.value === v.language)?.label },
                {
                  label: '构建内容',
                  ok: Boolean((v.dockerfile || '').trim() || (v.pipeline || '').trim()),
                  value: (v.dockerfile || '').trim() ? 'Dockerfile' : (v.pipeline || '').trim() ? 'Jenkinsfile' : undefined,
                },
                { label: 'Dockerfile', ok: true, blocking: false,
                  value: (v.dockerfile || '').trim() ? `${(v.dockerfile || '').trim().split(String.fromCharCode(10)).length} 行` : '未填写' },
                { label: 'Jenkinsfile', ok: true, blocking: false,
                  value: (v.pipeline || '').trim() ? `${(v.pipeline || '').trim().split(String.fromCharCode(10)).length} 行` : '未填写' },
              ]}
            />
          )}
        </ProFormDependency>
      </ModalForm>

      <Drawer
        title={`修改历史 — ${historyTpl?.name ?? ''}`}
        placement="right" width={900}
        open={historyOpen} onClose={() => setHistoryOpen(false)}
        destroyOnClose
      >
        <ProTable<TemplateHistory>
          rowKey="id" search={false} columns={historyColumns}
          dataSource={historyList} loading={historyLoading}
          pagination={antdPagination(pageSize)} options={false}
          expandable={{
            expandedRowRender: (record) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>Dockerfile</div>
                  <CodeDiff
                    oldValue={record.dockerfile || ''}
                    newValue={historyTpl?.dockerfile || ''}
                    language="dockerfile"
                    height={240}
                    oldLabel={`历史 #${record.id}`}
                    newLabel="当前模板"
                  />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>Pipeline</div>
                  <CodeDiff
                    oldValue={record.pipeline || ''}
                    newValue={historyTpl?.pipeline || ''}
                    language="groovy"
                    height={240}
                    oldLabel={`历史 #${record.id}`}
                    newLabel="当前模板"
                  />
                </div>
              </div>
            ),
          }}
        />
      </Drawer>

      {/* 历史版本查看：默认与当前模板对比，可切单版 */}
      <Modal
        title={`历史版本 #${viewingHistory?.id ?? ''} — ${historyTpl?.name ?? ''}`}
        open={!!viewingHistory}
        onCancel={() => setViewingHistory(null)}
        footer={null}
        width={1000}
        destroyOnClose
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
          <Segmented
            size="small"
            value={histMode}
            onChange={(v: string | number) => setHistMode(v as 'diff' | 'single')}
            options={[{ label: '和当前对比', value: 'diff' }, { label: '只看这一版', value: 'single' }]}
          />
        </div>
        <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>Dockerfile</div>
        {histMode === 'diff' ? (
          <CodeDiff
            oldValue={viewingHistory?.dockerfile || ''}
            newValue={historyTpl?.dockerfile || ''}
            language="dockerfile"
            height={280}
            oldLabel={`历史 #${viewingHistory?.id ?? ''}`}
            newLabel="当前模板"
          />
        ) : (
          <CodeEditor value={viewingHistory?.dockerfile || '(这一版没有 Dockerfile)'}
                      language="dockerfile" height={280} readOnly title="Dockerfile" />
        )}
        <div style={{ fontWeight: 600, fontSize: 12, margin: '16px 0 6px' }}>Pipeline</div>
        {histMode === 'diff' ? (
          <CodeDiff
            oldValue={viewingHistory?.pipeline || ''}
            newValue={historyTpl?.pipeline || ''}
            language="groovy"
            height={280}
            oldLabel={`历史 #${viewingHistory?.id ?? ''}`}
            newLabel="当前模板"
          />
        ) : (
          <CodeEditor value={viewingHistory?.pipeline || '(这一版没有 Pipeline)'}
                      language="groovy" height={280} readOnly title="Pipeline" />
        )}
      </Modal>
    </>
  );
}
