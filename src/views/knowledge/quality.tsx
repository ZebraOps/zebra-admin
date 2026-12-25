import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Col, Empty, Row, Select, Space, Spin, Statistic, Table, Tag, Typography, message } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, ReloadOutlined } from '@ant-design/icons';
import * as queryApi from '@/service/api/knowledge/query';

/**
 * 知识库质量看板。
 *
 * 三个指标的分工（缺一个就会误判）：
 * - 拒答率：涨了 = 语料覆盖不足，或问法超出语料；
 * - top1 相似度均值：掉 = 「勉强召回」，拒答率还没动但答案已经开始变差（更早的预警）；
 * - p95 耗时：涨了先怀疑 rerank/模型变慢，别急着查数据库。
 *
 * 环比一定给：单看「拒答率 18%」没有意义，「从 6% 涨到 18%」才有。
 */

/** 变化方向的好坏：拒答率、耗时涨了是坏事；top1 涨了是好事 */
function Trend({ value, unit, goodWhenUp }: { value: number | null | undefined; unit: string; goodWhenUp: boolean }) {
  if (value === null || value === undefined) return <Typography.Text type="secondary">无对比基线</Typography.Text>;
  if (Math.abs(value) < 0.0005) return <Typography.Text type="secondary">与上周期持平</Typography.Text>;
  const up = value > 0;
  const good = up === goodWhenUp;
  const color = good ? 'var(--zb-success)' : 'var(--zb-danger)';
  const text = unit === '%' ? `${(Math.abs(value) * 100).toFixed(1)} 个百分点` : `${Math.abs(Math.round(value))}ms`;
  return (
    <span style={{ color, fontSize: 12 }}>
      {up ? <ArrowUpOutlined /> : <ArrowDownOutlined />} {text}
    </span>
  );
}

export default function KnowledgeQuality() {
  const [days, setDays] = useState(14);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<queryApi.MetricsSummary | null>(null);
  const [daily, setDaily] = useState<queryApi.DailyMetric[]>([]);
  const [stats, setStats] = useState<{ rated: number; up: number; down: number; up_rate: number | null } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, d, st] = await Promise.all([
        queryApi.getMetricsSummary(7),
        queryApi.getDailyMetrics(days),
        queryApi.getFeedbackStats(),
      ]);
      setSummary((s as unknown as { data?: queryApi.MetricsSummary })?.data ?? (s as unknown as queryApi.MetricsSummary));
      setDaily((d as unknown as { data?: queryApi.DailyMetric[] })?.data ?? (d as unknown as queryApi.DailyMetric[]) ?? []);
      setStats((st as unknown as { data?: typeof stats })?.data ?? (st as unknown as typeof stats));
    } catch (e) {
      message.error('读取质量指标失败：' + ((e as Error)?.message || '未知错误'));
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => { void load(); }, [load]);

  if (loading && !summary) {
    return <Card><Spin /> </Card>;
  }

  const cur = summary?.current;
  const delta = summary?.delta;

  return (
    <div>
      <Card
        title="近 7 天"
        extra={
          <Space>
            <Select
              size="small"
              value={days}
              onChange={setDays}
              options={[7, 14, 30, 60].map((v) => ({ label: `近 ${v} 天`, value: v }))}
              style={{ width: 110 }}
            />
            <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
          </Space>
        }
      >
        {!cur || cur.queries === 0 ? (
          <Empty description="还没有带指标的问答记录（历史记录是加指标之前写的，为 null）" />
        ) : (
          <Row gutter={[16, 16]}>
            <Col xs={12} md={6}>
              <Statistic title="问答次数" value={cur.queries} />
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>累计 {summary?.total_rows ?? 0} 条历史</Typography.Text>
            </Col>
            <Col xs={12} md={6}>
              <Statistic
                title="拒答率"
                value={cur.refused_rate === null ? '—' : (cur.refused_rate * 100).toFixed(1)}
                suffix={cur.refused_rate === null ? '' : '%'}
                valueStyle={{ color: (cur.refused_rate ?? 0) > 0.2 ? 'var(--zb-danger)' : undefined }}
              />
              <Trend value={delta?.refused_rate ?? null} unit="%" goodWhenUp={false} />
            </Col>
            <Col xs={12} md={6}>
              <Statistic
                title="top1 相似度均值"
                value={cur.avg_top_score === null ? '—' : cur.avg_top_score.toFixed(3)}
                valueStyle={{ color: (cur.avg_top_score ?? 1) < 0.5 ? 'var(--zb-warning)' : undefined }}
              />
              <Trend value={delta?.avg_top_score ?? null} unit="" goodWhenUp />
            </Col>
            <Col xs={12} md={6}>
              <Statistic
                title="p95 耗时"
                value={cur.p95_ms ?? '—'}
                suffix="ms"
              />
              <Trend value={delta?.p95_ms ?? null} unit="ms" goodWhenUp={false} />
            </Col>
          </Row>
        )}
        {stats && stats.rated > 0 ? (
          <div style={{ marginTop: 16 }}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              人工反馈：{stats.rated} 条评价，好评率 {(Number(stats.up_rate || 0) * 100).toFixed(0)}%
              （👍 {stats.up} / 👎 {stats.down}）
            </Typography.Text>
          </div>
        ) : (
          <Alert
            style={{ marginTop: 16 }}
            type="info"
            showIcon
            message="还没有人工反馈"
            description="在「问答」页对答案点👍/👎，差评可在「评测候选」里导出成用例。"
          />
        )}
      </Card>

      <Card title={`按天明细（近 ${days} 天）`} style={{ marginTop: 16 }}>
        <Table
          rowKey="day"
          size="small"
          loading={loading}
          dataSource={daily}
          pagination={false}
          scroll={{ x: 900 }}
          columns={[
            { title: '日期', dataIndex: 'day', width: 110, fixed: 'left', ellipsis: true },
            { title: '问答', dataIndex: 'queries', width: 80 },
            {
              title: '拒答', dataIndex: 'refused_rate', width: 100,
              render: (v: number | null, r) => (v === null ? '—' : (
                <Tag color={v > 0.2 ? 'red' : v > 0.05 ? 'gold' : 'green'}>{(v * 100).toFixed(0)}%（{r.refused}）</Tag>
              )),
            },
            {
              title: 'top1 均值', dataIndex: 'avg_top_score', width: 110,
              render: (v: number | null) => (v === null ? '—' : v.toFixed(3)),
            },
            {
              title: '命中片段', dataIndex: 'avg_hits', width: 100,
              render: (v: number | null) => (v === null ? '—' : v.toFixed(1)),
            },
            {
              title: 'p50 / p95', key: 'lat', width: 130,
              render: (_: unknown, r) => (r.p50_ms === null ? '—' : `${r.p50_ms} / ${r.p95_ms ?? '—'} ms`),
            },
            { title: 'tokens', dataIndex: 'tokens', width: 100 },
            {
              title: '反馈', key: 'fb', width: 100,
              render: (_: unknown, r) => (r.up + r.down === 0 ? '—' : `👍${r.up} 👎${r.down}`),
            },
          ]}
        />
      </Card>
    </div>
  );
}
