import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Tooltip } from 'antd';
import { getAlertStats } from '@/service/api/alert';
import { fmtCount } from '@/utils';
import CountUp from '@/components/dashboard/CountUp';
import { listApprovals } from '@/service/api/job';

/**
 * 首页状态带
 *
 * 为什么要有：审计里的结论是「首页不回答现在有没有事」——页头写着"平台整体状态：
 * 待处理告警、执行中的编排、待审批动作与最近的变更"，但屏幕上只有一个小马对话框，
 * 一个数字都没有。登录后第一屏应该 3 秒内回答「要不要现在处理」。
 *
 * 数据一律来自真实接口；任何一项取不到就显示「—」，不编数字。
 */
interface Stat {
  key: string;
  label: string;
  value: number | null;
  hint: string;
  to: string;
  tone?: 'danger' | 'warn';
}

export default function StatusStrip() {
  const navigate = useNavigate();
  const [open, setOpen] = useState<number | null>(null);
  const [unacked, setUnacked] = useState<number | null>(null);
  const [silenced, setSilenced] = useState<number | null>(null);
  const [pending, setPending] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const s = await getAlertStats();
        if (!alive) return;
        setOpen(s.open ?? null);
        setUnacked(s.unacked ?? null);
        setSilenced(s.silenced ?? null);
      } catch {
        /* 取不到就保持 null（显示 —） */
      }
      try {
        const r = await listApprovals('pending');
        if (alive) setPending(Array.isArray(r?.items) ? r.items.length : null);
      } catch {
        /* 同上 */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const stats: Stat[] = [
    {
      key: 'open',
      label: '未恢复告警',
      value: open,
      hint: '当前仍是 firing 状态的告警',
      to: '/alerts',
      tone: open && open > 0 ? 'danger' : undefined
    },
    {
      key: 'unacked',
      label: '未确认',
      value: unacked,
      hint: '还没有人认领的告警',
      to: '/alerts',
      tone: unacked && unacked > 0 ? 'warn' : undefined
    },
    {
      key: 'pending',
      label: '待审批',
      value: pending,
      hint: '挂起等你决定的高危动作',
      to: '/jobs',
      tone: pending && pending > 0 ? 'warn' : undefined
    },
    { key: 'silenced', label: '静默中', value: silenced, hint: '暂停推送但仍会记录', to: '/alerts' }
  ];

  return (
    <div className="zb-status-strip">
      {stats.map((s) => (
        <Tooltip key={s.key} title={s.hint} placement="bottom">
          <button
            type="button"
            className={`zb-status-strip__tile zb-clickable${s.tone ? ` is-${s.tone}` : ''}`}
            onClick={() => navigate(s.to)}
            aria-label={`${s.label} ${s.value === null ? '数据不可用' : s.value}`}
          >
            <span className="zb-status-strip__value">
              {s.value === null ? '—' : <CountUp value={s.value} format={fmtCount} />}
            </span>
            <span className="zb-status-strip__label">{s.label}</span>
          </button>
        </Tooltip>
      ))}
    </div>
  );
}
