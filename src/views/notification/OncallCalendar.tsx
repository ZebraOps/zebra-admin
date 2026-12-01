import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Empty, Input, message, Modal, Segmented, Select, Space, Tag, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import * as api from '@/service/api/alert';
import { isHandledError } from '@/service/request';

type Unit = 'day' | 'week' | 'month';

interface Props {
  rotation: api.RotationRow | null;
  onChanged?: () => void;
}

/** 值班日历：日 / 周 / 月三个维度，点格子直接改班。 */
export default function OncallCalendar({ rotation, onChanged }: Props) {
  const [unit, setUnit] = useState<Unit>('week');
  const [anchor, setAnchor] = useState<Dayjs>(dayjs());
  const [days, setDays] = useState<api.CalendarDay[]>([]);
  const [loading, setLoading] = useState(false);
  const [edit, setEdit] = useState<{ day: api.CalendarDay; shift?: api.CalendarShift } | null>(null);
  const [editMember, setEditMember] = useState('');
  const [custom, setCustom] = useState('');

  const range = useMemo(() => {
    if (unit === 'day') return { start: anchor, end: anchor };
    if (unit === 'week') {
      const start = anchor.startOf('week').add(1, 'day'); // 周一开始
      return { start, end: start.add(6, 'day') };
    }
    return { start: anchor.startOf('month'), end: anchor.endOf('month') };
  }, [unit, anchor]);

  const load = useCallback(async () => {
    if (!rotation) return;
    setLoading(true);
    try {
      const r = await api.oncallCalendar(
        rotation.name,
        range.start.format('YYYY-MM-DD'),
        range.end.format('YYYY-MM-DD')
      );
      setDays(r.days ?? []);
    } catch (err) {
      if (!isHandledError(err)) message.error('加载值班日历失败');
    } finally {
      setLoading(false);
    }
  }, [rotation, range.start, range.end]);

  useEffect(() => {
    load();
  }, [load]);

  const shiftLabel = (d: Dayjs) => {
    if (unit === 'day') return d.format('YYYY-MM-DD dddd');
    if (unit === 'week') return `${range.start.format('MM-DD')} ~ ${range.end.format('MM-DD')}`;
    return d.format('YYYY 年 M 月');
  };

  const step = (dir: -1 | 1) => {
    if (unit === 'day') setAnchor(a => a.add(dir, 'day'));
    else if (unit === 'week') setAnchor(a => a.add(dir, 'week'));
    else setAnchor(a => a.add(dir, 'month'));
  };

  const openEdit = (day: api.CalendarDay, shift?: api.CalendarShift) => {
    setEdit({ day, shift });
    setEditMember(shift?.member || day.member || '');
    setCustom('');
  };

  const submit = async () => {
    if (!edit || !rotation) return;
    const member = (custom || editMember || '').trim();
    if (!member) {
      message.warning('选一个人或填一个名字');
      return;
    }
    try {
      if (edit.shift) {
        await api.assignOncall({
          rotation_name: rotation.name,
          member,
          start_at: edit.shift.start,
          end_at: edit.shift.end
        });
      } else {
        await api.assignOncall({ rotation_name: rotation.name, member, date: edit.day.date });
      }
      setEdit(null);
      load();
      onChanged?.();
      message.success('已改班');
    } catch (err) {
      if (!isHandledError(err)) message.error('改班失败');
    }
  };

  if (!rotation) return <Empty description="先建一张值班表" image={Empty.PRESENTED_IMAGE_SIMPLE} />;

  const memberOptions = (rotation.members ?? []).map(m => ({ label: m, value: m }));

  const cell = (d: api.CalendarDay | undefined, key: string, opts?: { compact?: boolean }) => {
    if (!d) return <div key={key} style={{ minHeight: 64 }} />;
    // 一天里可能只有一段（每周/每月一换）也可能有好几班（小时制）。
    // 起始班次显示完整时段，跨夜延续只显示「至」——避免一天里出现三行同样的人。
    const starting = d.shifts.filter(x => dayjs(x.origin_start || x.start).format('YYYY-MM-DD') === d.date);
    const shown = starting.length ? starting : d.shifts.slice(-1);
    return (
      <div
        key={key}
        onClick={() => openEdit(d)}
        style={{
          minHeight: opts?.compact ? 64 : 92,
          padding: 6,
          border: '1px solid var(--zo-border)',
          borderRadius: 6,
          cursor: 'pointer',
          background: d.override
            ? 'var(--zo-warning-soft)'
            : d.working_day === false
              ? 'var(--zb-bg)'
              : 'var(--zo-surface)',
          opacity: d.working_day === false ? 0.72 : 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 4
        }}
      >
        <span style={{ fontSize: 12, color: 'var(--zo-text-3)', display: 'flex', gap: 4, alignItems: 'center' }}>
          {dayjs(d.date).format('MM-DD ddd')}
          {d.working_day === false ? <span style={{ color: 'var(--zb-text-3)' }}>休</span> : null}
          {d.day_kind === 'workday' ? <span style={{ color: 'var(--zb-accent)' }}>班</span> : null}
        </span>
        {d.member ? (
          <>
            <span style={{ fontSize: 12 }}>
              <Tag color={d.override ? 'orange' : 'default'} style={{ marginInlineEnd: 4 }}>
                {d.member}
              </Tag>
              {d.multi_shift ? <span style={{ color: 'var(--zo-text-3)', fontSize: 12 }}>多班</span> : null}
            </span>
            {shown.map(s => {
              const os = dayjs(s.origin_start || s.start);
              const oe = dayjs(s.origin_end || s.end);
              if (!starting.length) return null; // 延续段不重复报时
              const spansDays = oe.diff(os, 'hour') > 24;
              return (
                <span key={s.origin_start || s.start} style={{ color: 'var(--zo-text-3)', fontSize: 12 }}>
                  {spansDays
                    ? `${os.format('MM-DD HH:mm')} → ${oe.format('MM-DD HH:mm')}`
                    : `${os.format('HH:mm')}-${oe.format('HH:mm')}`}
                </span>
              );
            })}
          </>
        ) : (
          <span style={{ color: 'var(--zo-text-3)', fontSize: 12 }}>未排班</span>
        )}
      </div>
    );
  };

  return (
    <Space direction="vertical" size={10} style={{ width: '100%' }}>
      <Space wrap>
        <Segmented
          size="small"
          value={unit}
          onChange={v => setUnit(v as Unit)}
          options={[
            { label: '日', value: 'day' },
            { label: '周', value: 'week' },
            { label: '月', value: 'month' }
          ]}
        />
        <Button size="small" onClick={() => step(-1)}>上一{unit === 'day' ? '天' : unit === 'week' ? '周' : '月'}</Button>
        <Button size="small" onClick={() => setAnchor(dayjs())}>今天</Button>
        <Button size="small" onClick={() => step(1)}>下一{unit === 'day' ? '天' : unit === 'week' ? '周' : '月'}</Button>
        <Typography.Text strong>{shiftLabel(anchor)}</Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {(() => {
            const unit = rotation.period_unit || 'day';
            const n = Number(rotation.period_count ?? 1);
            const label: Record<string, string> = { hour: '小时', day: '天', week: '周', month: '月' };
            return unit === 'hour'
              ? `每 ${rotation.period_hours ?? n} 小时换一班`
              : `每 ${n} ${label[unit] || '天'}换一班`;
          })()} · {rotation.handoff_time || '09:00'} 交接 · 点格子直接改班
        </Typography.Text>
      </Space>

      <div style={{ opacity: loading ? 0.6 : 1 }}>
        {unit === 'day' ? (
          <Space direction="vertical" size={8} style={{ width: '100%' }}>
            {(days[0]?.shifts ?? []).length ? (
              days[0].shifts.map(s => (
                <div
                  key={s.start}
                  onClick={() => openEdit(days[0], s)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer',
                    padding: '10px 12px', border: '1px solid var(--zo-border)', borderRadius: 8,
                    background: s.override ? 'var(--zo-warning-soft)' : 'var(--zo-surface)'
                  }}
                >
                  <span className="zo-text-code">
                    {(() => {
                      const os = dayjs(s.origin_start || s.start);
                      const oe = dayjs(s.origin_end || s.end);
                      return oe.diff(os, 'hour') > 24
                        ? `${os.format('MM-DD HH:mm')} → ${oe.format('MM-DD HH:mm')}`
                        : `${os.format('HH:mm')} - ${oe.format('HH:mm')}`;
                    })()}
                  </span>
                  <Tag color={s.override ? 'orange' : 'green'}>{s.member}</Tag>
                  {s.override ? <Tag>换班</Tag> : null}
                  {dayjs(s.origin_start || s.start).format('YYYY-MM-DD') < (days[0]?.date ?? '')
                    ? <Tag>前一日延续</Tag>
                    : null}
                </div>
              ))
            ) : (
              <Empty description="这一天没有排班" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </Space>
        ) : unit === 'week' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
            {days.map((d, i) => cell(d, `w${i}`))}
          </div>
        ) : (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, marginBottom: 6 }}>
              {['一', '二', '三', '四', '五', '六', '日'].map(w => (
                <div key={w} className="zo-text-micro" style={{ color: 'var(--zo-text-3)', textAlign: 'center' }}>
                  周{w}
                </div>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
              {Array.from({ length: range.start.day() === 0 ? 6 : range.start.day() - 1 }).map((_, i) => (
                <div key={`pad${i}`} style={{ minHeight: 92 }} />
              ))}
              {days.map((d, i) => cell(d, `m${i}`, { compact: true }))}
            </div>
          </div>
        )}
      </div>

      <Modal
        open={!!edit}
        title={edit ? `改班 · ${dayjs(edit.shift?.start || edit.day.date).format('MM-DD HH:mm')}` : '改班'}
        onCancel={() => setEdit(null)}
        onOk={submit}
        okText="保存"
        destroyOnClose
      >
        <Space direction="vertical" size={10} style={{ width: '100%' }}>
          <div>
            <div className="zo-text-caption" style={{ marginBottom: 4 }}>换成谁（值班表成员）</div>
            <Select
              style={{ width: '100%' }}
              value={editMember || undefined}
              onChange={setEditMember}
              options={memberOptions}
              placeholder="选择成员"
              allowClear
            />
          </div>
          <div>
            <div className="zo-text-caption" style={{ marginBottom: 4 }}>或者直接填名字（临时顶班的人可能不在成员里）</div>
            <Input value={custom} onChange={e => setCustom(e.target.value)} placeholder="老李" />
          </div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {edit?.shift
              ? `只改这一班：${dayjs(edit.shift.start).format('MM-DD HH:mm')} → ${dayjs(edit.shift.end).format('MM-DD HH:mm')}`
              : '改整天：这一天里所有班次都归这个人'}
          </Typography.Text>
        </Space>
      </Modal>
    </Space>
  );
}
