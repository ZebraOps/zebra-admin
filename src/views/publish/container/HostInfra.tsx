import { useEffect, useState } from 'react';
import { Drawer, Modal, Table, Space, Button, Select, Input, Tag, message, Progress, Empty } from 'antd';
import { EyeOutlined, ReloadOutlined, ThunderboltOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/linux-machine';
import { isHandledError } from '@/service/request';
import type { LinuxMachine, HostMetrics, BatchResult } from '@/service/api/publish/linux-machine';

const gib = (b?: number) => (b ? `${(b / 1024 / 1024 / 1024).toFixed(2)} GiB` : '-');

function Stat({ label, value, percent, hint }: { label: string; value: string; percent?: number; hint?: string }) {
  return (
    <div style={{ padding: 14, border: '1px solid var(--zb-border)', borderRadius: 8, minWidth: 200, flex: '1 1 200px' }}>
      <div style={{ fontSize: 12, color: 'var(--zb-text-3)', marginBottom: 6 }}>{label}</div>
      {percent === undefined ? (
        <div style={{ fontSize: 20, fontWeight: 600 }}>{value}</div>
      ) : (
        <>
          <Progress percent={percent} size="small" status={percent >= 85 ? 'exception' : 'normal'} />
          <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>{value}</div>
        </>
      )}
      {hint && <div style={{ fontSize: 12, color: 'var(--zb-text-3)', marginTop: 4 }}>{hint}</div>}
    </div>
  );
}

/** 主机指标抽屉：CPU / 内存 / 磁盘 / 负载 / uptime */
export function HostMetricsDrawer({
  open, machine, onClose,
}: { open: boolean; machine?: LinuxMachine | null; onClose: () => void }) {
  const [m, setM] = useState<HostMetrics | null>(null);
  const [loading, setLoading] = useState(false);

  const load = () => {
    if (!machine?.id) return;
    setLoading(true);
    api
      .getHostMetrics(machine.id)
      .then(setM)
      .catch((e) => {
        if (!isHandledError(e)) message.error(e?.message || '采集失败');
        setM(null);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, machine?.id]);

  const memPct = m && m.mem_total_bytes ? Math.round((m.mem_used_bytes / m.mem_total_bytes) * 1000) / 10 : undefined;
  const diskPct = m && m.disk_total_bytes ? Math.round((m.disk_used_bytes / m.disk_total_bytes) * 1000) / 10 : undefined;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={760}
      title={`监控 · ${machine?.name || ''}`}
      extra={<Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={load}>刷新</Button>}
    >
      {!m ? (
        <Empty description={loading ? '采集中…' : '暂无数据'} />
      ) : (
        <>
          <Space size={12} wrap style={{ marginBottom: 12 }}>
            <Tag>{m.os}</Tag>
            <Tag color="blue">{m.cores} 核</Tag>
            <Tag>已运行 {m.uptime}</Tag>
            <Tag>容器 {m.container_count}</Tag>
          </Space>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Stat
              label="CPU 使用率（瞬时）"
              value={`${m.cpu_usage_pct}%`}
              percent={m.cpu_usage_pct}
              hint={`负载 ${m.load1} / ${m.load5} / ${m.load15}`}
            />
            <Stat
              label="内存"
              value={`${gib(m.mem_used_bytes)} / ${gib(m.mem_total_bytes)}（可用 ${gib(m.mem_avail_bytes)}）`}
              percent={memPct}
            />
            <Stat
              label="根分区磁盘"
              value={`${gib(m.disk_used_bytes)} / ${gib(m.disk_total_bytes)}（剩余 ${gib(m.disk_free_bytes)}）`}
              percent={diskPct}
            />
          </div>
          <div style={{ marginTop: 12, fontSize: 12, color: 'var(--zb-text-3)' }}>
            CPU 使用率是两次 /proc/stat 采样（0.3 秒）算出的瞬时值；负载是排队长度，跟核数一起看才有意义。
            数据走 SSH 采集，目标机不需要装 agent。
          </div>
        </>
      )}
    </Drawer>
  );
}

/** 批量命令：在一批机器上跑同一条命令 */
export function BatchCommandModal({
  open, onClose,
}: { open: boolean; onClose: () => void }) {
  const [machines, setMachines] = useState<LinuxMachine[]>([]);
  const [ids, setIds] = useState<number[]>([]);
  const [command, setCommand] = useState('');
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<BatchResult[]>([]);
  // 两段式：先预览拿到确认码，再执行。改了机器或命令，确认码立即作废。
  const [token, setToken] = useState('');
  const [preview, setPreview] = useState<BatchResult[]>([]);
  const [previewing, setPreviewing] = useState(false);

  // 打开时拉一次机器列表（分页接口，取前 200 台够用）
  useEffect(() => {
    if (!open) return;
    api.fetchLinuxMachines({ page: 1, size: 200 })
      .then((res: { records?: LinuxMachine[] }) => setMachines(Array.isArray(res?.records) ? res.records : []))
      .catch(() => setMachines([]));
  }, [open]);

  const doPreview = async () => {
    if (!ids.length) { message.warning('先选机器'); return; }
    if (!command.trim()) { message.warning('先写命令'); return; }
    setPreviewing(true);
    try {
      const r = await api.batchCommandPreview(ids, command.trim(), 60);
      setPreview(Array.isArray(r?.preview) ? r.preview : []);
      setToken(r?.confirm_token || '');
      message.success(`将在这 ${ids.length} 台机器上执行，确认后点「执行」`);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '预览失败');
    } finally {
      setPreviewing(false);
    }
  };

  const run = async () => {
    if (!ids.length) { message.warning('先选机器'); return; }
    if (!command.trim()) { message.warning('先写命令'); return; }
    if (!token) { message.warning('请先点「预览」确认目标机器'); return; }
    setRunning(true);
    try {
      const list = await api.batchCommand(ids, command.trim(), token, 60);
      setToken('');
      setResults(Array.isArray(list) ? list : []);
      const failed = (list || []).filter((r) => r.error).length;
      if (failed) message.warning(`完成，${failed} 台失败`);
      else message.success('全部执行完成');
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '执行失败');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={960}
      title="批量执行命令"
      footer={[
        <Button key="close" onClick={onClose}>关闭</Button>,
        <Button key="preview" icon={<EyeOutlined />} loading={previewing} onClick={doPreview}>预览目标</Button>,
        <Button key="run" type="primary" icon={<ThunderboltOutlined />} loading={running}
          disabled={!token} onClick={run}>执行</Button>,
      ]}
    >
      <Space direction="vertical" size={10} style={{ width: '100%' }}>
        <Select
          mode="multiple"
          allowClear
          placeholder="选择机器（可多选）"
          style={{ width: '100%' }}
          value={ids}
          onChange={(v) => { setIds(v); setToken(''); setPreview([]); }}
          options={machines.map((mm) => ({ label: `${mm.name}（${mm.host}）`, value: mm.id as number }))}
        />
        <Input.TextArea
          rows={3}
          placeholder="例如：df -h / ; free -m ; uptime"
          value={command}
          onChange={(e) => { setCommand(e.target.value); setToken(''); setPreview([]); }}
        />
        <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>
          命令以登录用户身份在各机器执行，单台 60 秒超时，输出超过 8000 字会截断。
        </div>
        {preview.length > 0 && results.length === 0 && (
          <div>
            <div style={{ fontSize: 12, color: 'var(--zb-text-3)', marginBottom: 4 }}>
              将在以下 {preview.length} 台机器执行（尚未执行）：
            </div>
            <Table
              rowKey="server_id"
              size="small"
              scroll={{ x: 'max-content' }}
              pagination={false}
              dataSource={preview}
              columns={[
                { title: '机器', dataIndex: 'server_name', width: 180, ellipsis: true },
                { title: '地址', dataIndex: 'host', width: 180, ellipsis: true },
                {
                  title: '状态', render: (_: unknown, r: BatchResult) => (r.error
                    ? <Tag color="red">{r.error}</Tag>
                    : <Tag color="blue">待执行</Tag>),
                },
              ]}
            />
          </div>
        )}
        {results.length > 0 && (
          <Table
            rowKey="server_id"
            size="small"
            pagination={false}
            dataSource={results}
            columns={[
              { title: '机器', dataIndex: 'server_name', width: 160 },
              { title: '地址', dataIndex: 'host', width: 160 },
              {
                title: '结果', dataIndex: 'output', width: 120,
                render: (v: string, r: BatchResult) => (r.error
                  ? <Tag color="red">失败</Tag>
                  : <Tag color="green">成功</Tag>),
              },
              { title: '耗时', dataIndex: 'duration_ms', width: 90, render: (v: number) => `${v}ms` },
              {
                title: '输出', render: (_: unknown, r: BatchResult) => (
                  <pre style={{ margin: 0, fontSize: 12, maxHeight: 220, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
                    {r.error ? `[错误] ${r.error}` : r.output || '(无输出)'}
                  </pre>
                ),
              },
            ]}
          
            scroll={{ x: 'max-content' }}/>
        )}
      </Space>
    </Modal>
  );
}
