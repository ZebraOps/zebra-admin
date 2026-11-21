import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Drawer,
  Empty,
  Row,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  message
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ClockCircleOutlined, PlayCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import * as api from '@/service/api/job';
import type { JobRow, JobRun, SchedulerStatus } from '@/service/api/job';
import { isHandledError } from '@/service/request';

/**
 * 任务调度（ZebraJob）。
 *
 * 三个取舍：
 * 1. **下次执行时间放在第一屏**。运维看调度页面，最常问的是「这个任务还活着吗、下次什么时候跑」，
 *    而不是「它的 cron 表达式是什么」。
 * 2. **last_status 用颜色区分 skipped 与 failed**。skipped 往往是并发策略生效（正常），
 *    和 failed 混在一起会让人误判任务坏了。
 * 3. **执行记录里带 instance_id**。多副本环境下「到底是哪台机器跑的」必须一眼可见，
 *    否则排障第一步就卡住。
 */

const STATUS_COLOR: Record<string, string> = {
  success: 'green',
  failed: 'red',
  timeout: 'volcano',
  skipped: 'default',
  running: 'processing',
  blocked: 'orange',
  unknown: 'default'
};

function freqText(job: JobRow) {
  if (job.kind === 'cron') return `cron ${job.cron}`;
  if (job.kind === 'interval') return `每 ${job.interval_s}s`;
  return '一次性';
}

function StatBlock({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Card size="small" styles={{ body: { padding: '14px 16px' } }}>
      <div style={{ fontSize: 12, color: '#6d6d6d', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.2, wordBreak: 'break-all' }}>{value}</div>
      {hint ? <div style={{ fontSize: 12, color: '#6d6d6d', marginTop: 4 }}>{hint}</div> : null}
    </Card>
  );
}

export default function JobCenter() {
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [status, setStatus] = useState<SchedulerStatus | null>(null);
  const [recent, setRecent] = useState<JobRun[]>([]);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<{ job: JobRow; runs: JobRun[] } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, st, runs] = await Promise.all([api.listJobs(), api.getStatus(), api.listRuns(20)]);
      setJobs(list.items ?? []);
      setStatus(st);
      setRecent(runs.items ?? []);
    } catch (err) {
      if (!isHandledError(err)) message.error('加载任务失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 20_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const openDetail = async (job: JobRow) => {
    try {
      const runs = await api.getJobRuns(job.id, 30);
      setDetail({ job, runs: runs.items ?? [] });
    } catch (err) {
      if (!isHandledError(err)) message.error('加载执行记录失败');
    }
  };

  const doRun = async (job: JobRow) => {
    setBusy(job.id);
    try {
      const r = await api.runNow(job.id);
      const st = String((r as Record<string, unknown>).status ?? '');
      if (st === 'success') message.success(`执行成功：${job.name}`);
      else if (st === 'skipped') message.warning(`已跳过：${job.name}（上一轮未结束）`);
      else message.error(`执行失败：${job.name} — ${String((r as Record<string, unknown>).error ?? '')}`);
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('执行失败');
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (job: JobRow, enabled: boolean) => {
    try {
      await api.updateJob(job.id, { enabled });
      message.success(enabled ? '已启用' : '已停用');
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('更新失败');
    }
  };

  const columns: ColumnsType<JobRow> = [
    {
      title: '任务',
      dataIndex: 'name',
      render: (_, r) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{r.name}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {r.target_type === 'internal' ? `内建：${r.target}` : `${r.method} ${r.target}`}
          </Typography.Text>
        </Space>
      )
    },
    { title: '频率', width: 150, render: (_, r) => <span style={{ fontVariantNumeric: 'tabular-nums' }}>{freqText(r)}</span> },
    {
      title: '下次执行',
      dataIndex: 'next_run_at',
      width: 170,
      render: v =>
        v ? (
          <Tooltip title={dayjs(v).format('YYYY-MM-DD HH:mm:ss')}>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{dayjs(v).format('MM-DD HH:mm:ss')}</span>
          </Tooltip>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        )
    },
    {
      title: '最近结果',
      width: 110,
      render: (_, r) => <Tag color={STATUS_COLOR[r.last_status] ?? 'default'}>{r.last_status}</Tag>
    },
    {
      title: '并发 / 错过',
      width: 150,
      render: (_, r) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {r.concurrency} / {r.misfire_policy}
        </Typography.Text>
      )
    },
    {
      title: '启用',
      width: 80,
      render: (_, r) => <Switch size="small" checked={r.enabled} onChange={v => toggle(r, v)} />
    },
    {
      title: '操作',
      width: 160,
      fixed: 'right',
      render: (_, r) => (
        <Space size={4}>
          <Button type="link" size="small" onClick={() => openDetail(r)}>
            记录
          </Button>
          <Button
            type="link"
            size="small"
            icon={<PlayCircleOutlined />}
            loading={busy === r.id}
            onClick={() => doRun(r)}
          >
            立即执行
          </Button>
        </Space>
      )
    }
  ];

  const runColumns: ColumnsType<JobRun> = [
    { title: '时间', dataIndex: 'started_at', width: 150, render: v => dayjs(v).format('MM-DD HH:mm:ss') },
    { title: '结果', dataIndex: 'status', width: 90, render: v => <Tag color={STATUS_COLOR[v] ?? 'default'}>{v}</Tag> },
    { title: '尝试', dataIndex: 'attempt', width: 60, align: 'right' },
    { title: '耗时', dataIndex: 'duration_ms', width: 80, align: 'right', render: v => (v == null ? '—' : `${v}ms`) },
    { title: '实例', dataIndex: 'instance_id', width: 130 },
    {
      title: '输出 / 错误',
      render: (_, r) => (
        <Typography.Text type={r.error ? 'danger' : 'secondary'} style={{ fontSize: 12 }} ellipsis>
          {r.error || r.output || '—'}
        </Typography.Text>
      )
    }
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Row gutter={12}>
        <Col xs={12} md={6}>
          <StatBlock label="Leader" value={status?.leader?.holder ?? '—'} hint={status?.leader ? `租约至 ${dayjs(status.leader.expires_at).format('HH:mm:ss')}` : '未选出'} />
        </Col>
        <Col xs={12} md={6}>
          <StatBlock label="任务数" value={jobs.length} hint={`启用 ${jobs.filter(j => j.enabled).length}`} />
        </Col>
        <Col xs={12} md={6}>
          <StatBlock label="调度间隔" value={`${status?.tick_seconds ?? '—'}s`} hint={`线程池 ${status?.workers ?? '—'}`} />
        </Col>
        <Col xs={12} md={6}>
          <StatBlock
            label="近 20 次执行"
            value={`${recent.filter(r => r.status === 'success').length}/${recent.length}`}
            hint="成功 / 总数"
          />
        </Col>
      </Row>

      <Card
        size="small"
        title={
          <Space>
            <ClockCircleOutlined />
            定时任务
          </Space>
        }
        extra={
          <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>
            刷新
          </Button>
        }
      >
        <Table<JobRow>
          size="small"
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={jobs}
          scroll={{ x: 1000 }}
          pagination={false}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有任务" /> }}
        />
      </Card>

      <Card size="small" title="最近执行">
        <Table<JobRun>
          size="small"
          rowKey="id"
          columns={[
            { title: '任务', dataIndex: 'job_name', width: 180, ellipsis: true },
            ...runColumns
          ]}
          dataSource={recent}
          pagination={false}
          scroll={{ x: 900 }}
        />
      </Card>

      <Drawer
        open={!!detail}
        onClose={() => setDetail(null)}
        width={860}
        title={detail ? `${detail.job.name} · 执行记录` : null}
      >
        {detail ? (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Typography.Text type="secondary">
              {freqText(detail.job)} · 超时 {detail.job.timeout_s}s · 重试 {detail.job.max_retries} 次 ·
              失败通知 {detail.job.notify_alert ? `开（${detail.job.severity}）` : '关'}
            </Typography.Text>
            <Table<JobRun>
              size="small"
              rowKey="id"
              columns={runColumns}
              dataSource={detail.runs}
              pagination={{ pageSize: 10, showSizeChanger: false }}
            />
          </Space>
        ) : null}
      </Drawer>
    </Space>
  );
}
