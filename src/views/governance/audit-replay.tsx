import { CommandButton } from '@/components/ui';
import { fmtCount } from '@/utils';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Descriptions, Drawer, Empty, Input, Space, Table, Tag, Timeline, Tooltip, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import * as api from '@/service/api/agent/audit';

/**
 * 审计回放（平台治理 → 审计回放）
 *
 * 和另外两个审计页面的分工：
 * - 全局日志（网关）：请求级——谁调了哪个接口、状态码、耗时（含被 403 拦下的）；
 * - 操作审计（CICD）：业务动作——发布了什么、重启了哪个 Pod；
 * - 这里：**一次 AI 调用链的时序**——模型想干什么（llm_call）→ 调了哪个工具（tool_call）
 *   → 是否需要审批（approval）→ 结果与验证（verify_status / exec_state）。
 *
 * 为什么这个页面必要：另外两张表都是平的，回答不了「这次事故里 AI 先做了什么、后做了什么」。
 * 偏偏写操作出问题时，第一句话永远是「当时它到底做了几步」。
 */

const RISK_COLOR: Record<string, string> = { read: 'default', write: 'orange', destructive: 'red' };
const VERIFY_COLOR: Record<string, string> = {
  verified: 'green', failed: 'red', error: 'volcano', verify_error: 'volcano', unverified: 'gold', 'n/a': 'default'
};
const EXEC_COLOR: Record<string, string> = { done: 'green', failed: 'red', unknown: 'gold', inflight: 'blue' };

function fmt(v?: string | null) {
  if (!v) return '-';
  const d = dayjs(v);
  return d.isValid() ? d.format('MM-DD HH:mm:ss') : String(v);
}

function pretty(v: unknown) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') {
    try {
      return JSON.stringify(JSON.parse(v), null, 2);
    } catch {
      return v;
    }
  }
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

export default function AuditReplay() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<api.TraceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<api.TraceDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listTraces({ limit: 50, q, since_days: 7 });
      setRows(res.items ?? []);
    } catch (e) {
      if (!(e instanceof Error && e.message.includes('401'))) {
        message.error(e instanceof Error ? e.message : '加载失败');
      }
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    void load();
  }, [load]);

  const openTrace = useCallback(async (traceId: string) => {
    setDetailLoading(true);
    setDetail(null);
    try {
      setDetail(await api.getTraceDetail(traceId));
    } catch (e) {
      message.error(e instanceof Error ? e.message : '详情加载失败');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const columns: ColumnsType<api.TraceRow> = [
    {
      title: '调用链',
      dataIndex: 'trace_id',
      width: 190,
      render: (v: string) => (
        <Typography.Text copyable={{ text: v }} style={{ fontSize: 12, fontFamily: 'ui-monospace, Menlo, monospace' }}>
          {v}
        </Typography.Text>
      )
    },
    { title: '开始', dataIndex: 'started_at', width: 118, render: (v: string) => fmt(v) },
    {
      title: '身份',
      dataIndex: 'agent_identity',
      width: 96,
      render: (v: string) => (v ? <Tag>{v}</Tag> : <span style={{ color: 'var(--zb-text-3)' }}>未知</span>)
    },
    {
      title: '工具调用',
      dataIndex: 'calls',
      width: 110,
      render: (_: number, r) => (
        <Space size={4}>
          <span>{fmtCount(r.calls)}</span>
          {r.writes > 0 && <Tag color="orange">写 {fmtCount(r.writes)}</Tag>}
        </Space>
      )
    },
    {
      title: '异常',
      width: 180,
      render: (_: unknown, r) => (
        <Space size={4}>
          {r.verify_failed > 0 && (
            <Tooltip title="写操作执行成功但回查未通过：可能没真正生效">
              <Tag color="red">验证失败 {r.verify_failed}</Tag>
            </Tooltip>
          )}
          {r.inflight > 0 && (
            <Tooltip title="执行到一半没补结果：用 reconcile_cli 对账">
              <Tag color="gold">未结账 {r.inflight}</Tag>
            </Tooltip>
          )}
          {r.verify_failed === 0 && r.inflight === 0 && <span style={{ color: 'var(--zb-text-3)' }}>—</span>}
        </Space>
      )
    },
    { title: '目标', dataIndex: 'goal', ellipsis: true, render: (v: string) => v || <span style={{ color: 'var(--zb-text-3)' }}>（未记录目标）</span> },
    { title: '状态', dataIndex: 'status', width: 90, render: (v: string) => <Tag>{v || '-'}</Tag> },
    {
      title: '',
      width: 70,
      render: (_: unknown, r) => (
        <Button size="small" type="link" onClick={() => void openTrace(r.trace_id)}>
          回放
        </Button>
      )
    }
  ];

  const timeline = detail
    ? [
        ...detail.calls.map(c => ({
          ts: c.created_at,
          kind: 'call',
          node: (
            <div>
              <Space size={6} wrap>
                <Tag color="blue">工具</Tag>
                <b>
                  {c.tool} · {((c.args as Record<string, unknown>)?.action as string) || '-'}
                </b>
                <Tag color={RISK_COLOR[c.risk] || 'default'}>{c.risk}</Tag>
                {c.dry_run && <Tag>dry-run</Tag>}
                <Tag color={VERIFY_COLOR[c.verify_status || 'n/a'] || 'default'}>
                  验证 {c.verify_status || '未验证'}
                </Tag>
                <Tag color={EXEC_COLOR[c.exec_state || ''] || 'default'}>{c.exec_state || '-'}</Tag>
                <span style={{ color: 'var(--zb-text-3)', fontSize: 12 }}>{fmt(c.created_at)} · {c.duration_ms ?? 0}ms</span>
              </Space>
              {c.error && <div style={{ color: 'var(--zb-danger)', fontSize: 12, marginTop: 4 }}>{c.error}</div>}
              <details style={{ marginTop: 6 }}>
                <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--zb-text-2)' }}>参数 / 结果</summary>
                <pre style={preStyle}>{pretty(c.args)}</pre>
                <pre style={preStyle}>{pretty(c.result)}</pre>
              </details>
            </div>
          )
        })),
        ...detail.llm_calls.map(l => ({
          ts: l.created_at,
          kind: 'llm',
          node: (
            <div>
              <Space size={6} wrap>
                <Tag color="purple">模型</Tag>
                <b>{l.model || '-'}</b>
                <span style={{ color: 'var(--zb-text-3)', fontSize: 12 }}>
                  {fmt(l.created_at)} · {l.latency_ms ?? 0}ms · in {l.prompt_tokens ?? 0} / out {l.completion_tokens ?? 0} · ¥{l.cost ?? 0}
                </span>
              </Space>
              {l.error && <div style={{ color: 'var(--zb-danger)', fontSize: 12 }}>{l.error}</div>}
            </div>
          )
        })),
        ...detail.approvals.map(a => ({
          ts: a.decided_at || a.created_at,
          kind: 'approval',
          node: (
            <div>
              <Space size={6} wrap>
                <Tag color="cyan">审批</Tag>
                <b>
                  {a.tool}.{a.action}
                </b>
                <Tag color={a.status === 'approved' ? 'green' : a.status === 'rejected' ? 'red' : 'gold'}>{a.status}</Tag>
                <span style={{ color: 'var(--zb-text-3)', fontSize: 12 }}>
                  申请人 {a.requested_by || '-'} · 决定人 {a.decided_by || '-'} · {fmt(a.decided_at)}
                </span>
              </Space>
              <pre style={preStyle}>{pretty(a.args)}</pre>
            </div>
          )
        }))
      ].sort((x, y) => String(x.ts).localeCompare(String(y.ts)))
    : [];

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Card
        size="small"
        title={
          <Space size={6}>
            <SafetyCertificateOutlined />
            <span>审计回放</span>
            <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              一次 AI 调用链的完整时序：模型 → 工具 → 审批 → 验证。默认看最近 7 天。
            </Typography.Text>
          </Space>
        }
        extra={
          <Space size={8}>
            <CommandButton
              defaultOpen
              shortcut={null}
              width={260}
              placeholder="按调用链 ID / 身份 / 目标搜索"
              value={q}
              onChange={setQ}
              onSearch={() => void load()}
            />
            <Button icon={<ReloadOutlined />} onClick={() => void load()}>
              刷新
            </Button>
          </Space>
        }
      >
        <Table
          rowKey="trace_id"
          size="small"
          loading={loading}
          columns={columns}
          dataSource={rows}
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          locale={{ emptyText: <Empty description="最近 7 天没有调用记录" /> }}
        />
      </Card>

      <Drawer
        width={880}
        open={Boolean(detail) || detailLoading}
        onClose={() => setDetail(null)}
        title={
          detail ? (
            <Space size={8}>
              <span style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 13 }}>
                {String(detail.trace?.trace_id ?? '')}
              </span>
              <Tag>{String(detail.trace?.status ?? '-')}</Tag>
            </Space>
          ) : (
            '加载中…'
          )
        }
      >
        {detail && (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="身份">{String(detail.trace?.agent_identity ?? '-')}</Descriptions.Item>
              <Descriptions.Item label="模型">
                {String(detail.trace?.model || detail.llm_calls[0]?.model || '-')}
              </Descriptions.Item>
              <Descriptions.Item label="开始">{fmt(detail.trace?.started_at as string)}</Descriptions.Item>
              <Descriptions.Item label="结束">{fmt(detail.trace?.ended_at as string)}</Descriptions.Item>
              <Descriptions.Item label="目标" span={2}>
                {String(detail.trace?.goal ?? '-')}
              </Descriptions.Item>
            </Descriptions>

            {!timeline.length && <Alert type="info" showIcon message="这条调用链没有工具调用或模型记录（空会话）" />}

            <Timeline
              items={timeline.map((t, i) => ({
                key: i,
                color: t.kind === 'call' ? 'blue' : t.kind === 'llm' ? 'purple' : 'cyan',
                children: t.node
              }))}
            />
          </Space>
        )}
      </Drawer>
    </Space>
  );
}

const preStyle: React.CSSProperties = {
  background: 'var(--zb-surface2)',
  border: '1px solid var(--zb-border)',
  borderRadius: 6,
  padding: 8,
  marginTop: 6,
  fontSize: 12,
  maxHeight: 220,
  overflow: 'auto',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-all'
};
