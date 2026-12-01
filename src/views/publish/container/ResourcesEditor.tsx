import { useEffect, useState } from 'react';
import { Modal, Input, Button, Space, message, Alert, Typography, Tag, Divider } from 'antd';
import { SafetyOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/k8s-cluster';
import type { WorkloadResources, ContainerResource } from '@/service/api/publish/k8s-cluster';
import { isHandledError } from '@/service/request';

type Edit = ContainerResource;

const Field = ({ label, hint, value, onChange, placeholder }: {
  label: string; hint?: string; value: string; placeholder: string; onChange: (v: string) => void;
}) => (
  <div style={{ width: 170 }}>
    <div style={{ fontSize: 12, color: 'var(--zb-text-2)', marginBottom: 3 }}>{label}</div>
    <Input size="small" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    {hint && <div style={{ fontSize: 12, color: 'var(--zb-text-3)', marginTop: 2 }}>{hint}</div>}
  </div>
);

/**
 * 资源 requests / limits 编辑
 *
 * 这三个数字决定三件事：调度器把 Pod 放到哪、会不会被 OOMKill、HPA 能不能算出利用率。
 * 所以「没设置 requests」在这里是显式的红色提示，而不是留空好看。
 */
export default function ResourcesEditor({
  open, clusterId, kind, name, namespace, onClose, onSaved,
}: {
  open: boolean; clusterId?: number; kind: string; name: string; namespace: string;
  onClose: () => void; onSaved: () => void;
}) {
  const [rows, setRows] = useState<Edit[]>([]);
  const [init, setInit] = useState<ContainerResource[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState<string[] | null>(null);

  useEffect(() => {
    if (!open || !clusterId) return;
    setLoading(true);
    setChanged(null);
    api.getWorkloadResources(clusterId, kind, name, namespace)
      .then((d: WorkloadResources) => {
        setRows(d.containers || []);
        setInit(d.init || []);
        setWarnings(d.warnings || []);
      })
      .catch((e) => { if (!isHandledError(e)) message.error(e?.message || '读取资源限制失败'); })
      .finally(() => setLoading(false));
  }, [open, clusterId, kind, name, namespace]);

  const patch = (i: number, k: keyof Edit, v: string) =>
    setRows((s) => s.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const submit = async (dryRun: boolean) => {
    if (!clusterId) return;
    setBusy(true);
    try {
      const payload = rows.map((r) => ({
        name: r.name,
        request_cpu: r.request_cpu || '',
        request_memory: r.request_memory || '',
        limit_cpu: r.limit_cpu || '',
        limit_memory: r.limit_memory || '',
      }));
      const res = await api.updateWorkloadResources(clusterId, kind, name, namespace, payload, dryRun);
      if (dryRun) {
        setChanged(res.changed || []);
        setWarnings(res.warnings || []);
        message.info(res.message);
      } else {
        message.success(res.message);
        (res.changed || []).forEach((c) => message.info(c, 3));
        onSaved();
        onClose();
      }
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '保存失败');
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    Modal.confirm({
      title: `确认修改 ${kind} ${name} 的资源限制？`,
      width: 560,
      content: (
        <div>
          {changed?.length ? (
            <ul style={{ paddingLeft: 18, margin: '0 0 8px' }}>
              {changed.map((c) => <li key={c} style={{ fontSize: 12 }}>{c}</li>)}
            </ul>
          ) : (
            <div style={{ marginBottom: 8 }}>尚未校验，将直接提交</div>
          )}
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Pod 模板变了，会触发滚动重建：新 Pod 起来、旧 Pod 才退出，期间副本数可能短暂减少。
            内存 limit 调小且应用实际用量超过它，会导致 OOMKilled 反复重启。
          </Typography.Text>
        </div>
      ),
      okText: '确认修改',
      onOk: () => submit(false),
    });
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={860}
      title={`资源限制 · ${kind} ${name}`}
      footer={
        <Space>
          <Button onClick={onClose}>取消</Button>
          <Button icon={<SafetyOutlined />} loading={busy} onClick={() => submit(true)}>先校验</Button>
          <Button type="primary" loading={busy} onClick={apply}>保存</Button>
        </Space>
      }
    >
      <div style={{ maxHeight: 480, overflow: 'auto' }}>
        {loading && <div style={{ padding: 16 }}>加载中…</div>}
        {warnings.map((w) => (
          <Alert key={w} type="warning" showIcon message={w} style={{ marginBottom: 10 }} />
        ))}
        {rows.map((r, i) => (
          <div key={r.name} style={{ marginBottom: 14 }}>
            <Space size={6} style={{ marginBottom: 6 }}>
              <b>{r.name}</b>
              <Tag>{r.image?.split('/').pop()}</Tag>
              {!r.request_cpu && !r.request_memory && <Tag color="red">未设置 requests</Tag>}
            </Space>
            <Space size={12} wrap>
              <Field label="requests.cpu" hint="如 100m / 1" value={r.request_cpu || ''} placeholder="100m"
                onChange={(v) => patch(i, 'request_cpu', v)} />
              <Field label="requests.memory" hint="如 128Mi / 1Gi" value={r.request_memory || ''} placeholder="128Mi"
                onChange={(v) => patch(i, 'request_memory', v)} />
              <Field label="limits.cpu" hint="留空=不限制" value={r.limit_cpu || ''} placeholder="1"
                onChange={(v) => patch(i, 'limit_cpu', v)} />
              <Field label="limits.memory" hint="超了会 OOMKilled" value={r.limit_memory || ''} placeholder="512Mi"
                onChange={(v) => patch(i, 'limit_memory', v)} />
            </Space>
            {i < rows.length - 1 && <Divider style={{ margin: '12px 0 0' }} />}
          </div>
        ))}
        {init.length > 0 && (
          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--zb-text-3)' }}>
            初始化容器：{init.map((c) => `${c.name}（${c.request_cpu || '—'} / ${c.request_memory || '—'}）`).join('、')}
            （这里不修改）
          </div>
        )}
      </div>
      {changed && (
        <div style={{ marginTop: 12, padding: 10, borderRadius: 6, background: 'var(--zb-surface2)', fontSize: 12 }}>
          {changed.length ? <>校验通过，将变更：{changed.join('；')}</> : '内容没有变化'}
        </div>
      )}
    </Modal>
  );
}
