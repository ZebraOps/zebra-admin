import { useRef, useState } from 'react';
import ProTable from '@/components/ZProTable';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { Tag, Space, Button, Drawer, Typography, message } from 'antd';
import dayjs from 'dayjs';
import * as api from '@/service/api/publish/audit';
import type { AuditLog } from '@/service/api/publish/audit';
import { isHandledError } from '@/service/request';
import usePageSize, { antdPagination } from '@/hooks/usePageSize';
import ProTableTitle from '@/components/ProTableTitle';

const ACTION_LABEL: Record<string, string> = {
  'pod.terminal': '容器终端',
  'pod.upload': '容器上传',
  'pod.download': '容器下载',
  'pod.exec': '容器执行',
  'pod.delete': '驱逐/删除容器',
  'workload.restart': '重启工作负载',
  'workload.scale': '扩缩容负载',
  'workload.update': '更新工作负载',
  'workload.delete': '删除工作负载',
  'hpa.create': '新建弹性伸缩',
  'hpa.update': '更新弹性伸缩',
  'hpa.delete': '删除弹性伸缩',
  'cronjob.trigger': '手动触发定时任务',
  'cronjob.suspend': '启停定时任务',
  'configmap.update': '更新配置项',
  'secret.update': '更新密钥',
  'node.terminal': '节点终端',
  'node.upload': '节点上传',
  'node.download': '节点下载',
  'container.terminal': '进入容器',
  'container.action': '容器启停',
  'node.batch_command': '批量命令',
};

const RISKY = new Set(['pod.terminal', 'node.terminal', 'container.terminal', 'node.batch_command', 'container.action', 'workload.restart']);

/** 操作审计：谁在什么时候对什么做了什么 */
export default function AuditLogs() {
  const actionRef = useRef<ActionType>(null);
  const [pageSize] = usePageSize();
  const [detail, setDetail] = useState<AuditLog | null>(null);

  const columns: ProColumns<AuditLog>[] = [
    {
      title: '时间', dataIndex: 'created_at', width: 170, search: false,
      render: (_, r) => (r.created_at ? dayjs(r.created_at).format('YYYY-MM-DD HH:mm:ss') : '-'),
    },
    {
      title: '操作人', dataIndex: 'user', width: 130,
      render: (_, r) => <span style={{ fontWeight: 600 }}>{r.user}</span>,
    },
    {
      title: '动作', dataIndex: 'action', width: 140,
      valueType: 'select',
      valueEnum: Object.fromEntries(Object.entries(ACTION_LABEL).map(([k, v]) => [k, { text: v }])),
      render: (_, r) => (
        <Tag color={RISKY.has(r.action) ? 'orange' : 'blue'}>{ACTION_LABEL[r.action] || r.action}</Tag>
      ),
    },
    {
      title: '目标', dataIndex: 'target', width: 260, search: false, ellipsis: true,
      render: (_, r) => (
        <Space size={6}>
          <Tag>{r.target_kind || '-'}</Tag>
          <span>{r.target || '-'}</span>
        </Space>
      ),
    },
    { title: '命名空间', dataIndex: 'namespace', width: 130, search: false },
    {
      title: '集群/节点', width: 120, search: false,
      render: (_, r) => (r.cluster_id ? `集群 ${r.cluster_id}` : r.server_id ? `节点 ${r.server_id}` : '-'),
    },
    {
      title: '结果', dataIndex: 'result', width: 90, search: false,
      render: (_, r) => <Tag color={r.result === 'success' ? 'green' : 'red'}>{r.result === 'success' ? '成功' : '失败'}</Tag>,
    },
    {
      title: '操作', key: 'ops', valueType: 'option', fixed: 'right', width: 90,
      render: (_, r) => [<Button key="detail" type="link" size="small" onClick={() => setDetail(r)}>详情</Button>],
    },
  ];

  return (
    <>
      <ProTable<AuditLog>
        headerTitle={<ProTableTitle en="Audit">操作审计</ProTableTitle>}
        rowKey="id"
        actionRef={actionRef}
        columns={columns}
        search={{ labelWidth: 80 }}
        scroll={{ x: 'max-content' }}
        pagination={antdPagination(pageSize)}
        request={async (params) => {
          try {
            const res = await api.listAuditLogs({
              page: params.current,
              size: params.pageSize,
              user: params.user as string | undefined,
              action: params.action as string | undefined,
            });
            return { data: res.records || [], total: res.total || 0, success: true };
          } catch (e: any) {
            if (!isHandledError(e)) message.error(e?.message || '加载失败');
            return { data: [], total: 0, success: false };
          }
        }}
      />

      <Drawer open={!!detail} onClose={() => setDetail(null)} width={680} title="审计详情">
        {detail && (
          <Space direction="vertical" size={10} style={{ width: '100%' }}>
            <div><b>时间：</b>{dayjs(detail.created_at).format('YYYY-MM-DD HH:mm:ss')}</div>
            <div><b>操作人：</b>{detail.user}</div>
            <div><b>动作：</b>{ACTION_LABEL[detail.action] || detail.action}</div>
            <div><b>目标：</b>{detail.target_kind} / {detail.target}</div>
            <div><b>范围：</b>{detail.cluster_id ? `集群 ${detail.cluster_id}` : `节点 ${detail.server_id}`}{detail.namespace ? ` / ${detail.namespace}` : ''}</div>
            <div><b>结果：</b>{detail.result === 'success' ? '成功' : '失败'}</div>
            <div><b>来源 IP：</b>{detail.client_ip || '-'}</div>
            <div style={{ width: '100%' }}>
              <b>细节：</b>
              <Typography.Paragraph style={{ marginTop: 6, whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: 12 }}>
                {detail.detail || '(无)'}
              </Typography.Paragraph>
            </div>
          </Space>
        )}
      </Drawer>
    </>
  );
}
