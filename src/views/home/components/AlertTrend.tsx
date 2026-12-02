import { useEffect, useState } from 'react';
import { Empty, Skeleton, Space, Tag, Typography } from 'antd';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import * as alertApi from '@/service/api/alert';

/**
 * 近 24 小时告警趋势（真数据）。
 *
 * 为什么首页要放它：告警页回答「有哪些告警」，这张图回答「最近到底忙不忙、是不是刚爆过」。
 * 配色按 DESIGN-v3 的图表约定：主序列实线 accent + 16% 渐变，次序列虚线中性灰 —— 
 * 同一个色相只靠线型和填充量区分，不为了"好看"引入第二种颜色。
 */
export default function AlertTrend() {
  const [points, setPoints] = useState<alertApi.TrendPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    alertApi
      .metricsSeries(24)
      .then(r => {
        if (alive) setPoints(r.points ?? []);
      })
      .catch(() => {
        if (alive) {
          setFailed(true);
          setPoints([]);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const fired = points.reduce((a, p) => a + (p.fired || 0), 0);
  const resolved = points.reduce((a, p) => a + (p.resolved || 0), 0);

  if (loading) return <Skeleton active paragraph={{ rows: 4 }} />;
  if (failed || !points.length) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="拿不到告警趋势（ZebraAlert 可能没起）" />;
  }

  return (
    <div>
      <Space size={16} style={{ marginBottom: 12 }} wrap>
        <Typography.Text style={{ fontSize: 12, color: 'var(--zb-text-2)' }}>
          近 24h 新触发 <b className="zb-num">{fired}</b> 条 · 已恢复 <b className="zb-num">{resolved}</b> 条
        </Typography.Text>
        <Tag style={{ marginInlineEnd: 0 }}>按小时</Tag>
      </Space>
      <ResponsiveContainer width="100%" height={200}>
        <AreaChart data={points} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="alertFired" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--zb-accent)" stopOpacity={0.16} />
              <stop offset="100%" stopColor="var(--zb-accent)" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="alertResolved" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--zb-text-2)" stopOpacity={0.05} />
              <stop offset="100%" stopColor="var(--zb-text-2)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--zb-border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: 'var(--zb-text-3)', fontSize: 12, fontFamily: 'JetBrains Mono' }}
            axisLine={false}
            tickLine={false}
            interval={Math.max(0, Math.floor(points.length / 6) - 1)}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: 'var(--zb-text-3)', fontSize: 12, fontFamily: 'JetBrains Mono' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: 'var(--zb-surface)',
              border: '1px solid var(--zb-border)',
              borderRadius: 8,
              fontSize: 12
            }}
            cursor={{ stroke: 'var(--zb-border)', strokeDasharray: '4 4' }}
          />
          <Area
            type="monotone"
            dataKey="fired"
            name="新触发"
            stroke="var(--zb-accent)"
            strokeWidth={2}
            fill="url(#alertFired)"
            dot={false}
          />
          <Area
            type="monotone"
            dataKey="resolved"
            name="已恢复"
            stroke="var(--zb-text-2)"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            fill="url(#alertResolved)"
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
