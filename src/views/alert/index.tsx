import StatTile from '@/components/dashboard/StatTile';
import { CommandButton } from '@/components/ui';
import { fmtCount } from '@/utils';
import SilenceFromNoise from './SilenceFromNoise';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Checkbox,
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
  Tabs,
  Tag,
  Timeline,
  Tooltip,
  Typography,
  message
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  AlertOutlined,
  BellOutlined,
  FieldTimeOutlined,
  ReloadOutlined,
  RobotOutlined,
  ThunderboltOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import * as api from '@/service/api/alert';
import type { AlertRow, AlertStats } from '@/service/api/alert';
import { agentJsonFetch, currentActor } from '@/service/api/agent/client';
import { isHandledError } from '@/service/request';
import { useXiaomaStore } from '@/store/xiaoma';
import { useNavigate } from 'react-router';

/**
 * 告警中心。
 *
 * 布局层次（消除多表堆叠与列宽坍缩导致的相互干扰）：
 * 1. **首屏聚焦实时处置**：顶部 4 张实时态势指标 + 主工作区「告警列表」直达首屏，
 *    不再在主表上方堆叠多张次级分析表格与第二排指标卡。
 * 2. **表格列宽确定、禁止 0px 坍缩与跨格溢出**：告警内容、定位、关联上下文各自有明确宽度上限与单行截断，
 *    合并大量空置「—」的碎片列（种类 / 实体 / 影响 / 抑制 / 关联变更），让每一列信息密度均衡、互不遮挡。
 * 3. **次级分析归入底部治理面板**：进行中聚合事件、24h 噪声 Top、24h 质量度量统一由底部标签页切换，
 *    需要看哪一类就展开哪一类，与实时处置列表互不争抢视线。
 */

const KIND_LABEL: Record<string, string> = {
  metric_alert: '指标',
  cloud_event: '云事件',
  middleware_event: '中间件',
  log_anomaly: '日志',
  probe: '探测',
  job_failure: '任务',
  manual: '人工',
  unknown: '其他'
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
  if (row.silenced_until && dayjs(row.silenced_until).isAfter(dayjs())) {
    return (
      <Tooltip title={`静默至 ${dayjs(row.silenced_until).format('MM-DD HH:mm')}`}>
        <Tag color="default">静默中</Tag>
      </Tooltip>
    );
  }
  if (row.escalated_at) {
    return (
      <Tooltip title={`升级于 ${dayjs(row.escalated_at).format('MM-DD HH:mm')}`}>
        <Tag color="volcano">已升级</Tag>
      </Tooltip>
    );
  }
  if (row.ack_at) {
    return (
      <Tooltip title={`${row.ack_by} 于 ${dayjs(row.ack_at).format('MM-DD HH:mm')} 确认`}>
        <Tag color="green">已确认</Tag>
      </Tooltip>
    );
  }
  return <Tag color="orange">待确认</Tag>;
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
  const [kindFilter, setKindFilter] = useState<string | undefined>();
  const [onlyUnacked, setOnlyUnacked] = useState(false);
  const [keyword, setKeyword] = useState('');

  const [detail, setDetail] = useState<AlertRow | null>(null);
  const [noise, setNoise] = useState<api.NoiseRow[]>([]);
  const [noiseRow, setNoiseRow] = useState<api.NoiseRow | null>(null);
  const [metrics, setMetrics] = useState<api.AlertMetrics | null>(null);
  const [incidents, setIncidents] = useState<api.IncidentRow[]>([]);
  const [govTab, setGovTab] = useState<'incidents' | 'noise' | 'quality'>('noise');
  const autoPickedTab = useRef(false);
  const govRef = useRef<HTMLDivElement | null>(null);

  const doCloseIncident = useCallback(async (id: number) => {
    await api.closeIncident(id);
    api
      .listIncidents('open', 20)
      .then((r: { items?: api.IncidentRow[] }) => setIncidents(r.items ?? []))
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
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
      api
        .listIncidents('open', 20)
        .then((r: { items?: api.IncidentRow[] }) => {
          const items = r.items ?? [];
          setIncidents(items);
          if (!autoPickedTab.current && items.length > 0) {
            setGovTab('incidents');
            autoPickedTab.current = true;
          }
        })
        .catch(() => undefined);
    } catch (err) {
      if (!isHandledError(err)) message.error('加载告警失败');
    } finally {
      setLoading(false);
    }
  }, [statusTab, severity]);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return rows.filter(r => {
      if (kindFilter && (r.signal_kind || 'unknown') !== kindFilter) return false;
      if (onlyUnacked && (r.status === 'resolved' || Boolean(r.ack_at))) return false;
      if (!kw) return true;
      return [r.name, r.service, r.environment, r.summary, r.entity_id, r.entity_kind].some(v =>
        (v ?? '').toLowerCase().includes(kw)
      );
    });
  }, [rows, keyword, kindFilter, onlyUnacked]);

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
      await api.ackAlert(row.id, currentActor());
      message.success('已确认');
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('确认失败');
    }
  };

  const doSilence = async (row: AlertRow) => {
    try {
      await api.silenceAlert(row.id, 60, '页面静默 1 小时', currentActor());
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
      const r = await api.ackBatch(selectedIds, currentActor());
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
      const r = await api.silenceBatch(selectedIds, silenceMinutes, silenceReason, currentActor());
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

  const jumpToIncidents = () => {
    setGovTab('incidents');
    govRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const navigate = useNavigate();

  const promoteToAgentIncident = useCallback(
    async (payload: { alert_incident_id?: number; alert_id?: number }) => {
      try {
        const res = await agentJsonFetch<{ id: number; state: string; reused?: boolean }>(
          '/agent/api/incidents/from-alert',
          {
            method: 'POST',
            body: JSON.stringify(payload)
          }
        );
        message.success(res.reused ? `已跳转关联排障事件 #${res.id}` : `已创建协同排障事件 #${res.id}`);
        navigate(`/agent/console?incident=${res.id}`);
      } catch (err) {
        message.error(err instanceof Error ? err.message : '升级排障事件失败');
      }
    },
    [navigate]
  );

  const diagnoseWithXiaoma = useCallback(async (row: AlertRow) => {
    let full = row;
    try {
      full = await api.getAlert(row.id);
    } catch {
      // 单条拉取失败时退回行内已有字段
    }
    const changes = (full.related_changes ?? [])
      .map(c => `#${c.task_id} ${c.deployment || ''} ${c.version || ''} [${c.status}]`)
      .join('；');
    const topo = full.related_topology;
    const evidenceLines = [
      `- 告警 ID / 名称：#${full.id} ${full.name}（级别 ${full.severity}，状态 ${full.status}，重复 ${full.repeat_count} 次）`,
      `- 服务 / 环境：${full.service || '—'} / ${full.environment || '—'}（种类：${KIND_LABEL[full.signal_kind as string] ?? full.signal_kind ?? '—'}）`,
      full.entity_kind || full.entity_id ? `- 关联实体：${[full.entity_kind, full.entity_id].filter(Boolean).join(':')}` : '',
      full.summary ? `- 摘要：${full.summary}` : '',
      full.description ? `- 描述：${full.description.slice(0, 300)}` : '',
      changes ? `- 窗口内关联发布变更：${changes}` : '- 窗口内关联发布变更：无',
      topo?.impact_count ? `- 拓扑直接波及服务：${(topo.affected_direct || []).join('、') || topo.impact_count}` : ''
    ].filter(Boolean);

    useXiaomaStore.getState().setPendingDiagnosis({
      source: 'alert',
      alert_id: full.id,
      service: full.service || undefined,
      question: `请结合平台知识库 SOP 与告警/发布/调度工具排查告警「${full.name}」（#${full.id}），分析根因并给出可验证的处置步骤。`,
      evidence: evidenceLines.join('\n')
    });
  }, []);

  const columns: ColumnsType<AlertRow> = [
    {
      title: '级别',
      dataIndex: 'severity',
      width: 64,
      render: sevTag
    },
    {
      title: '告警内容',
      dataIndex: 'name',
      render: (_, r) => {
        const kindText = KIND_LABEL[r.signal_kind as string] ?? r.signal_kind;
        const topo = r.related_topology;
        const impactCount = Number(topo?.impact_count ?? 0);
        const changeCount = r.related_changes?.length ?? 0;
        const hasFailedChange = (r.related_changes ?? []).some(c => c.status === 'FAILED');

        return (
          <div style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'nowrap' }}>
              <a
                onClick={() => openDetail(r)}
                style={{
                  fontWeight: 600,
                  color: 'var(--zo-text-1)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  flex: '0 1 auto',
                  minWidth: 0
                }}
                title={r.name}
              >
                {r.name}
              </a>
              {kindText && kindText !== '—' ? (
                <span
                  style={{
                    flex: 'none',
                    fontSize: 11,
                    lineHeight: '18px',
                    padding: '0 6px',
                    borderRadius: 4,
                    background: 'var(--zo-surface-2)',
                    color: 'var(--zo-text-2)',
                    border: '1px solid var(--zo-border)'
                  }}
                >
                  {kindText}
                </span>
              ) : null}
              {impactCount > 0 ? (
                <Tooltip title={`依赖它的服务：${(topo?.affected_direct || []).join('、') || '—'}`}>
                  <Tag color="orange" style={{ marginInlineEnd: 0, flex: 'none' }}>
                    影响 {impactCount}
                  </Tag>
                </Tooltip>
              ) : null}
              {changeCount > 0 ? (
                <Tooltip title={r.related_changes.map(c => `#${c.task_id} ${c.status} ${c.version}`).join('；')}>
                  <Tag color={hasFailedChange ? 'red' : 'blue'} style={{ marginInlineEnd: 0, flex: 'none' }}>
                    变更 {changeCount}
                    {hasFailedChange ? '·失败' : ''}
                  </Tag>
                </Tooltip>
              ) : null}
              {r.suppressed_by ? (
                <Tooltip
                  title={`被「${r.suppressed_by_name || `#${r.suppressed_by}`}」抑制：仍正常入库，不单独推送通知`}
                >
                  <Tag color="default" style={{ marginInlineEnd: 0, flex: 'none' }}>
                    被抑制
                  </Tag>
                </Tooltip>
              ) : null}
            </div>
            {r.summary ? (
              <Tooltip title={r.summary} placement="topLeft" mouseEnterDelay={0.35}>
                <div
                  style={{
                    marginTop: 2,
                    fontSize: 12,
                    color: 'var(--zo-text-2)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {r.summary}
                </div>
              </Tooltip>
            ) : null}
          </div>
        );
      }
    },
    {
      title: '服务 / 实体',
      dataIndex: 'service',
      width: 156,
      render: (_, r) => {
        const hasSvc = Boolean(r.service && r.service !== '-');
        const hasEnv = Boolean(r.environment && r.environment !== '-');
        const entityText =
          r.entity_kind || r.entity_id
            ? [r.entity_kind, r.entity_id].filter(Boolean).join(':')
            : '';

        if (!hasSvc && !entityText) {
          return <span style={{ color: 'var(--zo-text-3)' }}>—</span>;
        }

        const primary = hasSvc ? r.service : entityText;
        const secondary = hasSvc && entityText && entityText !== r.service ? entityText : '';

        return (
          <div style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                minWidth: 0,
                overflow: 'hidden'
              }}
            >
              <span
                style={{
                  fontWeight: 500,
                  color: 'var(--zo-text-1)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
                title={primary}
              >
                {primary}
              </span>
              {hasEnv ? (
                <span
                  style={{
                    flex: 'none',
                    fontSize: 11,
                    color: 'var(--zo-text-3)',
                    fontFamily: 'var(--zb-font-mono)'
                  }}
                >
                  {r.environment}
                </span>
              ) : null}
            </div>
            {secondary ? (
              <div
                style={{
                  marginTop: 2,
                  fontSize: 12,
                  color: 'var(--zo-text-3)',
                  fontFamily: 'var(--zb-font-mono)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
                title={secondary}
              >
                {secondary}
              </div>
            ) : null}
          </div>
        );
      }
    },
    {
      title: '状态',
      width: 88,
      render: (_, r) => <span style={{ whiteSpace: 'nowrap' }}>{statusTag(r)}</span>
    },
    {
      title: '重复',
      dataIndex: 'repeat_count',
      width: 84,
      align: 'right',
      sorter: (a, b) => (a.repeat_count ?? 0) - (b.repeat_count ?? 0),
      render: (v: number) => (
        <Tooltip title={v >= 10000 ? `累计触发 ${v.toLocaleString()} 次` : undefined}>
          <span
            style={{
              fontVariantNumeric: 'tabular-nums',
              fontFamily: 'var(--zb-font-mono)',
              whiteSpace: 'nowrap',
              fontWeight: v >= 100 ? 600 : 400
            }}
          >
            {v != null ? v.toLocaleString() : '—'}
          </span>
        </Tooltip>
      )
    },
    {
      title: '最近发生',
      dataIndex: 'last_seen_at',
      width: 128,
      sorter: (a, b) => dayjs(a.last_seen_at).valueOf() - dayjs(b.last_seen_at).valueOf(),
      render: v => (
        <span
          style={{
            fontVariantNumeric: 'tabular-nums',
            fontFamily: 'var(--zb-font-mono)',
            fontSize: 12,
            whiteSpace: 'nowrap',
            color: 'var(--zo-text-2)'
          }}
        >
          {dayjs(v).format('MM-DD HH:mm:ss')}
        </span>
      )
    },
    {
      title: '操作',
      width: 164,
      fixed: 'right',
      render: (_, r) => (
        <Space size={2} style={{ whiteSpace: 'nowrap' }}>
          <Button type="link" size="small" style={{ paddingInline: 4 }} onClick={() => openDetail(r)}>
            详情
          </Button>
          <Button
            type="link"
            size="small"
            style={{ paddingInline: 4, color: 'var(--zb-xiaoma)' }}
            onClick={() => void diagnoseWithXiaoma(r)}
          >
            排障
          </Button>
          {r.status === 'firing' && !r.ack_at ? (
            <Button type="link" size="small" style={{ paddingInline: 4 }} onClick={() => doAck(r)}>
              确认
            </Button>
          ) : null}
          {r.status === 'firing' && !(r.silenced_until && dayjs(r.silenced_until).isAfter(dayjs())) ? (
            <Button type="link" size="small" style={{ paddingInline: 4 }} onClick={() => doSilence(r)}>
              静默
            </Button>
          ) : null}
        </Space>
      )
    }
  ];

  const total24h = stats?.last_24h
    ? stats.last_24h.reduce((s, x) => s + (x.total ?? 0), 0)
    : null;
  const p0Count = stats?.open_by_severity?.P0 ?? 0;
  const p1Count = stats?.open_by_severity?.P1 ?? 0;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {/* 1. 顶部实时态势 KPI（首屏一眼判断紧迫度） */}
      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <StatTile
            label="未恢复告警"
            value={stats?.open ?? '—'}
            tone={p0Count > 0 ? 'danger' : (stats?.open ?? 0) > 0 ? 'warn' : undefined}
            hint={
              p0Count || p1Count
                ? `P0 ${p0Count} 条 · P1 ${p1Count} 条`
                : '当前活跃告警总数'
            }
          />
        </Col>
        <Col xs={12} md={6}>
          <StatTile
            label="待确认"
            value={stats?.unacked ?? '—'}
            tone={(stats?.unacked ?? 0) > 0 ? 'warn' : undefined}
            hint="含已升级 / 静默未认领"
          />
        </Col>
        <Col xs={12} md={6}>
          <StatTile
            label="静默中"
            value={stats?.silenced ?? '—'}
            hint="暂停外部通知 · 仍入库"
          />
        </Col>
        <Col xs={12} md={6}>
          <StatTile
            label="近 24 小时信号"
            value={total24h !== null ? fmtCount(total24h) : '—'}
            hint={
              metrics
                ? `确认 ${metrics.mtta_minutes}m · 恢复 ${metrics.mttr_minutes}m`
                : '含已恢复告警'
            }
          />
        </Col>
      </Row>

      {/* 2. 主工作区：告警列表（置于首屏核心位置，工具栏与批量操作分层，互不挤压） */}
      <Card
        size="small"
        title={
          <Space size={8}>
            <BellOutlined />
            <span>告警列表</span>
            <span
              style={{
                fontSize: 12,
                fontWeight: 400,
                color: 'var(--zo-text-3)',
                fontFamily: 'var(--zb-font-mono)'
              }}
            >
              {fmtCount(filtered.length)} 条
            </span>
          </Space>
        }
        extra={
          <Space size={8} wrap>
            {incidents.length > 0 ? (
              <Button
                size="small"
                type="default"
                icon={<AlertOutlined style={{ color: 'var(--zo-warning)' }} />}
                onClick={jumpToIncidents}
              >
                进行中事件 ({incidents.length})
              </Button>
            ) : null}
            <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>
              刷新
            </Button>
          </Space>
        }
      >
        {/* 独立筛选工具栏：左右分区，避免塞进 Card Header 导致标题与控件挤压折行 */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            paddingBottom: 12,
            marginBottom: 12,
            borderBottom: '1px solid var(--zo-border)'
          }}
        >
          <Space size={8} wrap>
            <Segmented
              size="small"
              value={statusTab}
              onChange={v => {
                setStatusTab(v as 'firing' | 'resolved' | 'all');
                setSelectedIds([]);
              }}
              options={[
                { label: '未恢复', value: 'firing' },
                { label: '已恢复', value: 'resolved' },
                { label: '全部', value: 'all' }
              ]}
            />
            <Select
              size="small"
              allowClear
              placeholder="全部级别"
              style={{ width: 104 }}
              value={severity}
              onChange={setSeverity}
              options={[
                { label: 'P0 紧急', value: 'P0' },
                { label: 'P1 重要', value: 'P1' },
                { label: 'P2 一般', value: 'P2' }
              ]}
            />
            <Select
              size="small"
              allowClear
              placeholder="信号种类"
              style={{ width: 112 }}
              value={kindFilter}
              onChange={setKindFilter}
              options={Object.entries(KIND_LABEL).map(([value, label]) => ({ label, value }))}
            />
            {statusTab !== 'resolved' ? (
              <Checkbox
                checked={onlyUnacked}
                onChange={e => setOnlyUnacked(e.target.checked)}
                style={{ fontSize: 12, color: 'var(--zo-text-2)', marginInlineStart: 4 }}
              >
                仅看待确认
              </Checkbox>
            ) : null}
          </Space>

          <Space size={8} wrap>
            <CommandButton
              defaultOpen
              size="sm"
              shortcut={null}
              width={240}
              placeholder="搜索告警名 / 服务 / 实体 / 摘要"
              onSearch={setKeyword}
              onChange={v => {
                if (!v) setKeyword('');
              }}
            />
            {severity || kindFilter || onlyUnacked || keyword ? (
              <Button
                size="small"
                type="text"
                onClick={() => {
                  setSeverity(undefined);
                  setKindFilter(undefined);
                  setOnlyUnacked(false);
                  setKeyword('');
                }}
              >
                重置筛选
              </Button>
            ) : null}
          </Space>
        </div>

        {/* 独立批量操作条：勾选时出现，不挤占筛选栏空间 */}
        {selectedIds.length > 0 ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
              padding: '8px 12px',
              marginBottom: 12,
              borderRadius: 6,
              background: 'var(--zo-surface-2)',
              border: '1px solid var(--zo-border)'
            }}
          >
            <span style={{ fontSize: 12, color: 'var(--zo-text-1)', fontWeight: 500 }}>
              已选择 <b style={{ fontFamily: 'var(--zb-font-mono)' }}>{selectedIds.length}</b> 条未恢复告警
            </span>
            <Space size={8}>
              <Button size="small" type="primary" loading={batchBusy} onClick={batchAck}>
                批量确认
              </Button>
              <Button size="small" loading={batchBusy} onClick={() => setSilenceOpen(true)}>
                批量静默
              </Button>
              <Button size="small" type="text" onClick={() => setSelectedIds([])}>
                取消选择
              </Button>
            </Space>
          </div>
        ) : null}

        <Table<AlertRow>
          className="zo-table"
          size="small"
          tableLayout="fixed"
          rowKey="id"
          loading={loading}
          columns={columns}
          rowSelection={{
            columnWidth: 40,
            selectedRowKeys: selectedIds,
            onChange: keys => setSelectedIds(keys as number[]),
            preserveSelectedRowKeys: false,
            getCheckboxProps: r => ({ disabled: r.status === 'resolved' })
          }}
          dataSource={filtered}
          scroll={{ x: 960 }}
          pagination={{
            pageSize: 15,
            showSizeChanger: true,
            pageSizeOptions: [15, 30, 50, 100],
            showTotal: t => `共 ${fmtCount(t)} 条`
          }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  severity || kindFilter || onlyUnacked || keyword
                    ? '当前筛选条件下没有匹配的告警'
                    : '没有告警。没消息就是好消息——但也确认一下告警源是否接通'
                }
              />
            )
          }}
        />
      </Card>

      {/* 3. 次级关联与治理面板：单卡片 Tabs 承载，消除多表垂直堆叠干扰 */}
      <div ref={govRef}>
        <Card size="small">
          <Tabs
            size="small"
            activeKey={govTab}
            onChange={k => setGovTab(k as 'incidents' | 'noise' | 'quality')}
            tabBarExtraContent={
              <span style={{ fontSize: 12, color: 'var(--zo-text-3)' }}>
                {govTab === 'noise'
                  ? '按翻转次数排序 · 反复抖动应修规则阈值，而非逐条确认'
                  : govTab === 'incidents'
                    ? '同一服务 30 分钟内的告警自动归并为一件事，成员全恢复后自动关闭'
                    : '确认时延偏高 → 通知未触达；短命占比偏高 → 规则阈值过敏'}
              </span>
            }
            items={[
              {
                key: 'noise',
                label: (
                  <Space size={6}>
                    <ThunderboltOutlined />
                    <span>噪声 Top（近 24 小时）</span>
                    {noise.length > 0 ? (
                      <span style={{ fontSize: 11, color: 'var(--zo-text-3)', fontFamily: 'var(--zb-font-mono)' }}>
                        ({Math.min(noise.length, 6)})
                      </span>
                    ) : null}
                  </Space>
                ),
                children:
                  noise.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="近 24 小时没有反复报的告警" />
                  ) : (
                    <Table<api.NoiseRow>
                      className="zo-table"
                      size="small"
                      rowKey={r => `${r.service}-${r.name}-${r.severity}`}
                      dataSource={noise.slice(0, 6)}
                      scroll={{ x: 'max-content' }}
                      pagination={false}
                      columns={[
                        {
                          title: '告警规则',
                          dataIndex: 'name',
                          width: 340,
                          render: (v: string, r) => (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: 316 }}>
                              <span style={{ flex: 'none' }}>{sevTag(r.severity)}</span>
                              <span
                                style={{
                                  fontWeight: 500,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap'
                                }}
                                title={v}
                              >
                                {v}
                              </span>
                              {r.ever_flapping ? (
                                <Tag color="orange" style={{ marginInlineEnd: 0, flex: 'none' }}>
                                  抖动
                                </Tag>
                              ) : null}
                            </div>
                          )
                        },
                        {
                          title: '服务',
                          dataIndex: 'service',
                          width: 180,
                          ellipsis: true,
                          render: (v: string) => v || '—'
                        },
                        {
                          title: '状态翻转',
                          dataIndex: 'total_flips',
                          width: 100,
                          align: 'right',
                          render: (v: number) => (
                            <span style={{ fontFamily: 'var(--zb-font-mono)', fontWeight: v > 0 ? 600 : 400 }}>
                              {v > 0 ? v.toLocaleString() : '0'}
                            </span>
                          )
                        },
                        {
                          title: '累计信号',
                          dataIndex: 'total_signals',
                          width: 110,
                          align: 'right',
                          render: (v: number) => (
                            <span style={{ fontFamily: 'var(--zb-font-mono)' }}>
                              {v != null ? v.toLocaleString() : '0'}
                            </span>
                          )
                        },
                        {
                          title: '告警条数',
                          dataIndex: 'occurrences',
                          width: 96,
                          align: 'right',
                          render: (v: number) => (
                            <span style={{ fontFamily: 'var(--zb-font-mono)' }}>
                              {v != null ? v.toLocaleString() : '0'}
                            </span>
                          )
                        },
                        {
                          title: '治理操作',
                          width: 110,
                          fixed: 'right',
                          render: (_: unknown, r) => (
                            <Button size="small" onClick={() => setNoiseRow(r)}>
                              静默规则
                            </Button>
                          )
                        }
                      ]}
                    />
                  )
              },
              {
                key: 'incidents',
                label: (
                  <Space size={6}>
                    <AlertOutlined />
                    <span>进行中事件</span>
                    {incidents.length > 0 ? <Badge count={incidents.length} size="small" /> : null}
                  </Space>
                ),
                children:
                  incidents.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前没有进行中的聚合事件" />
                  ) : (
                    <Table<api.IncidentRow>
                      className="zo-table"
                      size="small"
                      rowKey="id"
                      scroll={{ x: 'max-content' }}
                      pagination={false}
                      dataSource={incidents}
                      columns={[
                        {
                          title: '聚合事件',
                          dataIndex: 'title',
                          width: 320,
                          render: (v: string, r) => (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, maxWidth: 296 }}>
                              <span
                                className={`zo-dot zo-dot-${(r.severity || 'P2').toLowerCase()}`}
                                style={{ width: 6, height: 6, borderRadius: 3, display: 'inline-block', flex: 'none' }}
                              />
                              <span
                                style={{
                                  fontWeight: 500,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap'
                                }}
                                title={v}
                              >
                                {v}
                              </span>
                              <span
                                style={{
                                  fontSize: 12,
                                  color: 'var(--zo-text-3)',
                                  fontFamily: 'var(--zb-font-mono)',
                                  flex: 'none'
                                }}
                              >
                                {r.service || '—'}/{r.environment || '—'}
                              </span>
                            </div>
                          )
                        },
                        {
                          title: '告警统计',
                          width: 160,
                          render: (_, r) => (
                            <span style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                              共 {fmtCount(r.alert_count)} 条
                              {r.open_count ? ` · 未恢复 ${fmtCount(r.open_count)}` : ' · 全部恢复'}
                            </span>
                          )
                        },
                        {
                          title: '成员告警',
                          width: 280,
                          render: (_, r) => {
                            const names = (r.alerts ?? []).map(a => a.name);
                            const summaryText =
                              names.slice(0, 3).join('、') + (names.length > 3 ? ` 等 ${names.length} 条` : '');
                            return (
                              <Tooltip title={names.join('、') || undefined}>
                                <div
                                  style={{
                                    maxWidth: 256,
                                    fontSize: 12,
                                    color: 'var(--zo-text-2)',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap'
                                  }}
                                >
                                  {summaryText || '—'}
                                </div>
                              </Tooltip>
                            );
                          }
                        },
                        {
                          title: '最近活动',
                          dataIndex: 'last_seen_at',
                          width: 148,
                          render: (v: string) => (
                            <span
                              style={{
                                fontSize: 12,
                                fontFamily: 'var(--zb-font-mono)',
                                whiteSpace: 'nowrap',
                                color: 'var(--zo-text-2)'
                              }}
                            >
                              {dayjs(v).format('MM-DD HH:mm')}
                            </span>
                          )
                        },
                        {
                          title: '操作',
                          width: 176,
                          fixed: 'right',
                          render: (_, r) => (
                            <Space size={4} style={{ whiteSpace: 'nowrap' }}>
                              <Button
                                size="small"
                                type="link"
                                style={{ paddingInline: 4 }}
                                onClick={() => void promoteToAgentIncident({ alert_incident_id: r.id })}
                              >
                                升级排障
                              </Button>
                              <Popconfirm
                                title="关闭这个事件？"
                                description="成员告警不受影响，只是不再计入事件"
                                onConfirm={() => doCloseIncident(r.id)}
                              >
                                <Button size="small" type="link" style={{ paddingInline: 4 }}>
                                  关闭
                                </Button>
                              </Popconfirm>
                            </Space>
                          )
                        }
                      ]}
                    />
                  )
              },
              {
                key: 'quality',
                label: (
                  <Space size={6}>
                    <FieldTimeOutlined />
                    <span>质量度量（近 24 小时）</span>
                  </Space>
                ),
                children: (
                  <Row gutter={[12, 12]}>
                    <Col xs={12} md={6}>
                      <StatTile
                        label="平均确认时延 (MTTA)"
                        value={metrics ? `${metrics.mtta_minutes} 分钟` : '—'}
                        hint="starts_at → ack_at"
                      />
                    </Col>
                    <Col xs={12} md={6}>
                      <StatTile
                        label="平均恢复时延 (MTTR)"
                        value={metrics ? `${metrics.mttr_minutes} 分钟` : '—'}
                        hint="starts_at → ends_at"
                      />
                    </Col>
                    <Col xs={12} md={6}>
                      <StatTile
                        label="短命告警占比"
                        value={metrics ? `${(metrics.short_lived_ratio * 100).toFixed(0)}%` : '—'}
                        hint="5 分钟内自愈，偏高＝阈值过敏"
                      />
                    </Col>
                    <Col xs={12} md={6}>
                      <StatTile
                        label="被抑制占比"
                        value={metrics ? `${(metrics.suppressed_ratio * 100).toFixed(0)}%` : '—'}
                        hint={metrics ? `单条平均重复 ${metrics.avg_repeat} 次` : '父告警压住的比例'}
                      />
                    </Col>
                  </Row>
                )
              }
            ]}
          />
        </Card>
      </div>

      <SilenceFromNoise row={noiseRow} onClose={() => setNoiseRow(null)} onDone={load} />

      <Modal
        open={silenceOpen}
        title={`批量静默 ${selectedIds.length} 条告警`}
        okText="静默"
        okButtonProps={{ loading: batchBusy }}
        onOk={batchSilence}
        onCancel={() => setSilenceOpen(false)}
        destroyOnHidden
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div>
            <div className="zo-text-caption" style={{ marginBottom: 4 }}>
              静默时长
            </div>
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
            <div className="zo-text-caption" style={{ marginBottom: 4 }}>
              原因（会记进事件流）
            </div>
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
        extra={
          detail ? (
            <Space size={8}>
              <Button
                size="small"
                onClick={() => void promoteToAgentIncident({ alert_id: detail.id })}
              >
                升级为排障事件
              </Button>
              <Button
                size="small"
                icon={<RobotOutlined />}
                onClick={() => void diagnoseWithXiaoma(detail)}
              >
                小马协同排障
              </Button>
            </Space>
          ) : null
        }
        title={
          detail ? (
            <Space>
              {sevTag(detail.severity)}
              <span>{detail.name}</span>
              <Badge
                status={detail.status === 'firing' ? 'error' : 'success'}
                text={detail.status === 'firing' ? '未恢复' : '已恢复'}
              />
            </Space>
          ) : null
        }
      >
        {detail ? (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="服务">{detail.service || '-'}</Descriptions.Item>
              <Descriptions.Item label="环境">{detail.environment || '-'}</Descriptions.Item>
              <Descriptions.Item label="信号种类">
                {KIND_LABEL[detail.signal_kind as string] ?? detail.signal_kind ?? '—'}
              </Descriptions.Item>
              <Descriptions.Item label="关联实体">
                {detail.entity_kind || detail.entity_id
                  ? [detail.entity_kind, detail.entity_id].filter(Boolean).join(':')
                  : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="首次触发">
                {dayjs(detail.starts_at).format('YYYY-MM-DD HH:mm:ss')}
              </Descriptions.Item>
              <Descriptions.Item label="恢复时间">
                {detail.ends_at ? dayjs(detail.ends_at).format('YYYY-MM-DD HH:mm:ss') : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="重复次数">
                {detail.repeat_count?.toLocaleString?.() ?? detail.repeat_count}
              </Descriptions.Item>
              <Descriptions.Item label="确认状态">
                {detail.ack_at ? `${detail.ack_by} · ${dayjs(detail.ack_at).format('MM-DD HH:mm')}` : '未确认'}
              </Descriptions.Item>
              {(detail as any).suppressed_by ? (
                <Descriptions.Item label="抑制关系" span={2}>
                  被「{(detail as any).suppressed_by_name || `#${(detail as any).suppressed_by}`}」抑制
                  <span style={{ color: 'var(--zo-text-3)', marginLeft: 8 }}>（不单独通知）</span>
                </Descriptions.Item>
              ) : (detail as any).suppressed_children ? (
                <Descriptions.Item label="抑制关系" span={2}>
                  压住 {(detail as any).suppressed_children} 条子告警
                </Descriptions.Item>
              ) : null}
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
                  scroll={{ x: 'max-content' }}
                  pagination={false}
                  dataSource={detail.related_changes}
                  columns={[
                    { title: '任务', dataIndex: 'task_id', width: 80, render: v => `#${v}` },
                    { title: '部署', dataIndex: 'deployment', width: 160, ellipsis: true },
                    { title: '版本', dataIndex: 'version', width: 140, ellipsis: true },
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

            <Card size="small" title="影响面（拓扑）">
              {(detail as any).related_topology ? (
                <>
                  <Space size={8} wrap style={{ marginBottom: 8 }}>
                    <Tooltip title="点击跳转到业务服务拓扑并聚焦此节点">
                      <Tag
                        color="blue"
                        style={{ cursor: 'pointer' }}
                        onClick={() =>
                          navigate(
                            `/agent/topology?view=business&focus=${encodeURIComponent(
                              String((detail as any).related_topology.node || '')
                            )}`
                          )
                        }
                      >
                        {(detail as any).related_topology.node_title || (detail as any).related_topology.node} ↗
                      </Tag>
                    </Tooltip>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      节点状态：{(detail as any).related_topology.state || '未知'} · 计算于{' '}
                      {(detail as any).related_topology.checked_at}
                    </Typography.Text>
                  </Space>
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 12, color: 'var(--zo-text-2)', marginBottom: 4 }}>
                      直接依赖它（会被影响）：
                    </div>
                    <Space size={4} wrap>
                      {(((detail as any).related_topology.affected_direct || []) as string[]).length ? (
                        ((detail as any).related_topology.affected_direct as string[]).map(x => <Tag key={x}>{x}</Tag>)
                      ) : (
                        <Typography.Text type="secondary">无</Typography.Text>
                      )}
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
                      {(((detail as any).related_topology.depends_on || []) as string[]).length ? (
                        ((detail as any).related_topology.depends_on as string[]).map(x => <Tag key={x}>{x}</Tag>)
                      ) : (
                        <Typography.Text type="secondary">无</Typography.Text>
                      )}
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
                  scroll={{ x: 'max-content' }}
                  pagination={false}
                  dataSource={detail.playbook_runs}
                  columns={[
                    { title: '预案', dataIndex: 'playbook', width: 160, ellipsis: true },
                    { title: '编排任务', dataIndex: 'job_name', width: 160, ellipsis: true },
                    {
                      title: '结果',
                      dataIndex: 'status',
                      width: 120,
                      render: v => (
                        <Tag color={v === 'triggered' ? 'green' : v === 'failed' ? 'red' : 'default'}>
                          {v === 'triggered' ? '已触发' : v === 'skipped_cooldown' ? '冷却跳过' : '触发失败'}
                        </Tag>
                      )
                    },
                    { title: '说明', dataIndex: 'error', width: 180, ellipsis: true },
                    { title: '时间', dataIndex: 'at', width: 120, render: v => dayjs(v).format('MM-DD HH:mm') }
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
                  scroll={{ x: 'max-content' }}
                  pagination={false}
                  dataSource={detail.notifications}
                  columns={[
                    { title: '通道', dataIndex: 'channel', width: 110 },
                    {
                      title: '结果',
                      dataIndex: 'status',
                      width: 100,
                      render: v => (
                        <Tag color={v === 'sent' ? 'green' : v === 'failed' ? 'red' : 'default'}>{v}</Tag>
                      )
                    },
                    { title: '说明', dataIndex: 'error', width: 240, ellipsis: true },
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
