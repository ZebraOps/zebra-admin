import { useEffect, useState } from 'react';
import { Modal, Input, Button, Space, Tag, message, Typography, Empty, Popconfirm } from 'antd';
import { PlusOutlined, DeleteOutlined, SafetyOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/k8s-cluster';
import type { ConfigChange } from '@/service/api/publish/k8s-cluster';
import { isHandledError } from '@/service/request';

const { TextArea } = Input;

const diffText = (c: ConfigChange) => {
  const parts: string[] = [];
  if (c.added?.length) parts.push(`新增 ${c.added.length} 个键：${c.added.join('、')}`);
  if (c.updated?.length) parts.push(`修改 ${c.updated.length} 个键：${c.updated.join('、')}`);
  if (c.removed?.length) parts.push(`删除 ${c.removed.length} 个键：${c.removed.join('、')}`);
  return parts.length ? parts.join('；') : '内容没有变化';
};

/* ── ConfigMap 编辑器：值可见、可增删键 ───────────────────── */

export function ConfigMapEditor({
  open, clusterId, namespace, name, onClose, onSaved,
}: {
  open: boolean; clusterId?: number; namespace: string; name: string; onClose: () => void; onSaved: () => void;
}) {
  const [rows, setRows] = useState<{ k: string; v: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [binary, setBinary] = useState<string[]>([]);
  const [preview, setPreview] = useState<ConfigChange | null>(null);

  useEffect(() => {
    if (!open || !clusterId) return;
    setLoading(true);
    api.getConfigMap(clusterId, name, namespace)
      .then((d) => {
        setRows(Object.entries(d.data || {}).map(([k, v]) => ({ k, v })));
        setBinary(d.binary_keys || []);
        setPreview(null);
      })
      .catch((e) => { if (!isHandledError(e)) message.error(e?.message || '读取失败'); })
      .finally(() => setLoading(false));
  }, [open, clusterId, namespace, name]);

  const asMap = () => {
    const m: Record<string, string> = {};
    for (const r of rows) if (r.k.trim()) m[r.k.trim()] = r.v;
    return m;
  };

  const run = async (dryRun: boolean) => {
    if (!clusterId) return;
    setSaving(true);
    try {
      const ch = await api.updateConfigMap(clusterId, name, namespace, asMap(), dryRun);
      if (dryRun) {
        setPreview(ch);
        message.info(ch.message);
      } else {
        message.success(`已保存：${diffText(ch)}`);
        onSaved();
        onClose();
      }
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const apply = () => {
    Modal.confirm({
      title: '确认修改这个 ConfigMap？',
      width: 560,
      content: (
        <div>
          <div style={{ marginBottom: 8 }}>{preview ? diffText(preview) : '尚未校验，将直接提交'}</div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            这是覆盖式更新：提交后的内容就是集群里的全部内容，被删掉的键会立即消失。
            依赖这些键的 Pod 不会自动重启，需要重新部署才生效。
          </Typography.Text>
        </div>
      ),
      okText: '确认保存',
      onOk: () => run(false),
    });
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={860}
      title={`编辑配置字典 · ${namespace}/${name}`}
      footer={
        <Space>
          <Button onClick={onClose}>取消</Button>
          <Button icon={<SafetyOutlined />} loading={saving} onClick={() => run(true)}>先校验</Button>
          <Button type="primary" loading={saving} onClick={apply} disabled={!rows.length && !preview}>保存</Button>
        </Space>
      }
    >
      <div style={{ maxHeight: 460, overflow: 'auto', paddingRight: 4 }}>
        {loading && <div style={{ padding: 16 }}>加载中…</div>}
        {!loading && !rows.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有键" />}
        {rows.map((r, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'flex-start' }}>
            <Input
              placeholder="键" style={{ width: 220 }} value={r.k}
              onChange={(e) => setRows((s) => s.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))}
            />
            <TextArea
              autoSize={{ minRows: 1, maxRows: 4 }} value={r.v} placeholder="值"
              onChange={(e) => setRows((s) => s.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))}
            />
            <Button type="text" danger icon={<DeleteOutlined />} onClick={() => setRows((s) => s.filter((_, j) => j !== i))} />
          </div>
        ))}
        <Button type="dashed" block icon={<PlusOutlined />} onClick={() => setRows((s) => [...s, { k: '', v: '' }])}>
          新增键
        </Button>
        {binary.length > 0 && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--zb-text-3)' }}>
            二进制键：{binary.map((b) => <Tag key={b}>{b}</Tag>)}（这里不展示也不修改，保存时保持原样）
          </div>
        )}
      </div>
      {preview && (
        <div style={{ marginTop: 12, padding: 10, borderRadius: 6, background: 'var(--zb-surface2)', fontSize: 12 }}>
          校验结果：{diffText(preview)}
        </div>
      )}
    </Modal>
  );
}

/* ── Secret 编辑器：只写不读 ─────────────────────────────── */

export function SecretEditor({
  open, clusterId, namespace, name, onClose, onSaved,
}: {
  open: boolean; clusterId?: number; namespace: string; name: string; onClose: () => void; onSaved: () => void;
}) {
  const [keys, setKeys] = useState<{ k: string; bytes: number }[]>([]);
  const [rows, setRows] = useState<{ k: string; v: string }[]>([{ k: '', v: '' }]);
  const [remove, setRemove] = useState<string[]>([]);
  const [secretType, setSecretType] = useState('');
  const [preview, setPreview] = useState<ConfigChange | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !clusterId) return;
    api.getSecret(clusterId, name, namespace)
      .then((d) => {
        setKeys(d.keys.map((k) => ({ k, bytes: d.key_bytes?.[k] ?? 0 })));
        setSecretType(d.type);
        setRows([{ k: '', v: '' }]);
        setRemove([]);
        setPreview(null);
      })
      .catch((e) => { if (!isHandledError(e)) message.error(e?.message || '读取失败'); });
  }, [open, clusterId, namespace, name]);

  const run = async (dryRun: boolean) => {
    if (!clusterId) return;
    const set: Record<string, string> = {};
    for (const r of rows) if (r.k.trim() && r.v) set[r.k.trim()] = r.v;
    if (!Object.keys(set).length && !remove.length) {
      message.warning('没有要做的事：填一个新值，或勾选要删除的键');
      return;
    }
    setSaving(true);
    try {
      const ch = await api.updateSecret(clusterId, name, namespace, set, remove, dryRun);
      if (dryRun) { setPreview(ch); message.info(ch.message); }
      else { message.success(`已保存：${diffText(ch)}`); onSaved(); onClose(); }
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const apply = () => {
    Modal.confirm({
      title: '确认写入这个 Secret？',
      width: 560,
      content: (
        <div>
          <div style={{ marginBottom: 8 }}>{preview ? diffText(preview) : '尚未校验，将直接提交'}</div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            值写入后无法再从这个页面读回来（只存不回显）。确认无误再保存；
            依赖它的 Pod 需要重启才会读到新值。
          </Typography.Text>
        </div>
      ),
      okText: '确认写入',
      onOk: () => run(false),
    });
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={820}
      title={`编辑密钥 · ${namespace}/${name}`}
      footer={
        <Space>
          <Button onClick={onClose}>取消</Button>
          <Button icon={<SafetyOutlined />} loading={saving} onClick={() => run(true)}>先校验</Button>
          <Button type="primary" loading={saving} onClick={apply}>保存</Button>
        </Space>
      }
    >
      <Space size={8} style={{ marginBottom: 12 }}>
        <Tag>{secretType}</Tag>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          已有键的内容不展示、也不会被回读；留空的键不修改
        </Typography.Text>
      </Space>

      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, color: 'var(--zb-text-2)' }}>已有键</div>
        <Space wrap size={6}>
          {keys.map((k) => {
            const marked = remove.includes(k.k);
            return (
              <Tag
                key={k.k}
                color={marked ? 'red' : undefined}
                style={{ cursor: 'pointer', textDecoration: marked ? 'line-through' : 'none' }}
                onClick={() => setRemove((r) => (marked ? r.filter((x) => x !== k.k) : [...r, k.k]))}
              >
                {k.k}（{k.bytes} 字节）{marked ? ' 待删除' : ''}
              </Tag>
            );
          })}
          {!keys.length && <Typography.Text type="secondary">没有键</Typography.Text>}
        </Space>
        <div style={{ fontSize: 12, color: 'var(--zb-text-3)', marginTop: 4 }}>
          点键名标记删除（再点一次取消）；不点就保持原值。
        </div>
      </div>

      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, color: 'var(--zb-text-2)' }}>新增 / 覆盖</div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <Input
            placeholder="键" style={{ width: 220 }} value={r.k}
            onChange={(e) => setRows((s) => s.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))}
          />
          <Input.Password
            placeholder="值（只写不回显）" value={r.v}
            onChange={(e) => setRows((s) => s.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))}
          />
          <Popconfirm title="移除这一行？" onConfirm={() => setRows((s) => s.filter((_, j) => j !== i))}>
            <Button type="text" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </div>
      ))}
      <Button type="dashed" block icon={<PlusOutlined />} onClick={() => setRows((s) => [...s, { k: '', v: '' }])}>
        再加一个键
      </Button>

      {preview && (
        <div style={{ marginTop: 12, padding: 10, borderRadius: 6, background: 'var(--zb-surface2)', fontSize: 12 }}>
          校验结果：{diffText(preview)}
        </div>
      )}
    </Modal>
  );
}
