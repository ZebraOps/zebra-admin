import { useCallback, useEffect, useRef, useState } from 'react';
import ProTable from '@/components/ZProTable';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { Button, Card, Col, Descriptions, Drawer, Row, Segmented, Space, Statistic, Switch, Tag, Tooltip, Typography, message } from 'antd';
import { DownloadOutlined, ReloadOutlined, RobotOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import * as api from '@/service/api/gateway/logs';
import type { AccessLog } from '@/service/api/gateway/logs';
import { isHandledError } from '@/service/request';
import { useXiaomaStore } from '@/store/xiaoma';
import usePageSize, { antdPagination } from '@/hooks/usePageSize';

/**
 * 全局日志（网关访问日志 / 平台审计）。
 *
 * 和「基础设施 → 操作审计」的分工要说清楚，否则两个页面会被当成重复：
 * - 操作审计（CICD）：**业务动作** —— 谁发布了哪个应用、重启了哪个 Pod；
 * - 这里（网关）：**请求级** —— 谁调了哪个接口、状态码、耗时、IP。
 *   被权限拦下的 403 只在这张表里能看到（业务动作根本没发生）。
 *
 * 三个设计取舍：
 * 1. 默认只查最近 24 小时。审计要的是「某个时间窗发生了什么」，
 *    而不是「把全表拖出来」——不限时间的查询迟早把库拖垮。
 * 2. 「只看异常」是一等公民。日常查日志八成是为了找失败请求，
 *    要按状态码段点两次才筛出来，这个页面就没人用。
 * 3. 自动刷新默认关。开着刷新又翻到第 3 页，数据会跳，读起来很难受。
 */

const WINDOWS = [
  { label: '最近 1 小时', value: 1 },
  { label: '最近 24 小时', value: 24 },
  { label: '最近 7 天', value: 168 },
];

function statusColor(code: number) {
  if (code >= 500) return 'red';
  if (code >= 400) return 'orange';
  if (code >= 300) return 'blue';
  return 'green';
}

/** 请求体美化：是 JSON 就缩进，不是就原样。后端已脱敏，这里不做任何过滤 */
function prettyBody(raw: string) {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function fmtLatency(ms: number) {
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${ms}ms`;
}

export default function GatewayLogs() {
  const actionRef = useRef<ActionType>(null);
  const [pageSize] = usePageSize();
  const [hours, setHours] = useState(24);
  const [onlyError, setOnlyError] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [summary, setSummary] = useState<api.AccessLogSummary | null>(null);
  const [detail, setDetail] = useState<AccessLog | null>(null);
  const [retention, setRetention] = useState<api.RetentionInfo | null>(null);
  const [exporting, setExporting] = useState(false);

  const diagnoseLog = useCallback((r: AccessLog) => {
    const evidence = [
      `- 请求：${r.method} ${r.path}${r.query ? `?${r.query}` : ''}`,
      `- 状态码与耗时：HTTP ${r.status} · ${fmtLatency(r.latency_ms)}（时间 ${dayjs(r.ts).format('YYYY-MM-DD HH:mm:ss')}）`,
      `- 用户 / 来源：${r.username || '(匿名)'} · IP ${r.ip || '-'}`,
      `- 路由命中：${r.hit_prefix ? `${r.hit_prefix} → ${r.upstream}` : '未命中路由'}`,
      r.trace_id ? `- Trace ID：${r.trace_id}` : '',
      r.request_body ? `- 脱敏请求体：${r.request_body.slice(0, 400)}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    useXiaomaStore.getState().setPendingDiagnosis({
      source: 'gateway',
      trace_id: r.trace_id || undefined,
      question: `网关请求「${r.method} ${r.path}」返回异常状态码 HTTP ${r.status}（耗时 ${fmtLatency(r.latency_ms)}），请帮我排查上游服务或权限配置原因。`,
      evidence
    });
  }, []);

  /**
   * 导出当前筛选条件下的日志。
   * 关键点：与列表**同一套筛选参数**，否则「筛出 37 条、导出 400 条」，
   * 用户会以为导出坏了（后端 buildQuery 也是共用的，两边口径一致）。
   */
  const handleExport = useCallback(async () => {
    setExporting(true);
    try {
      const to = dayjs();
      const from = to.subtract(hours, 'hour');
      await api.exportAccessLogs({
        from: from.format('YYYY-MM-DD HH:mm:ss'),
        to: to.format('YYYY-MM-DD HH:mm:ss'),
        only_error: onlyError || undefined,
      });
      message.success('已开始下载');
    } catch (e) {
      message.error(e instanceof Error ? e.message : '导出失败');
    } finally {
      setExporting(false);
    }
  }, [hours, onlyError]);

  const loadSummary = useCallback(async () => {
    try {
      const s = await api.getAccessLogSummary(hours);
      setSummary(s);
    } catch {
      // 统计失败不影响列表，静默即可（否则每 5 秒弹一次）
    }
  }, [hours]);

  useEffect(() => {
    void loadSummary();
    void api.getAccessLogRetention().then(setRetention).catch(() => undefined);
  }, [loadSummary]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      actionRef.current?.reload();
      void loadSummary();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, loadSummary]);

  const columns: ProColumns<AccessLog>[] = [
    {
      title: '时间', dataIndex: 'ts', width: 165, search: false,
      render: (_, r) => dayjs(r.ts).format('MM-DD HH:mm:ss'),
    },
    {
      title: '用户', dataIndex: 'username', width: 120,
      render: (_, r) => (
        <Tooltip title={r.user_id ? `user_id=${r.user_id}` : ''}>
          <span style={{ fontWeight: 600 }}>{r.username || (r.auth_note ? r.auth_note.replace('login_attempt:', '') : '(匿名)')}</span>
          {!r.username && r.auth_note ? <Tag style={{ marginLeft: 4 }} color="default">登录</Tag> : null}
        </Tooltip>
      ),
    },
    {
      title: '方法', dataIndex: 'method', width: 90,
      valueType: 'select',
      valueEnum: { GET: { text: 'GET' }, POST: { text: 'POST' }, PUT: { text: 'PUT' }, DELETE: { text: 'DELETE' }, PATCH: { text: 'PATCH' } },
      render: (_, r) => <Tag>{r.method}</Tag>,
    },
    {
      title: '路径', dataIndex: 'path', width: 320, ellipsis: true,
      render: (_, r) => (
        <span style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12 }}>{r.path}</span>
      ),
    },
    {
      title: '状态码', dataIndex: 'status', width: 110,
      valueType: 'select',
      valueEnum: { '2xx': { text: '2xx 成功' }, '4xx': { text: '4xx 客户端错误' }, '5xx': { text: '5xx 服务端错误' } },
      render: (_, r) => <Tag color={statusColor(r.status)}>{r.status}</Tag>,
    },
    {
      title: '耗时', dataIndex: 'latency_ms', width: 100, search: false, sorter: false,
      render: (_, r) => (
        <span style={{ color: r.latency_ms >= 1000 ? 'var(--zb-danger)' : undefined }}>{fmtLatency(r.latency_ms)}</span>
      ),
    },
    { title: 'IP', dataIndex: 'ip', width: 130, search: false },
    {
      title: '转发到', dataIndex: 'hit_prefix', width: 120, search: false,
      render: (_, r) => (r.hit_prefix ? <Tag color="geekblue">{r.hit_prefix}</Tag> : <Tag>未命中</Tag>),
    },
    {
      title: '操作', key: 'ops', valueType: 'option', fixed: 'right', width: 126,
      render: (_, r) => [
        <Button key="d" type="link" size="small" style={{ paddingInline: 4 }} onClick={() => setDetail(r)}>详情</Button>,
        r.status >= 400 ? (
          <Button
            key="xm"
            type="link"
            size="small"
            style={{ paddingInline: 4, color: 'var(--zb-xiaoma)' }}
            onClick={() => diagnoseLog(r)}
          >
            排障
          </Button>
        ) : null,
      ],
    },
  ];

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Row gutter={12}>
        <Col span={5}>
          <Card size="small">
            <Statistic title="请求数" value={summary?.total ?? 0} />
          </Card>
        </Col>
        <Col span={5}>
          <Card size="small">
            <Statistic
              title="错误率"
              value={summary ? (summary.error_rate * 100).toFixed(2) : 0}
              suffix="%"
              valueStyle={{ color: (summary?.error_rate ?? 0) > 0.05 ? 'var(--zb-danger)' : undefined }}
            />
          </Card>
        </Col>
        <Col span={5}>
          <Card size="small">
            <Statistic title="P95 耗时" value={summary?.p95_ms ? Math.round(summary.p95_ms) : 0} suffix="ms" />
          </Card>
        </Col>
        <Col span={5}>
          <Card size="small">
            <Statistic title="活跃用户" value={summary?.users ?? 0} />
          </Card>
        </Col>
        <Col span={4}>
          <Card size="small">
            <Statistic title="表内行数" value={retention?.rows ?? 0} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              保留：读 {retention?.keep_days_read ?? 30} 天 / 写 {retention?.keep_days_write ?? 180} 天
            </Typography.Text>
          </Card>
        </Col>
      </Row>

      <ProTable<AccessLog>
        headerTitle="全局日志"
        rowKey="id"
        actionRef={actionRef}
        columns={columns}
        search={{ labelWidth: 80 }}
        scroll={{ x: 'max-content' }}
        pagination={antdPagination(pageSize)}
        params={{ hours, onlyError }}
        toolBarRender={() => [
          <Segmented
            key="win"
            value={hours}
            options={WINDOWS.map(w => ({ label: w.label, value: w.value }))}
            onChange={v => setHours(Number(v))}
          />,
          <Space key="err" size={6}>
            <Switch size="small" checked={onlyError} onChange={setOnlyError} />
            <span style={{ fontSize: 12 }}>只看异常</span>
          </Space>,
          <Space key="auto" size={6}>
            <Switch size="small" checked={autoRefresh} onChange={setAutoRefresh} />
            <span style={{ fontSize: 12 }}>5 秒自动刷新</span>
          </Space>,
          <Button key="reload" icon={<ReloadOutlined />} onClick={() => { actionRef.current?.reload(); void loadSummary(); }}>
            刷新
          </Button>,
          <Tooltip key="export" title="导出当前筛选条件下的记录（CSV，含已脱敏请求体）">
            <Button icon={<DownloadOutlined />} loading={exporting} onClick={handleExport}>
              导出
            </Button>
          </Tooltip>,
        ]}
        request={async (params) => {
          try {
            const to = dayjs();
            const from = to.subtract(hours, 'hour');
            const res = await api.listAccessLogs({
              from: from.format('YYYY-MM-DD HH:mm:ss'),
              to: to.format('YYYY-MM-DD HH:mm:ss'),
              page: params.current,
              size: params.pageSize,
              username: (params.username as string) || undefined,
              method: (params.method as string) || undefined,
              path: (params.path as string) || undefined,
              only_error: onlyError || undefined,
              // 状态码列用的是 status 字段（valueEnum 2xx/4xx/5xx），ProTable 会把值放在 params.status；
              // 后端要的是 status_class。之前只读 status_class，等于筛选条件从没传出去。
              status_class: ((params.status_class ?? params.status) as string) || undefined,
            });
            return { data: res.records || [], total: res.total || 0, success: true };
          } catch (e: any) {
            if (!isHandledError(e)) message.error(e?.message || '加载失败');
            return { data: [], total: 0, success: false };
          }
        }}
      />

      <Drawer
        open={!!detail}
        onClose={() => setDetail(null)}
        width={720}
        title="请求详情"
        extra={
          detail ? (
            <Button size="small" icon={<RobotOutlined />} onClick={() => diagnoseLog(detail)}>
              小马排查此请求
            </Button>
          ) : null
        }
      >
        {detail && (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="时间">{dayjs(detail.ts).format('YYYY-MM-DD HH:mm:ss.SSS')}</Descriptions.Item>
              <Descriptions.Item label="用户">
                {detail.username || '(匿名)'}{detail.user_id ? `（user_id=${detail.user_id}）` : ''}
              </Descriptions.Item>
              <Descriptions.Item label="请求">
                <Tag>{detail.method}</Tag>
                <span style={{ fontFamily: 'ui-monospace, Menlo, monospace' }}>{detail.path}</span>
              </Descriptions.Item>
              <Descriptions.Item label="查询串">{detail.query || '(无)'}</Descriptions.Item>
              {detail.auth_note ? (
                <Descriptions.Item label="认证信息">
                  {detail.auth_note.replace('login_attempt:', '登录请求声称的用户名：')}
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>（鉴权前无法验证，故不写入用户列）</Typography.Text>
                </Descriptions.Item>
              ) : null}
              <Descriptions.Item label="状态码">
                <Tag color={statusColor(detail.status)}>{detail.status}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="耗时">{fmtLatency(detail.latency_ms)}</Descriptions.Item>
              <Descriptions.Item label="来源 IP">{detail.ip || '-'}</Descriptions.Item>
              <Descriptions.Item label="转发">
                {detail.hit_prefix ? `${detail.hit_prefix} → ${detail.upstream}` : '未命中任何路由'}
              </Descriptions.Item>
              <Descriptions.Item label="响应大小">{detail.bytes} B</Descriptions.Item>
              <Descriptions.Item label="Trace ID">
                <Typography.Text copyable style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12 }}>
                  {detail.trace_id}
                </Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="请求体">
                {detail.request_body ? (
                  <div>
                    <pre style={{
                      margin: 0, padding: 8, maxHeight: 320, overflow: 'auto',
                      background: 'var(--zb-surface2)', border: '1px solid var(--zb-border)', borderRadius: 4,
                      fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12, whiteSpace: 'pre-wrap',
                    }}>
                      {prettyBody(detail.request_body)}
                    </pre>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      原始 {detail.request_body_bytes} 字节 · 口令/密钥类字段已由网关脱敏
                    </Typography.Text>
                  </div>
                ) : (
                  <Typography.Text type="secondary">{detail.method === 'GET' ? '（GET 无请求体）' : '（无）'}</Typography.Text>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="User-Agent">
                <span style={{ fontSize: 12 }}>{detail.user_agent || '-'}</span>
              </Descriptions.Item>
            </Descriptions>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              非 GET/HEAD 请求体由网关限制 64KB 读取并自动对口令、密钥、Token 字段脱敏后落库；业务对象字段变更详情请结合对应服务的操作审计与审计回放查看。
            </Typography.Text>
          </Space>
        )}
      </Drawer>
    </Space>
  );
}
