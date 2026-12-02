/**
 * 把噪声 Top 的一行变成静默 —— 中间必须让人看到「会命中多少条」。
 *
 * 三个刻意的设计：
 * 1. **默认只静默这一条规则**（带服务限定）。整服务静默是选项，不是默认：
 *    同名规则在别的服务下往往是另一件事，静默整个服务容易把真问题一起按下去。
 * 2. **命中数由后端用真实匹配函数算出**，不是估的。命中 0 条时按钮直接不可用。
 * 3. 源头没有 labels 的告警**不能按规则静默**：这时只提供「静默当前这 N 条」，
 *    并明说新告警还会进来——不要让用户以为一次操作就永久安静了。
 */
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Descriptions, InputNumber, Modal, Radio, Space, Tag, Typography, message } from 'antd';
import * as api from '@/service/api/alert';
import { isHandledError } from '@/service/request';

interface Props {
  row: api.NoiseRow | null;
  onClose: () => void;
  onDone: () => void;
}

export default function SilenceFromNoise({ row, onClose, onDone }: Props) {
  const [scope, setScope] = useState<'alert' | 'service'>('alert');
  const [minutes, setMinutes] = useState(60);
  const [draft, setDraft] = useState<api.NoiseDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!row) return;
    setLoading(true);
    try {
      const d = await api.noiseSilenceDraft({
        service: row.service || '',
        name: row.name,
        hours: 24,
        scope
      });
      setDraft(d);
    } catch (err) {
      if (!isHandledError(err)) message.error('生成静默草案失败');
    } finally {
      setLoading(false);
    }
  }, [row, scope]);

  useEffect(() => {
    if (row) {
      setScope('alert');
      setMinutes(60);
      setDraft(null);
      void load();
    }
  }, [row, load]);

  if (!row) return null;

  const hasMatchers = (draft?.matchers.length ?? 0) > 0;
  const canSilence = hasMatchers ? (draft?.matched ?? 0) > 0 : (draft?.open_ids.length ?? 0) > 0;

  const submit = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      if (hasMatchers) {
        await api.createSilence({
          matchers: draft.matchers,
          minutes,
          reason: `噪声治理：${row.name}${row.service ? ` @ ${row.service}` : ''}`,
          actor: 'ops'
        });
        message.success(`已静默 ${draft.matched} 条，${minutes} 分钟后自动失效`);
      } else {
        await api.silenceBatch(draft.open_ids, minutes, `噪声治理：${row.name}`);
        message.success(`已静默当前 ${draft.open_ids.length} 条，${minutes} 分钟后自动失效`);
      }
      onDone();
      onClose();
    } catch (err) {
      if (!isHandledError(err)) message.error('静默失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title="静默这条噪声"
      onCancel={onClose}
      width={620}
      footer={
        <Space>
          <Button onClick={onClose}>取消</Button>
          <Button type="primary" loading={busy} disabled={!canSilence} onClick={submit}>
            确认静默
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={14} style={{ width: '100%' }}>
        <Descriptions size="small" column={3} items={[
          { key: 'n', label: '告警', children: row.name },
          { key: 's', label: '服务', children: row.service || '—' },
          { key: 'f', label: '24h 翻转 / 重复', children: `${row.total_flips} / ${row.total_signals}` }
        ]} />

        <Radio.Group value={scope} onChange={(e) => setScope(e.target.value)} options={[
          { label: '只静默这条规则（推荐）', value: 'alert' },
          { label: '静默整个服务', value: 'service' }
        ]} />

        {scope === 'service' ? (
          <Alert type="warning" showIcon message={`整个服务静默会把这个服务下所有规则一起按下去，确认不是「顺手」才选`} />
        ) : null}

        {loading ? (
          <Typography.Text type="secondary">正在统计会命中多少条…</Typography.Text>
        ) : draft ? (
          <>
            {hasMatchers ? (
              <Alert
                type={(draft.matched ?? 0) > 0 ? 'success' : 'error'}
                showIcon
                message={`会命中 ${draft.matched} 条（该规则近 24h 共 ${draft.bucket} 条告警）`}
                description={
                  <Space size={6} wrap>
                    匹配条件：
                    {draft.matchers.map((m) => (
                      <Tag key={`${m.name}-${m.value}`}>{m.name} = {m.value}</Tag>
                    ))}
                  </Space>
                }
              />
            ) : (
              <Alert
                type="warning"
                showIcon
                message={draft.note}
                description={
                  draft.open_ids.length > 0
                    ? `可以改为「静默当前还开着的 ${draft.open_ids.length} 条」，但新告警仍会进来 —— 这不是规则级静默。`
                    : undefined
                }
              />
            )}
            <div>
              <Space size={8}>
                <span>静默时长</span>
                <InputNumber min={5} max={10080} value={minutes} onChange={(v) => setMinutes(Number(v ?? 60))} addonAfter="分钟" />
                {[60, 240, 1440].map((m) => (
                  <Button key={m} size="small" onClick={() => setMinutes(m)}>
                    {m === 60 ? '1 小时' : m === 240 ? '4 小时' : '1 天'}
                  </Button>
                ))}
              </Space>
            </div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              静默只影响推送，告警仍会入库，到期自动恢复；近 24h 窗口用于统计命中数。
            </Typography.Text>
          </>
        ) : null}
      </Space>
    </Modal>
  );
}
