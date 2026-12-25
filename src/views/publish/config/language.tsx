import { useRef, useState } from 'react';
import { ModalForm, ProFormText, ProFormDigit, ProFormSelect, type ActionType, type ProColumns } from '@ant-design/pro-components';
import ProTable from '@/components/ZProTable';
import { Button, Tag, message, Popconfirm } from 'antd';
import CountdownButton from '@/components/CountdownButton';
import { isHandledError } from '@/service/request';
import { usePermission } from '@/hooks/usePermission';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import { Icon } from '@iconify/react';
import { useTranslation } from 'react-i18next';
import * as api from '@/service/api/publish/language';
import type { Language } from '@/service/api/publish/language';
import usePageSize, { antdPagination } from '../../../hooks/usePageSize';
import ProTableTitle from '../../../components/ProTableTitle';

const STATUS_COLORS: Record<string, string> = { active: 'success', inactive: 'default' };

/** 修正种子数据里常见的 Iconify 前缀拼写或语言错配（例如 Node 误填 mid:language-go） */
function resolveLangIcon(rawVal: unknown, langName?: string): string {
  const s = String(rawVal || '').trim().replace(/^mid:/i, 'mdi:');
  if (/^node/i.test(langName || '') && (!s || s === 'mdi:language-go')) {
    return 'mdi:language-nodejs';
  }
  return s;
}

/** 离线/内网环境下 Iconify CDN 不可达时仍能稳定展示语言徽章，不留空白框 */
function langMonogram(langName?: string): string {
  const n = (langName || '').trim().toLowerCase();
  if (n.startsWith('go')) return 'Go';
  if (n.startsWith('node') || n.includes('javascript')) return 'JS';
  if (n.startsWith('typescript')) return 'TS';
  if (n.startsWith('python')) return 'Py';
  if (n.startsWith('java')) return 'Jv';
  if (n.startsWith('rust')) return 'Rs';
  if (n.startsWith('php')) return 'PHP';
  if (n.startsWith('ruby')) return 'Rb';
  if (n.includes('c#') || n.includes('dotnet') || n.includes('.net')) return 'C#';
  if (n.includes('c++') || n === 'cpp') return 'C+';
  if (n === 'c') return 'C';
  if (n.startsWith('shell') || n.startsWith('bash')) return 'Sh';
  return (langName || '?').slice(0, 2).toUpperCase();
}

export default function PublishConfigLanguage() {
  const { hasComp } = usePermission();
  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  const actionRef = useRef<ActionType>(null);
  const [editRecord, setEditRecord] = useState<Language | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const columns: ProColumns<Language>[] = [
    { title: '语言名称', dataIndex: 'name' },
    { title: '显示名称', dataIndex: 'display_name', search: false },
    { title: '图标', dataIndex: 'icon', width: 190, search: false,
      render: (val, row) => {
        const iconName = resolveLangIcon(val, row.name);
        if (!iconName && !row.name) return '-';
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                position: 'relative',
                width: 24,
                height: 24,
                borderRadius: 6,
                border: '1px solid var(--zb-border)',
                background: 'var(--zb-surface2)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                fontFamily: 'var(--zb-font-mono)',
                fontSize: 10.5,
                fontWeight: 700,
                color: 'var(--zb-text-1)',
              }}
            >
              <span>{langMonogram(row.name)}</span>
              {iconName ? (
                <Icon
                  icon={iconName}
                  width={15}
                  height={15}
                  style={{
                    position: 'absolute',
                    inset: 'auto',
                    background: 'var(--zb-surface2)',
                    color: 'var(--zb-text-1)',
                  }}
                />
              ) : null}
            </span>
            <span className="zo-text-code" style={{ color: 'var(--zb-text-3)' }}>{iconName || '—'}</span>
          </span>
        );
      }
    },
    { title: '排序', dataIndex: 'sort_order', width: 70, search: false },
    {
      title: '状态', dataIndex: 'status', width: 90,
      valueType: 'select',
      valueEnum: { active: { text: '激活' }, inactive: { text: '停用' } },
      render: (_, row) => row.status ? <Tag color={STATUS_COLORS[String(row.status)] ?? 'default'}>{row.status === 'active' ? '激活' : '停用'}</Tag> : '-'
    },
    { title: '描述', dataIndex: 'description', ellipsis: true, search: false },
    { title: '创建时间', dataIndex: 'created_at', valueType: 'dateTime', width: 160, search: false },
    { title: t('common.actions', { defaultValue: '操作' }), key: 'actions', valueType: 'option', fixed: 'right', width: 140,
      render: (_, row) => [
        hasComp('infra_language_edit') && <Button key="edit" type="link" size="small" icon={<EditOutlined />} onClick={() => { setEditRecord(row); setModalOpen(true); }}>{t('common.edit', { defaultValue: '编辑' })}</Button>,
        hasComp('infra_language_delete') && <CountdownButton key="del" icon={<DeleteOutlined />} text={t('common.delete', { defaultValue: '删除' })}
          onConfirm={async () => { await api.deleteLanguage(row.id!); message.success('删除成功'); actionRef.current?.reload(); }}
        />
      ]
    }
  ];

  return (
    <>
      <ProTable<Language>
        rowKey="id" actionRef={actionRef} columns={columns}
        rowSelection={{ selectedRowKeys, onChange: keys => setSelectedRowKeys(keys) }}
        tableAlertOptionRender={() => (
          <Popconfirm title={`确认删除选中的 ${selectedRowKeys.length} 条记录？`}
            onConfirm={async () => {
              try {
                await Promise.all(selectedRowKeys.map(id => api.deleteLanguage(id as number)));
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
            if (params.status) query.status = params.status;
            const res = await api.fetchLanguages(query);
            return { data: (res as any)?.records ?? [], success: true, total: (res as any)?.total ?? 0 };
          } catch { return { data: [], success: false, total: 0 }; }
        }}
        headerTitle={<ProTableTitle en="Languages">{t('route.publish_config_language', { defaultValue: '开发语言' })}</ProTableTitle>}
        toolBarRender={() => [hasComp('infra_language_add') && <Button key="add" type="primary" icon={<PlusOutlined />} onClick={() => { setEditRecord(null); setModalOpen(true); }}>{t('common.add', { defaultValue: '新增' })}</Button>]}
        search={{ labelWidth: 80 }} scroll={{ x: 'max-content' }} pagination={antdPagination(pageSize)}
      />
      <ModalForm<Partial<Language>>
        key={editRecord?.id ?? 'new'}
        title={editRecord ? '编辑开发语言' : '新增开发语言'}
        open={modalOpen} onOpenChange={setModalOpen}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '' }}
        initialValues={editRecord ?? { status: 'active', sort_order: 0 }}
        onFinish={async (values) => {
          try {
            if (editRecord?.id) await api.updateLanguage(editRecord.id, values as any); else await api.createLanguage(values as any);
            message.success('保存成功'); actionRef.current?.reload(); return true;
          } catch (e: any) { if (!isHandledError(e)) message.error('保存失败'); return false; }
        }}
      >
        <ProFormText name="name" label="语言名称" rules={[{ required: true }]} placeholder="Go / Java / Python..." width="md"
          tooltip="与仓库里填的值一致才能匹配到模板" />
        <ProFormText name="display_name" label="显示名称" placeholder="Golang / Java / Python 3" />
        <ProFormText name="icon" label="图标" placeholder="mdi:language-go / mdi:language-java"
          tooltip="Iconify 图标名，填错不报错只是不显示" />
        <ProFormDigit name="sort_order" label="排序" min={0} fieldProps={{ precision: 0 }} />
        <ProFormSelect name="status" label="状态" placeholder="请选择状态"
          options={[{ label: '激活', value: 'active' }, { label: '停用', value: 'inactive' }]} />
        <ProFormText name="description" label="描述" placeholder="请输入描述" />
      </ModalForm>
    </>
  );
}
