import { CommandButton } from '@/components/ui';
import { fmtCount } from '@/utils';
import SilenceFromNoise from './SilenceFromNoise';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Row,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Timeline,
  Tooltip,
  Typography,
  message
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { BellOutlined, FieldTimeOutlined, ReloadOutlined, ThunderboltOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import * as api from '@/service/api/alert';
import type { AlertRow, AlertStats } from '@/service/api/alert';
import { isHandledError } from '@/service/request';

/**
 * 告警中心。
 *
 * 三条取舍（和 ZebraAlert 的设计对齐）：
 * 1. **默认只看未恢复**。运维打开这个页面 90% 是处理在响的告警，
 *    历史已恢复的告警放进「已恢复」页签，不参与首屏竞争。
 * 2. **确认（ack）与静默分开**。确认=「我看到了，在处理」；静默=「这段时间别响」。
 *    合并成一个动作会让「谁在处理」这条信息丢失。
 * 3. **详情里必须能看到关联变更**。告警脱离上下文时，人只能猜；
 *    最近一次同名发布是 FAILED 还是 SUCCESS，决定了第一眼往哪查。
 */

const KIND_LABEL: Record<string, string> = {
  metric_alert: '指标',
  cloud_event: '云事件',
  middleware_event: '中间件',
  log_anomaly: '日志',
  probe: '探测',
  job_failure: '任务',
  manual: '人工',
  unknown: '—'
};

const SEV_META: Record<string, { label: string; color: string }> = {
  P0: { label: 'P0', color: 'red' },
  P1: { label: 'P1', color: 'orange' },
  P2: { label: 'P2', color: 'blue' }
};

function sevTag(s: string) {
  const meta = SEV_META[s] ?? { label: s, color: 'default' };
  return (
    <Tag color={meta.color} style={{ marginInlineEnd: 0, fontWeight: 600 }}>
      {meta.label}
    </Tag>
  );
}

function statusTag(row: AlertRow) {
  if (row.status === 'resolved') return <Tag>已恢复</Tag>;
  if (row.silenced_until && dayjs(row.silenced_until).isAfter(dayjs()))
    return (
      <Tooltip title={`至 ${dayjs(row.silenced_until).format('MM-DD HH:mm')}`}>
        <Tag color="default">静默中</Tag>
      </Tooltip>
    );
  if (row.escalated_at)
    return (
      <Tooltip title={`升级于 ${dayjs(row.escalated_at).format('MM-DD HH:mm')}`}>
        <Tag color="volcano">已升级</Tag>
      </Tooltip>
    );
  if (row.ack_at)
    return (
      <Tooltip title={`${row.ack_by} 于 ${dayjs(row.ack_at).format('MM-DD HH:mm')} 确认`}>
        <Tag color="green">已确认</Tag>
      </Tooltip>
    );
  return <Tag color="processing">待确认</Tag>;
}

function StatBlock({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <Card size="small" styles={{ body: { padding: '14px 16px' } }}>
      <div style={{ fontSize: 12, color: 'var(--zb-muted, #6d6d6d)', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 600, lineHeight: 1.1 }}>{value}</div>
      {hint ? <div style={{ fontSize: 12, color: 'var(--zb-muted, #6d6d6d)', marginTop: 4 }}>{hint}</div> : null}
    </Card>
  );
}

export default function AlertCenter() {
  const [rows, setRows] = useState<AlertRow[]>([]);
  const [stats, setStats] = useState<AlertStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [silenceOpen, setSilenceOpen] = useState(false);
  const [silenceMinutes, setSilenceMinutes] = useState(60);
  const [silenceReason, setSilenceReason] = useState('批量静默');
  const [statusTab, setStatusTab] = useState<'firing' | 'resolved' | 'all'>('firing');
  const [severity, setSeverity] = useState<string | undefined>();
  const [keyword, setKeyword] = useState('');
  const [detail, setDetail] = useState<AlertRow | null>(null);
  const [noise, setNoise] = useState<api.NoiseRow[]>([]);
  const [noiseRow, setNoiseRow] = useState<api.NoiseRow | null>(null);
  const [metrics, setMetrics] = useState<api.AlertMetrics | null>(null);
  const [incidents, setIncidents] = useState<api.IncidentRow[]>([]);

  const doCloseIncident = useCallback(
    async (id: number) => {
      await api.closeIncident(id);
      api.listIncidents('open', 20).then((r: { items?: api.IncidentRow[] }) => setIncidents(r.items ?? [])).catch(() => undefined);
    },
    []
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // 用 allSettled：噪声排名挂掉不该让整个告警页变空白
      const [list, st, nz, mt] = await Promise.allSettled([
        api.listAlerts({
          status: statusTab === 'all' ? undefined : statusTab,
          severity: (severity as 'P0' | 'P1' | 'P2') || undefined,
          limit: 200
        }),
        api.getAlertStats(),
        api.getNoise(24),
        api.getMetrics(24)
      ]);
      setRows(list.status === 'fulfilled' ? list.value.items ?? [] : []);
      setStats(st.status === 'fulfilled' ? st.value : null);
      setNoise(nz.status === 'fulfilled' ? nz.value.items ?? [] : []);
      setMetrics(mt.status === 'fulfilled' ? mt.value : null);
      api.listIncidents('open', 20).then((r: { items?: api.IncidentRow[] }) => setIncidents(r.items ?? [])).catch(() => undefined);
    } catch (err) {
      if (!isHandledError(err)) message.error('加载告警失败');
    } finally {
      setLoading(false);
    }
  }, [statusTab, severity]);

  useEffect(() => {
    load();
    // 30s 自动刷新：告警是新数据才有意义的页面，手动刷新会被忘记
    const timer = window.setInterval(load, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return rows;
    return rows.filter(r =>
      [r.name, r.service, r.environment, r.summary].some(v => (v ?? '').toLowerCase().includes(kw))
    );
  }, [rows, keyword]);

  const openDetail = async (row: AlertRow) => {
    try {
      const full = await api.getAlert(row.id);
      setDetail(full);
    } catch (err) {
      if (!isHandledError(err)) message.error('加载详情失败');
    }
  };

  const doAck = async (row: AlertRow) => {
    try {
      await api.ackAlert(row.id, 'admin');
      message.success('已确认');
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('确认失败');
    }
  };

  const doSilence = async (row: AlertRow) => {
    try {
      await api.silenceAlert(row.id, 60, '页面静默 1 小时', 'admin');
      message.success('已静默 60 分钟');
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('静默失败');
    }
  };

  const batchAck = async () => {
    if (!selectedIds.length) return;
    setBatchBusy(true);
    try {
      const r = await api.ackBatch(selectedIds, 'admin');
      message.success(`已确认 ${r.updated.length} 条${r.missing.length ? `，${r.missing.length} 条已不存在` : ''}`);
      setSelectedIds([]);
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('批量确认失败');
    } finally {
      setBatchBusy(false);
    }
  };

  const batchSilence = async () => {
    if (!selectedIds.length) return;
    setBatchBusy(true);
    try {
      const r = await api.silenceBatch(selectedIds, silenceMinutes, silenceReason, 'admin');
      message.success(`已静默 ${r.updated.length} 条 ${silenceMinutes} 分钟`);
      setSilenceOpen(false);
      setSelectedIds([]);
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('批量静默失败');
    } finally {
      setBatchBusy(false);
    }
  };

  const columns: ColumnsType<AlertRow> = [
    { title: '级别', dataIndex: 'severity', width: 76, render: sevTag },
    {
      title: '种类',
      dataIndex: 'signal_kind',
      width: 84,
      render: v => <Tag style={{ marginInlineEnd: 0 }}>{KIND_LABEL[v as string] ?? v ?? '—'}</Tag>
    },
    {
      title: '实体',
      width: 160,
      render: (_, r) =>
        r.entity_kind || r.entity_id ? (
          <Typography.Text style={{ fontSize: 12 }} ellipsis>
            {r.entity_kind}:{r.entity_id}
          </Typography.Text>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        )
    },
    {
      title: '服务 / 环境',
      dataIndex: 'service',
      width: 190,
      render: (_, r) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{r.service || '-'}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {r.environment || '-'}
          </Typography.Text>
        </Space>
      )
    },
    {
      title: '告警',
      dataIndex: 'name',
      render: (_, r) => (
        <Space direction="vertical" size={0}>
          <Typography.Text>{r.name}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }} ellipsis>
            {r.summary}
          </Typography.Text>
        </Space>
      )
    },
    {
      title: '重复',
      dataIndex: 'repeat_count',
      width: 70,
      align: 'right',
      render: v => <span style={{ fontVariantNumeric: 'tabular-nums' }}>{v}</span>
    },
    {
      title: '影响',
      dataIndex: 'related_topology',
      width: 84,
      align: 'right',
      render: (t: any) =>
        t && t.impact_count ? (
          <Tooltip title={`依赖它的服务：${(t.affected_direct || []).join('、') || '—'}`}>
            <span style={{ fontWeight: 600 }}>{t.impact_count}</span>
          </Tooltip>
        ) : (
          <span style={{ color: 'var(--zo-text-3)' }}>—</span>
        )
    },
    {
      title: '抑制',
      dataIndex: 'suppressed_by',
      width: 96,
      render: (v: number | null, r: AlertRow) =>
        v ? (
          <Tooltip title={`被「${(r as any).suppressed_by_name || `#${v}`}」抑制：仍然入库可查，只是不单独通知`}>
            <Tag color="default">被抑制</Tag>
          </Tooltip>
        ) : (
          <span style={{ color: 'var(--zo-text-3)' }}>—</span>
        )
    },
    {
      title: '最近发生',
      dataIndex: 'last_seen_at',
      width: 150,
      render: v => <span style={{ fontVariantNumeric: 'tabular-nums' }}>{dayjs(v).format('MM-DD HH:mm:ss')}</span>
    },
    { title: '状态', width: 100, render: (_, r) => statusTag(r) },
    {
      title: '关联变更',
      width: 110,
      render: (_, r) => {
        const n = r.related_changes?.length ?? 0;
        if (!n) return <Typography.Text type="secondary">—</Typography.Text>;
        const failed = r.related_changes.some(c => c.status === 'FAILED');
        return (
          <Tooltip title={r.related_changes.map(c => `#${c.task_id} ${c.status} ${c.version}`).join('；')}>
            <Tag color={failed ? 'red' : 'default'}>{n} 条{failed ? ' · 含失败' : ''}</Tag>
          </Tooltip>
        );
      }
    },
    {
      title: '操作',
      width: 180,
      fixed: 'right',
      render: (_, r) => (
        <Space size={4}>
          <Button type="link" size="small" onClick={() => openDetail(r)}>
            详情
          </Button>
          {r.status === 'firing' && !r.ack_at ? (
            <Button type="link" size="small" onClick={() => doAck(r)}>
              确认
            </Button>
          ) : null}
          {r.status === 'firing' && !(r.silenced_until && dayjs(r.silenced_until).isAfter(dayjs())) ? (
            <Button type="link" size="small" onClick={() => doSilence(r)}>
              静默
            </Button>
          ) : null}
        </Space>
      )
    }
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Row gutter={12}>
        <Col xs={12} md={6}>
          <StatBlock label="未恢复" value={stats?.open ?? '—'} />
        </Col>
        <Col xs={12} md={6}>
          <StatBlock
            label="未确认"
            value={stats?.unacked ?? '—'}
            hint={
              stats?.open_by_severity?.P0
                ? `含已升级/静默 · P0 ${stats.open_by_severity.P0} 条`
                : '含已升级/静默'
            }
          />
        </Col>
        <Col xs={12} md={6}>
          <StatBlock label="静默中" value={stats?.silenced ?? '—'} />
        </Col>
        <Col xs={12} md={6}>
          <StatBlock
            label="24 小时"
            value={stats?.last_24h ? fmtCount(stats.last_24h.reduce((s, x) => s + (x.total ?? 0), 0)) : '—'}
            hint="含已恢复"
          />
        </Col>
      </Row>

      <Card
        size="small"
        title={
          <Space>
            <ThunderboltOutlined />
            噪声 Top（近 24 小时）
          </Space>
        }
        extra={
          <span style={{ fontSize: 12, color: 'var(--zb-muted, #6d6d6d)' }}>
            按翻转次数排序 · 该去修的是规则，不是逐条确认
          </span>
        }
        loading={loading}
      >
        {noise.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="近 24 小时没有反复报的告警" />
        ) : (
          <Table<api.NoiseRow>
            className="zo-table"
            size="small"
            rowKey={r => `${r.service}-${r.name}-${r.severity}`}
            dataSource={noise.slice(0, 6)}
            pagination={false}
            columns={[
              {
                title: '告警',
                dataIndex: 'name',
                render: (v: string, r) => (
                  <Space size={4}>
                    {sevTag(r.severity)}
                    <span>{v}</span>
                    {r.ever_flapping ? <Tag color="orange">抖动</Tag> : null}
                  </Space>
                )
              },
              { title: '服务', dataIndex: 'service', width: 160, render: (v: string) => v || '—' },
              {
                title: '翻转',
                dataIndex: 'total_flips',
                width: 80,
                render: (v: number) => (v > 0 ? <b>{v}</b> : '0')
              },
              { title: '重复', dataIndex: 'total_signals', width: 80 },
              { title: '条数', dataIndex: 'occurrences', width: 80 },
              {
                title: '处理',
                width: 90,
                render: (_: unknown, r) => (
                  <Button size="small" onClick={() => setNoiseRow(r)}>
                    静默规则
                  </Button>
                )
              }
            ]}
          />
        )}
      </Card>

      <SilenceFromNoise row={noiseRow} onClose={() => setNoiseRow(null)} onDone={load} />

      {/* 事件聚合（L4）：一次故障 = 一个事件 */}
      {incidents.length ? (
        <Card
          size="small"
          title={
            <Space>
              <ThunderboltOutlined />
              进行中事件
              <Badge count={incidents.length} />
            </Space>
          }
          extra={
            <span style={{ fontSize: 12, color: 'var(--zo-text-3)' }}>
              同一服务 30 分钟内的告警归为一件事；成员全部恢复后自动关闭
            </span>
          }
        >
          <Table<api.IncidentRow>
            className="zo-table"
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={incidents}
            columns={[
              {
                title: '事件',
                dataIndex: 'title',
                render: (v: string, r) => (
                  <Space size={8}>
                    <span
                      className={`zo-dot zo-dot-${(r.severity || 'P2').toLowerCase()}`}
                      style={{ width: 6, height: 6, borderRadius: 3, display: 'inline-block' }}
                    />
                    <span>{v}</span>
                    <span style={{ fontSize: 12, color: 'var(--zo-text-3)' }}>
                      {r.service || '—'}/{r.environment || '—'}
                    </span>
                  </Space>
                )
              },
              {
                title: '告警',
                width: 130,
                render: (_, r) => (
                  <span style={{ fontSize: 12 }}>
                    共 {fmtCount(r.alert_count)} 条
                    {r.open_count ? ` · 未恢复 ${fmtCount(r.open_count)}` : ' · 全部恢复'}
                  </span>
                )
              },
              {
                title: '最近活动',
                dataIndex: 'last_seen_at',
                width: 160,
                render: (v: string) => <span style={{ fontSize: 12 }}>{dayjs(v).format('MM-DD HH:mm')}</span>
              },
              {
                title: '成员',
                width: 200,
                render: (_, r) => (
                  <span style={{ fontSize: 12, color: 'var(--zo-text-3)' }}>
                    {(r.alerts ?? []).slice(0, 3).map(a => a.name).join('、') || '—'}
                    {(r.alerts ?? []).length > 3 ? ` 等 ${(r.alerts ?? []).length} 条` : ''}
                  </span>
                )
              },
              {
                title: '操作',
                width: 90,
                render: (_, r) => (
                  <Popconfirm title="关闭这个事件？" description="成员告警不受影响，只是不再计入事件" onConfirm={() => doCloseIncident(r.id)}>
                    <Button size="small" type="link">关闭</Button>
                  </Popconfirm>
                )
              }
            ]}
          />
        </Card>
      ) : null}

      <Card
        size="small"
        title={<Space><FieldTimeOutlined />质量度量（近 24 小时）</Space>}
        extra={
          <span style={{ fontSize: 12, color: 'var(--zo-text-3)' }}>
            数量看不出准不准：确认时延偏高 → 通知没送到人；短命占比高 → 规则太敏感
          </span>
        }
        loading={loading}
      >
        <Row gutter={12}>
          <Col xs={12} md={6}>
            <StatBlock
              label="平均确认时延"
              value={metrics ? `${metrics.mtta_minutes} 分钟` : '—'}
              hint="starts_at → ack_at"
            />
          </Col>
          <Col xs={12} md={6}>
            <StatBlock
              label="平均恢复时延"
              value={metrics ? `${metrics.mttr_minutes} 分钟` : '—'}
              hint="starts_at → ends_at"
            />
          </Col>
          <Col xs={12} md={6}>
            <StatBlock
              label="短命告警占比"
              value={metrics ? `${(metrics.short_lived_ratio * 100).toFixed(0)}%` : '—'}
              hint="5 分钟内恢复，偏高＝规则过敏"
            />
          </Col>
          <Col xs={12} md={6}>
            <StatBlock
              label="被抑制占比"
              value={metrics ? `${(metrics.suppressed_ratio * 100).toFixed(0)}%` : '—'}
              hint={metrics ? `平均重复 ${metrics.avg_repeat} 次` : '父告警压住的比例'}
            />
          </Col>
        </Row>
      </Card>

      <Card
        size="small"
        title={
          <Space>
            <BellOutlined />
            告警列表
          </Space>
        }
        extra={
          <Space wrap>
            <Segmented
              size="small"
              value={statusTab}
              onChange={v => setStatusTab(v as 'firing' | 'resolved' | 'all')}
              options={[
                { label: '未恢复', value: 'firing' },
                { label: '已恢复', value: 'resolved' },
                { label: '全部', value: 'all' }
              ]}
            />
            <Select
              size="small"
              allowClear
              placeholder="级别"
              style={{ width: 90 }}
              value={severity}
              onChange={setSeverity}
              options={[
                { label: 'P0', value: 'P0' },
                { label: 'P1', value: 'P1' },
                { label: 'P2', value: 'P2' }
              ]}
            />
            <CommandButton
              defaultOpen
              size="sm"
              shortcut={null}
              width={220}
              placeholder="服务 / 告警名 / 摘要"
              onSearch={setKeyword}
              onChange={(v) => { if (!v) setKeyword(''); }}
            />
            <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>
              刷新
            </Button>
            {selectedIds.length ? (
              <>
                <span style={{ fontSize: 12, color: 'var(--zb-text-2)' }}>已选 {selectedIds.length} 条</span>
                <Button size="small" type="primary" loading={batchBusy} onClick={batchAck}>
                  批量确认
                </Button>
                <Button size="small" loading={batchBusy} onClick={() => setSilenceOpen(true)}>
                  批量静默
                </Button>
                <Button size="small" type="text" onClick={() => setSelectedIds([])}>
                  取消选择
                </Button>
              </>
            ) : null}
          </Space>
        }
      >
        <Table<AlertRow>
          className="zo-table"
          size="small"
          rowKey="id"
          loading={loading}
          columns={columns}
          rowSelection={{
            selectedRowKeys: selectedIds,
            onChange: keys => setSelectedIds(keys as number[]),
            preserveSelectedRowKeys: false,
            getCheckboxProps: r => ({ disabled: r.status === 'resolved' })
          }}
          dataSource={filtered}
          scroll={{ x: 1080 }}
          pagination={{ pageSize: 20, showSizeChanger: false, showTotal: t => `共 ${fmtCount(t)} 条` }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="没有告警。没消息就是好消息——但也确认一下告警源是否接通"
              />
            )
          }}
        />
      </Card>

      <Modal
        open={silenceOpen}
        title={`批量静默 ${selectedIds.length} 条告警`}
        okText="静默"
        okButtonProps={{ loading: batchBusy }}
        onOk={batchSilence}
        onCancel={() => setSilenceOpen(false)}
        destroyOnClose
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div>
            <div className="zo-text-caption" style={{ marginBottom: 4 }}>静默时长</div>
            <Select
              style={{ width: '100%' }}
              value={silenceMinutes}
              onChange={setSilenceMinutes}
              options={[
                { label: '30 分钟', value: 30 },
                { label: '1 小时', value: 60 },
                { label: '4 小时', value: 240 },
                { label: '24 小时', value: 1440 }
              ]}
            />
          </div>
          <div>
            <div className="zo-text-caption" style={{ marginBottom: 4 }}>原因（会记进事件流）</div>
            <Input value={silenceReason} onChange={e => setSilenceReason(e.target.value)} />
          </div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            静默只停止推送，不改告警状态；恢复通知仍会发。要「标记已处理」请用批量确认。
          </Typography.Text>
        </Space>
      </Modal>

      <Drawer
        open={!!detail}
        onClose={() => setDetail(null)}
        width={720}
        title={
          detail ? (
            <Space>
              {sevTag(detail.severity)}
              <span>{detail.name}</span>
              <Badge status={detail.status === 'firing' ? 'error' : 'success'} text={detail.status === 'firing' ? '未恢复' : '已恢复'} />
            </Space>
          ) : null
        }
      >
        {detail ? (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="服务">{detail.service || '-'}</Descriptions.Item>
              <Descriptions.Item label="环境">{detail.environment || '-'}</Descriptions.Item>
              <Descriptions.Item label="首次">{dayjs(detail.starts_at).format('YYYY-MM-DD HH:mm:ss')}</Descriptions.Item>
              <Descriptions.Item label="恢复">
                {detail.ends_at ? dayjs(detail.ends_at).format('YYYY-MM-DD HH:mm:ss') : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="重复次数">{detail.repeat_count}</Descriptions.Item>
              {(detail as any).suppressed_by ? (
                <Descriptions.Item label="抑制关系">
                  被「{(detail as any).suppressed_by_name || `#${(detail as any).suppressed_by}`}」抑制
                  <span style={{ color: 'var(--zo-text-3)', marginLeft: 8 }}>（不单独通知）</span>
                </Descriptions.Item>
              ) : (detail as any).suppressed_children ? (
                <Descriptions.Item label="抑制关系">
                  压住 {(detail as any).suppressed_children} 条子告警
                </Descriptions.Item>
              ) : null}
              <Descriptions.Item label="确认">
                {detail.ack_at ? `${detail.ack_by} · ${dayjs(detail.ack_at).format('MM-DD HH:mm')}` : '未确认'}
              </Descriptions.Item>
              <Descriptions.Item label="摘要" span={2}>
                {detail.summary || '-'}
              </Descriptions.Item>
              <Descriptions.Item label="描述" span={2}>
                {detail.description || '-'}
              </Descriptions.Item>
            </Descriptions>

            <Card size="small" title="关联变更">
              {detail.related_changes?.length ? (
                <Table
                  className="zo-table"
                  size="small"
                  rowKey="task_id"
                  pagination={false}
                  dataSource={detail.related_changes}
                  columns={[
                    { title: '任务', dataIndex: 'task_id', width: 80, render: v => `#${v}` },
                    { title: '部署', dataIndex: 'deployment', ellipsis: true },
                    { title: '版本', dataIndex: 'version', ellipsis: true },
                    {
                      title: '状态',
                      dataIndex: 'status',
                      width: 100,
                      render: v => <Tag color={v === 'FAILED' ? 'red' : 'default'}>{v}</Tag>
                    },
                    { title: '环境', dataIndex: 'environment', width: 100 },
                    { title: '时间', dataIndex: 'at', width: 130, render: v => dayjs(v).format('MM-DD HH:mm') }
                  ]}
                />
              ) : (
                <Typography.Text type="secondary">窗口内没有同名发布任务</Typography.Text>
              )}
            </Card>

            <Card size="small" title="影响面（拓扑）" style={{ marginTop: 12 }}>
              {(detail as any).related_topology ? (
                <>
                  <Space size={8} wrap style={{ marginBottom: 8 }}>
                    <Tag>{((detail as any).related_topology.node_title) || (detail as any).related_topology.node}</Tag>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      节点状态：{(detail as any).related_topology.state || '未知'} · 计算于 {(detail as any).related_topology.checked_at}
                    </Typography.Text>
                  </Space>
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 12, color: 'var(--zo-text-2)', marginBottom: 4 }}>
                      直接依赖它（会被影响）：
                    </div>
                    <Space size={4} wrap>
                      {(((detail as any).related_topology.affected_direct || []) as string[]).length
                        ? ((detail as any).related_topology.affected_direct as string[]).map((x) => <Tag key={x}>{x}</Tag>)
                        : <Typography.Text type="secondary">无</Typography.Text>}
                    </Space>
                  </div>
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 12, color: 'var(--zo-text-2)', marginBottom: 4 }}>
                      间接波及（上游链路，共 {(detail as any).related_topology.impact_count} 个节点）：
                    </div>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {(((detail as any).related_topology.affected || []) as string[]).join(' › ') || '无'}
                    </Typography.Text>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--zo-text-2)', marginBottom: 4 }}>它依赖的服务：</div>
                    <Space size={4} wrap>
                      {(((detail as any).related_topology.depends_on || []) as string[]).length
                        ? ((detail as any).related_topology.depends_on as string[]).map((x) => <Tag key={x}>{x}</Tag>)
                        : <Typography.Text type="secondary">无</Typography.Text>}
                    </Space>
                  </div>
                </>
              ) : (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  没有匹配到拓扑节点，或拓扑服务未接入 —— 影响面未知时不要凭空推断。
                </Typography.Text>
              )}
            </Card>
            <Card size="small" title="触发的处置预案">
              {(detail.playbook_runs ?? []).length ? (
                <Table
                  className="zo-table"
                  size="small"
                  rowKey={(r, i) => `${r.playbook}-${i}`}
                  pagination={false}
                  dataSource={detail.playbook_runs}
                  columns={[
                    { title: '预案', dataIndex: 'playbook', width: 180, ellipsis: true },
                    { title: '编排任务', dataIndex: 'job_name', width: 180, ellipsis: true },
                    {
                      title: '结果',
                      dataIndex: 'status',
                      width: 130,
                      render: v => (
                        <Tag color={v === 'triggered' ? 'green' : v === 'failed' ? 'red' : 'default'}>
                          {v === 'triggered' ? '已触发' : v === 'skipped_cooldown' ? '冷却跳过' : '触发失败'}
                        </Tag>
                      )
                    },
                    { title: '说明', dataIndex: 'error', ellipsis: true },
                    { title: '时间', dataIndex: 'at', width: 130, render: v => dayjs(v).format('MM-DD HH:mm') }
                  ]}
                />
              ) : (
                <Typography.Text type="secondary">
                  这条告警没有触发任何预案（没有匹配的绑定，或仍在冷却窗口内）
                </Typography.Text>
              )}
            </Card>

            <Card size="small" title="状态时间线">
              <Timeline
                items={(detail.events ?? []).map(e => ({
                  children: (
                    <span>
                      <Typography.Text strong>{e.kind}</Typography.Text>
                      {e.actor ? ` · ${e.actor}` : ''}
                      <Typography.Text type="secondary" style={{ marginLeft: 8 }}>
                        {dayjs(e.at).format('MM-DD HH:mm:ss')}
                      </Typography.Text>
                    </span>
                  )
                }))}
              />
            </Card>

            <Card size="small" title="推送记录">
              {(detail.notifications ?? []).length ? (
                <Table
                  className="zo-table"
                  size="small"
                  rowKey={(r, i) => `${r.channel}-${i}`}
                  pagination={false}
                  dataSource={detail.notifications}
                  columns={[
                    { title: '通道', dataIndex: 'channel', width: 100 },
                    {
                      title: '结果',
                      dataIndex: 'status',
                      width: 100,
                      render: v => (
                        <Tag color={v === 'sent' ? 'green' : v === 'failed' ? 'red' : 'default'}>{v}</Tag>
                      )
                    },
                    { title: '说明', dataIndex: 'error', ellipsis: true },
                    { title: '时间', dataIndex: 'at', width: 130, render: v => dayjs(v).format('MM-DD HH:mm') }
                  ]}
                />
              ) : (
                <Typography.Text type="secondary">没有推送记录</Typography.Text>
              )}
            </Card>
          </Space>
        ) : null}
      </Drawer>
    </Space>
  );
}
