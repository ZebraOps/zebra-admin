/**
 * 告警源接入向导：选类型 → 贴样例 → 推断 → 试跑 → 保存。
 *
 * 设计上的三个决定：
 * 1. **推断不落库**：用户看到草案、试跑通过之后才写 `alert_source_mappings`，
 *    避免「向导中途退出留下半成品模板」。
 * 2. **草案可编辑**：推断是规则引擎，覆盖常见约定但不是全知；给一个「高级」折叠面板
 *    直接改 JSON，比关掉向导去列表里改更省事。
 * 3. **试跑用同一份草案**：预览接口收的就是待保存的 mapping，所以「测出来什么样」
 *    和「上线后什么样」是同一条代码路径，不存在预览一套、运行时另一套。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Collapse, Drawer, Empty, Input, Space, Steps, Table, Tag, Typography, message } from 'antd';
import { CheckCircleOutlined, CopyOutlined } from '@ant-design/icons';
import * as api from '@/service/api/alert';
import { isHandledError } from '@/service/request';

const KINDS = [
  {
    key: 'alertmanager',
    title: 'Prometheus / Alertmanager',
    desc: '标准 webhook：alerts[] + labels + annotations',
    sample: `{
  "status": "firing",
  "alerts": [
    {
      "status": "firing",
      "labels": {
        "alertname": "HighErrorRate",
        "severity": "critical",
        "service": "pos-localserver",
        "env": "prod",
        "instance": "10.0.3.21:9100"
      },
      "annotations": { "summary": "错误率 12%" }
    },
    {
      "status": "firing",
      "labels": {
        "alertname": "DiskFull",
        "severity": "warning",
        "service": "db-primary",
        "env": "prod",
        "instance": "10.0.3.9:9100"
      },
      "annotations": { "summary": "根分区剩余 1.2G" }
    }
  ]
}`
  },
  {
    key: 'feishu',
    title: '飞书告警机器人',
    desc: '卡片消息里的告警事件（title / level / 服务名）',
    sample: `{
  "header": { "event_type": "alert" },
  "event": {
    "alerts": [
      { "title": "支付回调超时", "level": "critical", "service": "payment", "env": "prod" }
    ]
  }
}`
  },
  {
    key: 'webhook',
    title: '通用 webhook',
    desc: '自建系统的平铺 JSON，字段名自己定',
    sample: `{
  "title": "磁盘使用率 96%",
  "level": "warning",
  "app": "db-primary",
  "env": "prod",
  "host": "db-01",
  "message": "根分区剩余 1.2G"
}`
  }
] as const;

const TARGET_LABEL: Record<string, string> = {
  name: '告警名',
  severity: '级别',
  service: '服务',
  environment: '环境',
  status: '状态',
  summary: '摘要',
  entity_id: '实体'
};

interface Props {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}

export default function OnboardWizard({ open, onClose, onDone }: Props) {
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<string>('alertmanager');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [sampleText, setSampleText] = useState<string>(KINDS[0].sample);
  const [inferred, setInferred] = useState<api.InferResult | null>(null);
  const [mappingText, setMappingText] = useState('');
  const [editedMapping, setEditedMapping] = useState<api.MappingDraft | null>(null);
  const [preview, setPreview] = useState<api.PreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedHint, setSavedHint] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setKind('alertmanager');
    setName('');
    setDesc('');
    setSampleText(KINDS[0].sample);
    setInferred(null);
    setPreview(null);
    setMappingText('');
    setEditedMapping(null);
    setSavedHint('');
  }, [open]);

  const currentKind = useMemo(() => KINDS.find((k) => k.key === kind) ?? KINDS[0], [kind]);

  const pickKind = (k: (typeof KINDS)[number]) => {
    setKind(k.key);
    setSampleText(k.sample);
    setInferred(null);
    setPreview(null);
    if (!name) setName('');
  };

  const parseSample = () => {
    try {
      return JSON.parse(sampleText);
    } catch {
      message.error('样例不是合法 JSON');
      return undefined;
    }
  };

  const runInfer = useCallback(async () => {
    const sample = parseSample();
    if (sample === undefined) return;
    setBusy(true);
    try {
      const r = await api.inferMapping({ source_kind: kind, sample });
      setInferred(r);
      setMappingText(JSON.stringify(r.draft, null, 2));
      setEditedMapping(r.draft);
      setPreview(null);
      setStep(1);
    } catch (err) {
      if (!isHandledError(err)) message.error('推断失败，检查样例内容');
    } finally {
      setBusy(false);
    }
  }, [kind, sampleText]);

  const activeMapping = useMemo<api.MappingDraft | null>(() => {
    if (!mappingText.trim()) return editedMapping;
    try {
      return JSON.parse(mappingText) as api.MappingDraft;
    } catch {
      return editedMapping;
    }
  }, [mappingText, editedMapping]);

  const runPreview = useCallback(async () => {
    const sample = parseSample();
    if (sample === undefined) return;
    if (!activeMapping) {
      message.error('映射配置不是合法 JSON');
      return;
    }
    setBusy(true);
    try {
      const r = await api.previewMapping({ mapping: activeMapping as unknown as Record<string, unknown>, sample });
      setPreview(r);
      setStep(2);
      if (!r.count) message.warning(r.note || '没有解析出任何告警');
    } catch (err) {
      if (!isHandledError(err)) message.error('试跑失败');
    } finally {
      setBusy(false);
    }
  }, [activeMapping, sampleText]);

  const save = async () => {
    if (!name.trim()) {
      message.error('先填模板名（它同时是接入路径）');
      return;
    }
    if (!activeMapping) {
      message.error('映射配置不是合法 JSON');
      return;
    }
    setBusy(true);
    try {
      await api.putMapping({ name: name.trim(), description: desc, mapping: activeMapping as unknown as Record<string, unknown> });
      setSavedHint(`/alert/api/ingest/map/${name.trim()}`);
      message.success('模板已保存');
      onDone();
    } catch (err) {
      if (!isHandledError(err)) message.error('保存失败');
    } finally {
      setBusy(false);
    }
  };

  const copyEndpoint = () => {
    void navigator.clipboard?.writeText(`${location.origin}${savedHint.replace('/alert', '/alert')}`);
    message.success('接入地址已复制');
  };

  return (
    <Drawer
      open={open}
      width={820}
      title="接入一个新告警源"
      onClose={onClose}
      footer={
        <Space style={{ float: 'right' }}>
          {savedHint ? (
            <Button type="primary" onClick={onClose}>完成</Button>
          ) : (
            <>
          {step > 0 && <Button onClick={() => setStep(step - 1)}>上一步</Button>}
          {step === 1 && (
            <Button loading={busy} onClick={runInfer}>
              {inferred ? '重新推断' : '推断字段'}
            </Button>
          )}
          {step === 1 && inferred && (
            <Button type="primary" loading={busy} onClick={runPreview}>
              试跑
            </Button>
          )}
          {step === 2 && <Button type="primary" loading={busy} onClick={save}>保存模板</Button>}
            </>
          )}
        </Space>
      }
    >
      <Steps
        current={step}
        size="small"
        items={[{ title: '选来源' }, { title: '贴样例并推断' }, { title: '试跑并保存' }]}
        style={{ marginBottom: 20 }}
      />

      {step === 0 && (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <div className="zo-text-caption">这个告警来自哪里？不同的源字段结构不一样，先选一个模板再改。</div>
          <Space direction="vertical" size={8} style={{ width: '100%' }}>
            {KINDS.map((k) => (
              <Card
                key={k.key}
                size="small"
                hoverable
                onClick={() => pickKind(k)}
                style={{
                  borderColor: kind === k.key ? 'var(--zb-accent)' : undefined,
                  boxShadow: kind === k.key ? 'inset 3px 0 0 var(--zb-accent)' : undefined
                }}
              >
                <Space direction="vertical" size={2}>
                  <Space size={8}>
                    <Typography.Text strong>{k.title}</Typography.Text>
                    {kind === k.key && <Tag color="blue">已选</Tag>}
                  </Space>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>{k.desc}</Typography.Text>
                </Space>
              </Card>
            ))}
          </Space>
          <Space.Compact style={{ width: '100%' }}>
            <Input placeholder="模板名（也是接入路径，如 prom-prod）" value={name} onChange={(e) => setName(e.target.value)} />
            <Input placeholder="说明（可选）" value={desc} onChange={(e) => setDesc(e.target.value)} />
          </Space.Compact>
          <Button type="primary" onClick={() => setStep(1)}>下一步：贴样例</Button>
        </Space>
      )}

      {step === 1 && (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <div>
            <div className="zo-text-caption" style={{ marginBottom: 4 }}>
              贴一条真实告警 —— 别用自己编的字段名，推断就是按真实结构来的
            </div>
            <Input.TextArea
              rows={12}
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12 }}
            />
          </div>

          {!inferred && (
            <Alert
              type="info"
              showIcon
              message="贴好样例后点右下角「推断字段」"
              description="系统会按样例里真实出现的键名推断告警名、级别、服务、实体，并生成级别对照表；推断结果在下一步试跑前都可以改。"
            />
          )}

          {inferred && (
            <>
              {inferred.warnings.length > 0 ? (
                <Alert
                  type="warning"
                  showIcon
                  message={`推断了 ${inferred.found.length} 个字段，但有 ${inferred.warnings.length} 处需要确认`}
                  description={
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                      {inferred.warnings.map((w) => <li key={w}>{w}</li>)}
                    </ul>
                  }
                />
              ) : (
                <Alert type="success" showIcon message={`样例解析出 ${inferred.item_count} 条告警，字段都找到了`} />
              )}

              <Card size="small" title="推断结果" extra={<Tag>{currentKind.title}</Tag>}>
                <Table
                  size="small"
                  className="zo-table"
                  rowKey="target"
                  scroll={{ x: 'max-content' }}
                  pagination={false}
                  dataSource={inferred.found}
                  columns={[
                    { title: '目标字段', dataIndex: 'target', width: 110, render: (v: string) => TARGET_LABEL[v] ?? v },
                    { title: '取自', dataIndex: 'path', render: (v: string) => <code style={{ fontSize: 12 }}>{v}</code> },
                    { title: '依据', dataIndex: 'why', width: 140, render: (v: string) => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{v}</Typography.Text> }
                  ]}
                />
                {inferred.draft.severity_map && Object.keys(inferred.draft.severity_map).length > 0 && (
                  <div style={{ marginTop: 8, fontSize: 12 }}>
                    级别对照：
                    {Object.entries(inferred.draft.severity_map).map(([k, v]) => (
                      <Tag key={k} style={{ marginLeft: 6 }}>{k} → {v}</Tag>
                    ))}
                  </div>
                )}
              </Card>

              <Collapse
                ghost
                items={[
                  {
                    key: 'json',
                    label: '高级：直接改映射 JSON',
                    children: (
                      <Input.TextArea
                        rows={10}
                        value={mappingText}
                        onChange={(e) => setMappingText(e.target.value)}
                        style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12 }}
                      />
                    )
                  }
                ]}
              />
            </>
          )}
        </Space>
      )}

      {step === 2 && (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          {preview && preview.count > 0 ? (
            <Alert type="success" showIcon message={`会生成 ${preview.count} 条告警（样例解析出 ${preview.item_count} 条）`} />
          ) : (
            <Alert type="error" showIcon message={preview?.note || '没有解析出告警，返回上一步检查映射'} />
          )}

          {preview && preview.count > 0 && (
            <Card size="small" title="试跑结果">
              <Table
                size="small"
                className="zo-table"
                rowKey={(r) => `${r.name}-${r.entity_id}-${r.fingerprint}`}
                scroll={{ x: 'max-content' }}
                pagination={false}
                dataSource={preview.normalized}
                columns={[
                  { title: '告警名', dataIndex: 'name', ellipsis: true },
                  { title: '级别', dataIndex: 'severity', width: 70, render: (v: string) => <Tag color={v === 'P0' ? 'red' : v === 'P1' ? 'orange' : 'default'}>{v}</Tag> },
                  { title: '服务', dataIndex: 'service', width: 120, ellipsis: true },
                  { title: '环境', dataIndex: 'environment', width: 80 },
                  { title: '实体', width: 170, ellipsis: true, render: (_: unknown, r) => `${r.entity_kind}:${r.entity_id}` },
                  { title: '状态', dataIndex: 'status', width: 90, render: (v: string) => (v === 'resolved' ? '将恢复' : '将触发') }
                ]}
              />
            </Card>
          )}

          {savedHint ? (
            <Card size="small" title="源端接入地址" extra={<CheckCircleOutlined style={{ color: 'var(--zb-success)' }} />}>
              <div style={{ marginBottom: 6 }}>
                试跑通过、模板已保存。让该告警源向下面的地址发送原生 payload：
              </div>
              <Space.Compact style={{ width: '100%' }}>
                <Input readOnly value={savedHint} style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12 }} />
                <Button icon={<CopyOutlined />} onClick={copyEndpoint}>复制</Button>
              </Space.Compact>
              <div style={{ marginTop: 8, fontSize: 12, color: 'var(--zb-text-3)' }}>
                需要 token 时用请求头 <code>X-Alert-Token</code>；没有配 token 的模板直接发即可。
              </div>
            </Card>
          ) : (
            <Card size="small" title="保存后去哪配下一步">
              <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                <li>保存模板 → 得到接入地址 <code>/alert/api/ingest/map/&lt;模板名&gt;</code></li>
                <li>去「通知路由」建一条路由：按服务或级别选通道</li>
                <li>去「值班表」确认当前值班人和联系人绑定</li>
              </ol>
            </Card>
          )}

          {!savedHint && (!preview || preview.count === 0) && (
            <Card size="small">
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还不能保存：先让试跑产出至少一条告警" />
            </Card>
          )}
        </Space>
      )}
    </Drawer>
  );
}
