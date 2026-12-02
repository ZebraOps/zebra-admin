import { useEffect, useState } from 'react';
import { Drawer, Table, Tag, Space, Select, Input, Button, Empty, message, Typography, Modal, Tooltip } from 'antd';
import { CommandButton } from '@/components/ui';
import { ReloadOutlined, ClockCircleOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/k8s-cluster';

// 空命名空间 = 跨命名空间列举
const NS_ALL = '__all__';
import type { K8sCluster, CronJobItem, JobItem } from '@/service/api/publish/k8s-cluster';
import { isHandledError } from '@/service/request';
import EmbeddableDrawer from './EmbeddableDrawer';

/**
 * 定时任务：CronJob 列表 + 每个 CronJob 最近的 Job 运行记录。
 *
 * 排查「定时任务没跑」的三步都在这一个页面里：
 *   ① 调度表达式对不对、有没有被 suspend
 *   ② 上次调度是什么时候（last_schedule 为 "-" 说明从来没触发过）
 *   ③ 最近几次 Job 是 Succeeded 还是 Failed
 */
export default function CronJobDrawer({
  open, embedded, cluster, onClose,
}: { open: boolean; embedded?: boolean; cluster?: K8sCluster | null; onClose: () => void }) {
  const [namespace, setNamespace] = useState(NS_ALL);
  const [namespaces, setNamespaces] = useState<string[]>([]);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<CronJobItem[]>([]);
  const [expanded, setExpanded] = useState<Record<string, JobItem[] | 'loading'>>({});
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const [refreshedAt, setRefreshedAt] = useState('');
  // Job 日志弹窗
  const [logJob, setLogJob] = useState('');
  const [logText, setLogText] = useState('');

  const nsOf = (r: CronJobItem) => r.namespace;

  const load = () => {
    if (!cluster?.id) return;
    setLoading(true);
    // 首屏 namespace 还没 set 时用集群默认值，避免先拉一次全量
    api.listCronJobs(cluster.id, namespace === NS_ALL ? undefined : namespace)
      .then((l) => {
        const list = Array.isArray(l) ? l : [];
        setRows(list);
        // 已展开的行跟着重拉运行记录：否则用户看着 Job 列表点刷新，看到的还是旧结果
        const byKey = new Map(list.map((r) => [`${r.namespace}/${r.name}`, r]));
        openKeys.forEach((k) => {
          const row = byKey.get(k);
          if (row) loadJobs(row);
          else setExpanded((s) => ({ ...s, [k]: [] }));
        });
      })
      .catch((e) => {
        if (!isHandledError(e)) message.error(e?.message || '加载失败');
        setRows([]);
      })
      .finally(() => {
        setLoading(false);
        setRefreshedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
      });
  };

  useEffect(() => {
    if (!(open || embedded) || !cluster?.id) return;
    api.listNamespaces(cluster.id).then((l) => setNamespaces(Array.isArray(l) ? l : [])).catch(() => setNamespaces([]));
    setNamespace(NS_ALL);
    setExpanded({});
    setOpenKeys([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, embedded, cluster?.id]);

  useEffect(() => { if (open || embedded) load(); /* eslint-disable-next-line */ }, [open, namespace]);

  const loadJobs = (row: CronJobItem) => {
    if (!cluster?.id) return;
    const key = `${row.namespace}/${row.name}`;
    setExpanded((s) => ({ ...s, [key]: 'loading' }));
    api.listJobs(cluster.id, row.namespace, row.name, 10)
      .then((l) => setExpanded((s) => ({ ...s, [key]: Array.isArray(l) ? l : [] })))
      .catch((e) => {
        if (!isHandledError(e)) message.error(e?.message || '读取运行记录失败');
        setExpanded((s) => ({ ...s, [key]: [] }));
      });
  };

  const kw = keyword.trim().toLowerCase();
  const data = rows.filter((x) => !kw || x.name.toLowerCase().includes(kw));

  return (
    <EmbeddableDrawer
      embedded={embedded}
      open={open}
      onClose={onClose}
      width={1120}
      title={`定时任务 · ${cluster?.name || ''}`}
      extra={
        <Space size={6}>
          {refreshedAt && <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>{refreshedAt}</span>}
          <Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={load}>刷新</Button>
        </Space>
      }
    >
      <Space wrap style={{ marginBottom: 12 }}>
        <Select
          showSearch style={{ width: 220 }} value={namespace} onChange={setNamespace}
          options={[{ label: '全部命名空间', value: NS_ALL },
            ...namespaces.map((n) => ({ label: n, value: n }))]} placeholder="命名空间"
        />
        <CommandButton defaultOpen shortcut={null} width={240} placeholder="按名称过滤" value={keyword} onChange={setKeyword} />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          展开一行可以看到它最近的 10 次运行记录
        </Typography.Text>
      </Space>

      <Table
        rowKey={(r) => `${r.namespace}/${r.name}`}
        size="small"
        loading={loading}
        dataSource={data}
        pagination={{ pageSize: 20, showTotal: (t) => `共 ${t} 条` }}
        scroll={{ x: 'max-content' }}
        expandable={{
          onExpand: (willExpand, row) => {
            const key = `${row.namespace}/${row.name}`;
            setOpenKeys((ks) => (willExpand ? Array.from(new Set([...ks, key])) : ks.filter((k) => k !== key)));
            if (willExpand) loadJobs(row);
          },
          expandedRowRender: (row) => {
            const key = `${row.namespace}/${row.name}`;
            const jobs = expanded[key];
            if (jobs === 'loading' || jobs === undefined) return <div style={{ padding: 8 }}>加载中…</div>;
            if (!jobs.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有运行过" />;
            return (
              <Table
                rowKey="name"
                size="small"
                pagination={false}
                dataSource={jobs}
                columns={[
                  { title: 'Job', dataIndex: 'name', width: 260, ellipsis: true },
                  {
                    title: '结果', dataIndex: 'status', width: 110,
                    render: (v: string) => (
                      <Tag color={v === 'Succeeded' ? 'green' : v === 'Failed' ? 'red' : v === 'Running' ? 'blue' : 'default'}>{v}</Tag>
                    ),
                  },
                  { title: '成功/失败', width: 110, render: (_: unknown, r: JobItem) => `${r.succeeded} / ${r.failed}` },
                  { title: '开始', dataIndex: 'start_time', width: 180 },
                  { title: '耗时', dataIndex: 'duration', width: 90 },
                  {
                    title: '日志', width: 80,
                    render: (_: unknown, jr: JobItem) => (
                      <Button type="link" size="small" onClick={async () => {
                        try {
                          const res = await api.jobLogs(cluster!.id, jr.namespace, jr.name, 300);
                          setLogJob(jr.name);
                          setLogText(res?.log || '(空)');
                        } catch (e: any) {
                          if (!isHandledError(e)) message.error(e?.message || '获取日志失败');
                        }
                      }}>查看</Button>
                    ),
                  },
                ]}
              
                scroll={{ x: 'max-content' }}/>
            );
          },
        }}
        columns={[
          { title: '名称', dataIndex: 'name', width: 260, ellipsis: true },
          { title: '命名空间', dataIndex: 'namespace', width: 130 },
          {
            title: '调度', dataIndex: 'schedule', width: 160,
            render: (v: string, r: CronJobItem) => (
              <Space size={4}>
                <ClockCircleOutlined style={{ color: 'var(--zb-text-3)' }} />
                <span style={{ fontFamily: 'monospace' }}>{v}</span>
                {r.suspend && <Tag color="orange">已暂停</Tag>}
              </Space>
            ),
          },
          { title: '上次调度', dataIndex: 'last_schedule', width: 130 },
          {
            title: '运行中', dataIndex: 'active', width: 90,
            render: (v: number) => (v > 0 ? <Tag color="blue">{v}</Tag> : <span style={{ color: 'var(--zb-text-3)' }}>0</span>),
          },
          { title: '历史 Job', dataIndex: 'job_count', width: 100 },
          { title: '已存在', dataIndex: 'age', width: 100 },
          {
            title: '操作', width: 190,
            render: (_: unknown, r: CronJobItem) => (
              <Space size={0}>
                <Tooltip title={r.suspend ? '恢复调度' : '暂停调度（不会补跑错过的时间点）'}>
                  <Button type="link" size="small"
                    onClick={async () => {
                      try {
                        const res = await api.cronJobSuspend(cluster!.id, r.namespace, r.name, !r.suspend);
                        message.success(res?.message || '已更新');
                        void load();
                      } catch (e: any) {
                        if (!isHandledError(e)) message.error(e?.message || '操作失败');
                      }
                    }}>
                    {r.suspend ? '恢复' : '暂停'}
                  </Button>
                </Tooltip>
                <Tooltip title="立刻跑一次（会新建一个 -manual-<时间戳> 的 Job）">
                  <Button type="link" size="small"
                    onClick={async () => {
                      try {
                        const res = await api.cronJobTrigger(cluster!.id, r.namespace, r.name);
                        message.success(res?.message || '已触发');
                        loadJobs(r);
                      } catch (e: any) {
                        if (!isHandledError(e)) message.error(e?.message || '触发失败');
                      }
                    }}>
                    运行一次
                  </Button>
                </Tooltip>
              </Space>
            ),
          },
        ]}
        locale={{ emptyText: <Empty description="没有定时任务" /> }}
      />
      {/* Job 日志：只取最新一个 Pod；底栏写明这是截断后的行数 */}
      <Modal
        open={Boolean(logJob)}
        title={`Job 日志 · ${logJob}`}
        width={900}
        footer={<Button onClick={() => setLogJob('')}>关闭</Button>}
        onCancel={() => setLogJob('')}
      >
        <pre style={{
          margin: 0, padding: 10, background: 'var(--zb-fill-2, #fafafa)',
          border: '1px solid var(--zb-border, #eee)', borderRadius: 6,
          fontSize: 12, lineHeight: 1.5, maxHeight: 520, overflow: 'auto',
          whiteSpace: 'pre',
        }}>{logText}</pre>
      </Modal>
    </EmbeddableDrawer>
  );
}
