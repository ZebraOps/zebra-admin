import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space,
  Switch, Table, Tag, Tooltip, message
} from 'antd';
import {
  ApiOutlined, CheckCircleOutlined, DeleteOutlined, EditOutlined, PlusOutlined,
  ReloadOutlined, StarOutlined
} from '@ant-design/icons';

/**
 * 模型配置页：填 provider / base_url / key，点「测试连接」真调一次。
 * key 只写不读——列表里永远是掩码。
 */

const API = '/assistant/models';

type Model = {
  id: number; provider: string; model: string; base_url: string; key_masked: string;
  cost_in: number; cost_out: number; cost_cache_in: number; max_tokens: number;
  enabled: boolean; is_default: boolean; peak_pricing: boolean;
};

const PRESETS: Record<string, { base_url: string; hint: string }> = {
  deepseek: { base_url: 'https://api.deepseek.com/v1', hint: 'deepseek-chat / deepseek-reasoner' },
  openai: { base_url: 'https://api.openai.com/v1', hint: 'gpt-4o-mini / gpt-4.1' },
  qwen: { base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', hint: '阿里百炼（DashScope）：qwen-plus / glm-5.2 / deepseek-* / kimi-* 都能走这个地址' },
  lkeap: { base_url: 'https://api.lkeap.cloud.tencent.com/coding/v3', hint: 'glm-5 / kimi-k2.5' },
  zhipu: { base_url: 'https://open.bigmodel.cn/api/paas/v4', hint: '智谱开放平台直连：glm-4.6 / glm-4-plus（在百炼买的 GLM 不要用这个地址，走 qwen 那项）' },
  ollama: { base_url: 'http://127.0.0.1:11434/v1', hint: 'qwen2.5:7b（key 随便填）' },
  stub: { base_url: 'http://127.0.0.1:4199/v1', hint: '本地桩，用于验证链路' },
  custom: { base_url: '', hint: '任何 OpenAI 兼容端点' }
};

function authHeader(): Record<string, string> {
  try {
    const raw = localStorage.getItem('zebra_admin_token');
    const token = raw ? (JSON.parse(raw) as string) : '';
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function jsonFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...authHeader(), ...(init.headers || {}) }
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as any)?.detail || `HTTP ${r.status}`);
  return body as T;
}

export default function ModelSettings() {
  const [rows, setRows] = useState<Model[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Model | 'new' | null>(null);
  const [testing, setTesting] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<Record<number, any>>({});
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await jsonFetch<{ items: Model[] }>('');
      setRows(data.items || []);
    } catch (e: any) {
      message.error(`加载失败：${e.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const provider = Form.useWatch('provider', form);

  const openNew = () => {
    form.resetFields();
    form.setFieldsValue({
      provider: 'deepseek', base_url: PRESETS.deepseek.base_url, max_tokens: 2048,
      cost_in: 0, cost_out: 0, cost_cache_in: 0, peak_pricing: true
    });
    setEditing('new');
  };

  const openEdit = (row: Model) => {
    form.setFieldsValue({ ...row, api_key: '' });
    setEditing(row);
  };

  const submit = async () => {
    const values = await form.validateFields();
    try {
      if (editing === 'new') {
        await jsonFetch('', { method: 'POST', body: JSON.stringify(values) });
        message.success('已新增，点「测试连接」验证一下');
      } else if (editing) {
        const patch: Record<string, any> = { ...values };
        if (!patch.api_key) delete patch.api_key;         // 留空表示不改 key
        delete patch.provider;
        await jsonFetch(`/${editing.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
        message.success('已保存');
      }
      setEditing(null);
      await load();
    } catch (e: any) {
      message.error(`保存失败：${e.message}`);
    }
  };

  const test = async (row: Model) => {
    setTesting(row.id);
    try {
      const res = await jsonFetch<any>(`/${row.id}/test`, { method: 'POST' });
      setTestResult((m) => ({ ...m, [row.id]: res }));
      if (res.ok) message.success(`连通：${res.latency_ms}ms，${res.prompt_tokens}+${res.completion_tokens} tokens`);
      else message.error('连接失败，看表格里的错误摘要');
    } catch (e: any) {
      message.error(`测试失败：${e.message}`);
    } finally {
      setTesting(null);
    }
  };

  const setDefault = async (row: Model) => {
    try {
      await jsonFetch(`/${row.id}/default`, { method: 'POST' });
      message.success(`默认模型已切换为 ${row.model}`);
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const toggle = async (row: Model, enabled: boolean) => {
    try {
      await jsonFetch(`/${row.id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) });
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const remove = async (row: Model) => {
    try {
      await jsonFetch(`/${row.id}`, { method: 'DELETE' });
      message.success('已删除');
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const columns = useMemo(() => [
    {
      title: '模型', dataIndex: 'model', width: 220,
      render: (v: string, row: Model) => (
        <div>
          <div className="flex items-center gap-2">
            <span className="zb-text-table-strong text-[var(--zb-text-1)]">{v}</span>
            {row.is_default ? <Tag color="green">默认</Tag> : null}
            {!row.enabled ? <Tag>已停用</Tag> : null}
          </div>
          <div className="zb-text-code text-[var(--zb-text-3)]">{row.provider}</div>
        </div>
      )
    },
    {
      title: '接入地址', dataIndex: 'base_url', ellipsis: true,
      render: (v: string) => <span className="zb-text-code text-[var(--zb-text-3)]">{v}</span>
    },
    {
      title: 'API Key', dataIndex: 'key_masked', width: 150,
      render: (v: string) => (v ? <span className="zb-text-code">{v}</span> : <span className="text-[var(--zb-text-3)]">无需</span>)
    },
    {
      title: '成本（元/1K）', width: 240,
      render: (_: unknown, row: Model) => (
        <div className="zb-text-caption text-[var(--zb-text-3)]">
          <div className="whitespace-nowrap">入 {row.cost_in} · 缓存 {row.cost_cache_in}</div>
          <div className="whitespace-nowrap">
            出 {row.cost_out}
            {row.peak_pricing ? <Tag color="orange" style={{ marginLeft: 'var(--zb-sp-1)' }}>峰谷计价</Tag> : null}
          </div>
        </div>
      )
    },
    {
      title: '启用', dataIndex: 'enabled', width: 80,
      render: (v: boolean, row: Model) => (
        <Switch size="small" checked={v} onChange={(checked) => void toggle(row, checked)} />
      )
    },
    {
      title: '连接', width: 200,
      render: (_: unknown, row: Model) => {
        const r = testResult[row.id];
        if (!r) return <span className="zb-text-caption text-[var(--zb-text-3)]">未测试</span>;
        return r.ok
          ? <span className="zb-text-caption text-green-600"><CheckCircleOutlined /> {r.latency_ms}ms · {r.prompt_tokens}+{r.completion_tokens}</span>
          : <Tooltip title={r.error}><span className="zb-text-caption text-red-600">失败（悬停看原因）</span></Tooltip>;
      }
    },
    {
      // 固定在右侧：小屏横向滚动时操作按钮不会被滚走
      title: '操作', width: 260, fixed: 'right' as const,      render: (_: unknown, row: Model) => (
        <Space size={4}>
          <Button size="small" icon={<ApiOutlined />} loading={testing === row.id} onClick={() => void test(row)}>
            测试
          </Button>
          <Button size="small" icon={<StarOutlined />} disabled={row.is_default} onClick={() => void setDefault(row)}>
            设为默认
          </Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(row)} />
          <Popconfirm title="删除这个模型配置？" onConfirm={() => void remove(row)}>
            <Button size="small" danger icon={<DeleteOutlined />} disabled={row.is_default} />
          </Popconfirm>
        </Space>
      )
    }
  ], [testing, testResult]);

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="zb-page__eyebrow">Model Registry</div>
          <h2 className="zb-page__title">模型配置</h2>
          <p className="zb-page__desc">
            小马用这里配置的模型；换模型只改配置，不改代码。key 加密入库，页面只显示掩码。
          </p>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openNew}>新增模型</Button>
        </Space>
      </div>

      <Alert
        type="info"
        showIcon
        message="填完先点「测试连接」"
        description="测试会真发一次最小请求（只让它回「收到」），能验证 base_url、key、模型名三件事是否都对。"
      />

      <Card>
        <Table
          size="small"
          rowKey="id"
          loading={loading}
          dataSource={rows}
          columns={columns as any}
          pagination={false}
          // 列宽合计会超过容器：不给 scroll 时操作列（fixed:right）会整体溢出到表格外
          scroll={{ x: 'max-content' }}
        />
      </Card>

      {editing !== null && (
      <Modal
        title={editing === 'new' ? '新增模型' : '编辑模型'}
        open
        onCancel={() => setEditing(null)}
        onOk={() => void submit()}
        okText="保存"
        width={560}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="provider" label="服务商" rules={[{ required: true }]}>
            <Select
              options={Object.keys(PRESETS).map((k) => ({ value: k, label: k }))}
              onChange={(v) => form.setFieldsValue({ base_url: PRESETS[v]?.base_url || '' })}
              disabled={editing !== 'new'}
            />
          </Form.Item>
          <div className="zb-text-micro text-[var(--zb-text-3)] -mt-2 mb-3">
            {provider ? PRESETS[provider]?.hint : ''}
          </div>
          <Form.Item name="model" label="模型名" rules={[{ required: true }]}>
            <Input placeholder="deepseek-chat" />
          </Form.Item>
          <Form.Item
            name="base_url"
            label="接入地址（OpenAI 兼容）"
            rules={[
              { required: true },
              {
                // 踩过的坑：把网页控制台地址（platform.deepseek.com）当 API 端点填进来，
                // 那边对 POST /chat/completions 返回 429，看着像「限流」，其实是地址根本不对。
                validator: (_, v: string) => {
                  if (!v) return Promise.resolve();
                  if (!/^https?:\/\//.test(v)) return Promise.reject(new Error('要以 http:// 或 https:// 开头'));
                  if (!/\/(v\d+|compatible-mode|api|openai)/.test(v)) {
                    return Promise.reject(new Error('API 端点一般带版本路径（如 /v1、/v4、/compatible-mode/v1），你填的像是网页地址'));
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <Input placeholder="https://api.deepseek.com/v1" />
          </Form.Item>
          <Form.Item
            name="api_key"
            label={editing === 'new' ? 'API Key' : 'API Key（留空表示不修改）'}
          >
            <Input.Password placeholder="sk-..." autoComplete="new-password" />
          </Form.Item>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="cost_in" label="输入 · 缓存未命中（元/1K）" tooltip="DeepSeek 高峰价 2 元/百万 = 0.002">
              <InputNumber min={0} step={0.0001} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="cost_cache_in" label="输入 · 缓存命中（元/1K）" tooltip="DeepSeek 高峰价 0.04 元/百万 = 0.00004">
              <InputNumber min={0} step={0.00001} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="cost_out" label="输出（元/1K）" tooltip="DeepSeek 高峰价 8 元/百万 = 0.008；含思考 token">
              <InputNumber min={0} step={0.001} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="max_tokens" label="max_tokens">
              <InputNumber min={64} max={32768} style={{ width: '100%' }} />
            </Form.Item>
          </div>
          <Form.Item
            name="peak_pricing"
            label="峰谷计价（存的是高峰价，空闲时段自动打对折）"
            valuePropName="checked"
            tooltip="DeepSeek：周一至五 9-12、14-18 为高峰；其余时段半价（法定节假日未内置日历，会按高峰算）"
          >
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
      )}
    </div>
  );
}
