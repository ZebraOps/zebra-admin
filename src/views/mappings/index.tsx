import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Drawer, Empty, Input, message, Popconfirm, Space, Table, Tag, Typography } from 'antd';
import { PlusOutlined, RocketOutlined } from '@ant-design/icons';
import OnboardWizard from './Wizard';
import dayjs from 'dayjs';
import * as api from '@/service/api/alert';
import { isHandledError } from '@/service/request';

const SAMPLE = `{
  "data": {
    "alerts": [
      {
        "alertName": "CPUHigh",
        "level": "warning",
        "labels": { "service": "api", "env": "prod", "instance": "10.0.0.5" },
        "message": "CPU 92%",
        "status": "firing"
      }
    ]
  }
}`;

export default function Mappings() {
  const [rows, setRows] = useState<api.MappingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [mappingText, setMappingText] = useState('{\n  "items_path": "",\n  "fields": {}\n}');
  const [sampleText, setSampleText] = useState(SAMPLE);
  const [testResult, setTestResult] = useState<api.MappingTestResult | null>(null);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.listMappings();
      setRows(r.items ?? []);
    } catch (err) {
      if (!isHandledError(err)) message.error('加载映射模板失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setName('');
    setDesc('');
    setMappingText(
      JSON.stringify(
        {
          items_path: 'data.alerts',
          fields: {
            name: 'alertName|name|title',
            severity: 'level|severity',
            service: 'labels.service|service',
            environment: 'labels.env|environment',
            entity_id: 'labels.instance|instance',
            summary: 'message|summary',
            status: 'status'
          },
          labels_path: 'labels',
          severity_map: { critical: 'P0', error: 'P0', warning: 'P1', info: 'P2' },
          defaults: { severity: 'P2', status: 'firing' }
        },
        null,
        2
      )
    );
    setTestResult(null);
    setOpen(true);
  };

  const openEdit = (row: api.MappingRow) => {
    setName(row.name);
    setDesc(row.description || '');
    setMappingText(JSON.stringify(row.mapping ?? {}, null, 2));
    setTestResult(null);
    setOpen(true);
  };

  const parseMapping = () => {
    try {
      return JSON.parse(mappingText);
    } catch {
      message.error('映射配置不是合法 JSON');
      return null;
    }
  };

  const runTest = async () => {
    const m = parseMapping();
    if (!m) return;
    let sample: unknown;
    try {
      sample = JSON.parse(sampleText);
    } catch {
      message.error('样本不是合法 JSON');
      return;
    }
    setTesting(true);
    try {
      // 试映射前先保存（用未保存的配置测试会得到和实际上线不一致的结果）
      await api.putMapping({ name, description: desc, mapping: m });
      const r = await api.testMapping(name, sample as Record<string, unknown>);
      setTestResult(r);
      if (!r.count) message.warning('模板没解析出任何条目，检查 items_path / fields');
    } catch (err) {
      if (!isHandledError(err)) message.error('试映射失败');
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    const m = parseMapping();
    if (!m) return;
    try {
      await api.putMapping({ name, description: desc, mapping: m });
      message.success('已保存');
      setOpen(false);
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('保存失败');
    }
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card
        size="small"
        title="字段映射模板"
        extra={
          <Space>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              接一个新源：向导两步（贴样例自动推断 → 试跑确认），手写模板仍可用
            </Typography.Text>
            <Button size="small" icon={<PlusOutlined />} onClick={openNew}>
              手写模板
            </Button>
            <Button type="primary" size="small" icon={<RocketOutlined />} onClick={() => setWizardOpen(true)}>
              接入向导
            </Button>
          </Space>
        }
      >
        <Table<api.MappingRow>
          size="small"
          className="zo-table"
          rowKey="name"
          loading={loading}
          dataSource={rows}
          scroll={{ x: 'max-content' }}
          pagination={false}
          columns={[
            { title: '模板名', dataIndex: 'name', width: 220 },
            { title: '说明', dataIndex: 'description', ellipsis: true },
            { title: '来源类型', dataIndex: 'source_kind', width: 110, render: (v: string) => <Tag>{v || 'generic'}</Tag> },
            {
              title: '更新时间',
              dataIndex: 'updated_at',
              width: 160,
              render: (v: string) => <span style={{ color: 'var(--zo-text-3)' }}>{dayjs(v).format('MM-DD HH:mm')}</span>
            },
            {
              title: '操作',
              width: 160,
              render: (_, r) => (
                <Space size={4}>
                  <Button size="small" onClick={() => openEdit(r)}>
                    编辑
                  </Button>
                  <Popconfirm
                    title="删除这个模板？"
                    description="删除后该来源的接入地址会 404"
                    onConfirm={async () => {
                      await api.deleteMapping(r.name);
                      load();
                    }}
                  >
                    <Button size="small" danger>
                      删除
                    </Button>
                  </Popconfirm>
                </Space>
              )
            }
          ]}
          locale={{ emptyText: <Empty description="还没有模板" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
        />
      </Card>

      <Drawer
        open={open}
        width={760}
        title={name ? `模板 · ${name}` : '新建映射模板'}
        onClose={() => setOpen(false)}
        extra={
          <Space>
            <Button onClick={runTest} loading={testing}>
              试映射
            </Button>
            <Button type="primary" onClick={save}>
              保存
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Space.Compact style={{ width: '100%' }}>
            <Input placeholder="模板名（也是接入路径，如 datadog）" value={name} onChange={(e) => setName(e.target.value)} />
            <Input placeholder="说明" value={desc} onChange={(e) => setDesc(e.target.value)} />
          </Space.Compact>

          <div>
            <div className="zo-text-caption" style={{ marginBottom: 4 }}>
              映射配置（只描述怎么读字段：path 支持 <code>a.b.c</code>，多个候选用 <code>|</code> 分隔）
            </div>
            <Input.TextArea
              rows={12}
              value={mappingText}
              onChange={(e) => setMappingText(e.target.value)}
              style={{ fontFamily: 'var(--zo-font-mono)', fontSize: 12 }}
            />
          </div>

          <div>
            <div className="zo-text-caption" style={{ marginBottom: 4 }}>
              原始样本（贴一份真实告警，点「试映射」看翻译结果 —— 不发真告警也能验证）
            </div>
            <Input.TextArea
              rows={8}
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              style={{ fontFamily: 'var(--zo-font-mono)', fontSize: 12 }}
            />
          </div>

          {testResult ? (
            <Card size="small" title={`试映射结果（${testResult.count} 条）`}>
              <Table
                size="small"
                className="zo-table"
                rowKey={(r: api.MappingTestRow) => `${r.name}-${r.entity_id}`}
                dataSource={testResult.normalized}
                scroll={{ x: 'max-content' }}
                pagination={false}
                columns={[
                  { title: '名称', dataIndex: 'name' },
                  { title: '级别', dataIndex: 'severity', width: 70 },
                  { title: '服务', dataIndex: 'service', width: 100 },
                  { title: '实体', width: 160, render: (_: unknown, r: api.MappingTestRow) => `${r.entity_kind}:${r.entity_id}` },
                  { title: '状态', dataIndex: 'status', width: 90 }
                ]}
              />
            </Card>
          ) : null}
        </Space>
      </Drawer>

      <OnboardWizard open={wizardOpen} onClose={() => setWizardOpen(false)} onDone={load} />
    </Space>
  );
}
