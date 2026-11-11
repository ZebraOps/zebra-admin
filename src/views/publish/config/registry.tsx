import { useRef, useState } from 'react';
import { ModalForm, ProFormText, type ActionType, type ProColumns, ProFormDependency, ProForm } from '@ant-design/pro-components';
import ProTable from '@/components/ZProTable';
import { Button, message, Popconfirm } from 'antd';
import CountdownButton from '@/components/CountdownButton';
import PreflightCard from '@/components/PreflightCard';
import { isHandledError } from '@/service/request';
import { usePermission } from '@/hooks/usePermission';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import * as api from '@/service/api/publish/image-registry';
import type { ImageRegistry } from '@/service/api/publish/image-registry';
import usePageSize, { antdPagination } from '../../../hooks/usePageSize';
import ProTableTitle from '../../../components/ProTableTitle';

export default function PublishConfigRegistry() {
  const { hasComp } = usePermission();
  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  const actionRef = useRef<ActionType>(null);
  const [editRecord, setEditRecord] = useState<ImageRegistry | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const columns: ProColumns<ImageRegistry>[] = [
    { title: '名称', dataIndex: 'name' },
    { title: '地址', dataIndex: 'url' },
    {
      title: '凭据', dataIndex: 'has_credential', width: 90, search: false,
      render: (_: unknown, row: any) => (row?.has_credential
        ? <span style={{ color: 'var(--zb-accent)' }}>已配置</span>
        : <span style={{ color: 'var(--zb-text-3)' }}>无认证</span>),
    },
    { title: '描述', dataIndex: 'description', search: false },
    { title: t('common.actions', { defaultValue: '操作' }), key: 'actions', valueType: 'option', fixed: 'right', width: 140,
      render: (_, row) => [
        hasComp('infra_registry_edit') && <Button key="edit" type="link" size="small" icon={<EditOutlined />} onClick={() => { setEditRecord(row); setModalOpen(true); }}>{t('common.edit', { defaultValue: '编辑' })}</Button>,
        hasComp('infra_registry_delete') && <CountdownButton key="del" icon={<DeleteOutlined />} text={t('common.delete', { defaultValue: '删除' })}
          onConfirm={async () => { await api.deleteImageRegistry(row.id!); message.success('删除成功'); actionRef.current?.reload(); }}
        />
      ]
    }
  ];

  return (
    <>
      <ProTable<ImageRegistry>
        rowKey="id" actionRef={actionRef} columns={columns}
        rowSelection={{ selectedRowKeys, onChange: keys => setSelectedRowKeys(keys) }}
        tableAlertOptionRender={() => (
          <Popconfirm title={`确认删除选中的 ${selectedRowKeys.length} 条记录？`}
            onConfirm={async () => {
              try {
                await Promise.all(selectedRowKeys.map(id => api.deleteImageRegistry(id as number)));
                message.success(`已删除 ${selectedRowKeys.length} 条`);
                setSelectedRowKeys([]); actionRef.current?.reload();
              } catch (e: any) { if (!isHandledError(e)) message.error('批量删除失败'); }
            }}>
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
            if (params.url) query.url = params.url;
            const res = await api.fetchImageRegistries(query);
            return { data: (res as any)?.records ?? [], success: true, total: (res as any)?.total ?? 0 };
          } catch { return { data: [], success: false, total: 0 }; }
        }}
        headerTitle={<ProTableTitle en="Image Registries">{t('route.publish_config_registry', { defaultValue: '镜像仓库' })}</ProTableTitle>}
        toolBarRender={() => [hasComp('infra_registry_add') && <Button key="add" type="primary" icon={<PlusOutlined />} onClick={() => { setEditRecord(null); setModalOpen(true); }}>{t('common.add', { defaultValue: '新增' })}</Button>]}
        search={{ labelWidth: 80 }} scroll={{ x: 'max-content' }} pagination={antdPagination(pageSize)}
      />
      <ModalForm<Partial<ImageRegistry>>
        key={editRecord?.id ?? 'new'}
        title={editRecord ? '编辑镜像仓库' : '新增镜像仓库'}
        open={modalOpen} onOpenChange={setModalOpen}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '' }} initialValues={editRecord ?? {}}
        onFinish={async (values) => {
          try {
            if (editRecord?.id) await api.updateImageRegistry(editRecord.id, values as any); else await api.createImageRegistry(values as any);
            message.success('保存成功'); actionRef.current?.reload(); return true;
          } catch (e: any) { if (!isHandledError(e)) message.error('保存失败'); return false; }
        }}
      >
        <ProFormText name="name" label="名称" rules={[{ required: true }]} placeholder="请输入仓库名称" />
        <ProFormText name="url" label="仓库地址" rules={[{ required: true }]} placeholder="请输入仓库地址"
          tooltip="不带协议头也可以，例如 harbor.example.com/library" />
        <ProFormText
          name="push_url" label="构建推送地址"
          tooltip="Jenkins 里 docker push 用的地址（本地常用 localhost:5000）；留空则与仓库地址相同"
          placeholder="例如 localhost:5000"
        />
        <ProFormText
          name="pull_url" label="集群拉取地址"
          tooltip="集群里 Pod 拉镜像用的地址。推送地址常是宿主机 IP/网关域名，Pod 可能解析不了；留空则与仓库地址相同"
          placeholder="例如 zebra-registry:5000"
        />
        <ProFormText name="username" label="用户名" placeholder="请输入用户名" />
        <ProFormText.Password name="password" label="密码" tooltip="仅存储、不回显；留空表示不修改" placeholder="留空表示不修改" />
        <ProFormText name="description" label="描述" placeholder="请输入描述" />
        <ProFormDependency name={['name', 'url', 'username', 'password']}>
          {(v) => (
            <PreflightCard
              rows={[
                { label: '仓库名称', ok: Boolean(v.name), value: v.name },
                { label: '仓库地址', ok: Boolean(v.url), value: v.url },
                {
                  label: '推送凭据',
                  ok: Boolean(v.username && v.password),
                  blocking: false,
                  value: v.username && v.password ? `${v.username} / 已填写密码` : '未填写，推送私有镜像会失败',
                },
              ]}
            />
          )}
        </ProFormDependency>
      </ModalForm>
    </>
  );
}
