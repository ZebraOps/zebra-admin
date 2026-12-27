import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Card, Col, Form, Input, InputNumber, Modal, Popconfirm, Progress, Row, Select, Space,
  Switch, Table, Tag, Tooltip, message
} from 'antd';
import {
  ApiOutlined, CheckCircleOutlined, DeleteOutlined, DollarOutlined, EditOutlined, PlusOutlined,
  ReloadOutlined, SettingOutlined, StarOutlined, SwapOutlined
} from '@ant-design/icons';
import StatTile from '@/components/dashboard/StatTile';
import { PageHeadExtra } from '@/components/PageHead';
import { agentJsonFetch } from '@/service/api/agent/client';

const API = '/assistant/models';

type Model = {
  id: number;
  provider: string;
  model: string;
  base_url: string;
  key_masked: string;
  cost_in: number;
  cost_out: number;
  cost_cache_in: number;
  max_tokens: number;
  enabled: boolean;
  is_default: boolean;
  peak_pricing: boolean;
  fallback_model_id?: number | null;
};

interface ModelStat30d {
  model: string;
  xiaoma_calls: number;
  rag_calls: number;
  tokens: number;
  cost: number;
  errors: number;
  failover_hits: number;
}

interface BillingSummary {
  budget: {
    daily_budget_yuan: number;
    monthly_budget_yuan: number;
    exceed_readonly: boolean;
    exceeded: boolean;
    reason: string;
  };
  today: {
    cost_yuan: number;
    tokens: number;
    xiaoma_calls: number;
    rag_calls: number;
  };
  month: {
    cost_yuan: number;
    tokens: number;
    xiaoma_calls: number;
    rag_calls: number;
  };
  failovers_7d: number;
  by_model_30d: ModelStat30d[];
}

const PRESETS: Record<string, { base_url: string; hint: string }> = {
  deepseek: { base_url: 'https://api.deepseek.com/v1', hint: 'deepseek-chat / deepseek-reasoner' },
  openai: { base_url: 'https://api.openai.com/v1', hint: 'gpt-4o-mini / gpt-4.1' },
  qwen: { base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', hint: '阿里百炼（DashScope）：qwen-plus / glm-5.2 / deepseek-* / kimi-* 都能走这个地址' },
  lkeap: { base_url: 'https://api.lkeap.cloud.tencent.com/coding/v3', hint: 'glm-5 / kimi-k2.5' },
  zhipu: { base_url: 'https://open.bigmodel.cn/api/paas/v4', hint: '智谱开放平台直连：glm-4.6 / glm-4-plus（在百炼买的 GLM 不要用这个地址，走 qwen 那项）' },
  ollama: { base_url: 'http://127.0.0.1:11434/v1', hint: 'qwen2.5:7b（key 随便填）' },
  stub: { base_url: 'http://127.0.0.1:4199/v1', hint: '本地桩，用于验证链路与故障降级兜底' },
  custom: { base_url: '', hint: '任何 OpenAI 兼容端点' }
};

async function jsonFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  return agentJsonFetch<T>(`${API}${path}`, init);
}

export default function ModelSettings() {
  const [rows, setRows] = useState<Model[]>([]);
  const [billing, setBilling] = useState<BillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Model | 'new' | null>(null);
  const [budgetModal, setBudgetModal] = useState(false);
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [testing, setTesting] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<Record<number, any>>({});
  const [form] = Form.useForm();
  const [budgetForm] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, bill] = await Promise.all([
        jsonFetch<{ items: Model[] }>(''),
        jsonFetch<BillingSummary>('/billing').catch(() => null)
      ]);
      setRows(data.items || []);
      setBilling(bill);
    } catch (e: any) {
      message.error(`加载失败：${e.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const provider = Form.useWatch('provider', form);

  const byId = useMemo(() => new Map(rows.map(r => [r.id, r])), [rows]);
  const statByModel = useMemo(
    () => new Map((billing?.by_model_30d || []).map(s => [s.model, s])),
    [billing]
  );

  const openNew = () => {
    form.resetFields();
    form.setFieldsValue({
      provider: 'deepseek',
      base_url: PRESETS.deepseek.base_url,
      max_tokens: 2048,
      cost_in: 0,
      cost_out: 0,
      cost_cache_in: 0,
      peak_pricing: true,
      fallback_model_id: 0
    });
    setEditing('new');
  };

  const openEdit = (row: Model) => {
    form.setFieldsValue({
      ...row,
      api_key: '',
      fallback_model_id: row.fallback_model_id ?? 0
    });
    setEditing(row);
  };

  const openBudgetModal = () => {
    budgetForm.setFieldsValue({
      daily_budget_yuan: billing?.budget.daily_budget_yuan ?? 50,
      monthly_budget_yuan: billing?.budget.monthly_budget_yuan ?? 500,
      exceed_readonly: billing?.budget.exceed_readonly ?? true
    });
    setBudgetModal(true);
  };

  const saveBudget = async () => {
    const v = await budgetForm.validateFields();
    setBudgetSaving(true);
    try {
      await agentJsonFetch('/agent/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          items: [
            { key: 'feature.agent.daily_budget_yuan', value: String(v.daily_budget_yuan ?? 0) },
            { key: 'feature.agent.monthly_budget_yuan', value: String(v.monthly_budget_yuan ?? 0) },
            { key: 'feature.agent.budget_exceed_readonly', value: v.exceed_readonly ? 'true' : 'false' }
          ]
        })
      });
      message.success('预算配额与熔断策略已更新（即时热生效）');
      setBudgetModal(false);
      await load();
    } catch (e: any) {
      message.error(`保存预算失败：${e.message}`);
    } finally {
      setBudgetSaving(false);
    }
  };

  const submit = async () => {
    const values = await form.validateFields();
    try {
      if (editing === 'new') {
        const payload = {
          ...values,
          fallback_model_id: values.fallback_model_id ? Number(values.fallback_model_id) : null
        };
        await jsonFetch('', { method: 'POST', body: JSON.stringify(payload) });
        message.success('已新增，点「测试」验证一下');
      } else if (editing) {
        const patch: Record<string, any> = {
          ...values,
          fallback_model_id: values.fallback_model_id ? Number(values.fallback_model_id) : 0
        };
        if (!patch.api_key) delete patch.api_key;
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
      setTestResult(m => ({ ...m, [row.id]: res }));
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

  const columns = useMemo(
    () => [
      {
        title: '模型',
        dataIndex: 'model',
        width: 210,
        render: (v: string, row: Model) => (
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="zb-text-table-strong text-[var(--zb-text-1)]">{v}</span>
              {row.is_default ? <Tag color="green">默认</Tag> : null}
              {row.provider === 'stub' || /^stub/i.test(v) ? <Tag>测试桩</Tag> : null}
              {!row.enabled ? <Tag>已停用</Tag> : null}
            </div>
            <div className="zb-text-code text-[var(--zb-text-3)]">{row.provider}</div>
          </div>
        )
      },
      {
        title: '备选降级模型',
        dataIndex: 'fallback_model_id',
        width: 170,
        render: (fbId: number | null | undefined) => {
          const fb = fbId ? byId.get(fbId) : null;
          return fb ? (
            <Tooltip title={`主模型 429/5xx 超时重试 1 次仍失败时，自动切换至 ${fb.model}`}>
              <Tag color="blue" icon={<SwapOutlined />}>
                {fb.model}
              </Tag>
            </Tooltip>
          ) : (
            <span className="zb-text-caption text-[var(--zb-text-3)]">未配置</span>
          );
        }
      },
      {
        title: '成本（元/1K）',
        width: 190,
        render: (_: unknown, row: Model) => (
          <div className="zb-text-caption text-[var(--zb-text-3)]">
            <div className="whitespace-nowrap">
              入 {row.cost_in} · 缓 {row.cost_cache_in}
            </div>
            <div className="whitespace-nowrap">
              出 {row.cost_out}
              {row.peak_pricing ? (
                <Tag color="orange" style={{ marginLeft: 'var(--zb-sp-1)' }}>
                  峰谷
                </Tag>
              ) : null}
            </div>
          </div>
        )
      },
      {
        title: '近 30 天全渠道用量',
        width: 210,
        render: (_: unknown, row: Model) => {
          const st = statByModel.get(row.model);
          if (!st) return <span className="zb-text-caption text-[var(--zb-text-3)]">0 次调用</span>;
          return (
            <div className="zb-text-caption text-[var(--zb-text-2)]">
              <div className="whitespace-nowrap">
                <b>¥{st.cost.toFixed(4)}</b> · {(st.tokens / 1000).toFixed(1)}k tok
              </div>
              <div className="whitespace-nowrap text-[var(--zb-text-3)]">
                小马 {st.xiaoma_calls} 次 · RAG {st.rag_calls} 次
                {st.failover_hits > 0 ? ` · 承接降级 ${st.failover_hits} 次` : ''}
              </div>
            </div>
          );
        }
      },
      {
        title: '启用',
        dataIndex: 'enabled',
        width: 72,
        render: (v: boolean, row: Model) => (
          <Switch size="small" checked={v} onChange={checked => void toggle(row, checked)} />
        )
      },
      {
        title: '连接',
        width: 170,
        render: (_: unknown, row: Model) => {
          const r = testResult[row.id];
          if (!r) return <span className="zb-text-caption text-[var(--zb-text-3)]">未测试</span>;
          return r.ok ? (
            <span className="zb-text-caption text-[var(--zb-success)]">
              <CheckCircleOutlined /> {r.latency_ms}ms · {r.prompt_tokens}+{r.completion_tokens}
            </span>
          ) : (
            <Tooltip title={r.error}>
              <span className="zb-text-caption text-[var(--zb-danger)]">失败（悬停看原因）</span>
            </Tooltip>
          );
        }
      },
      {
        title: '操作',
        width: 248,
        fixed: 'right' as const,
        render: (_: unknown, row: Model) => (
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
    ],
    [testing, testResult, byId, statByModel]
  );

  const dailyPct = billing?.budget.daily_budget_yuan
    ? Math.min(100, Math.round((billing.today.cost_yuan / billing.budget.daily_budget_yuan) * 100))
    : 0;
  const monthPct = billing?.budget.monthly_budget_yuan
    ? Math.min(100, Math.round((billing.month.cost_yuan / billing.budget.monthly_budget_yuan) * 100))
    : 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeadExtra>
        <Space>
          <Button icon={<SettingOutlined />} onClick={openBudgetModal}>
            预算与熔断策略
          </Button>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>
            刷新
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openNew}>
            新增模型
          </Button>
        </Space>
      </PageHeadExtra>

      {billing?.budget.exceeded ? (
        <Alert
          type="error"
          showIcon
          message={`AI 费用预算已触及阈值：${billing.budget.reason}`}
          description={
            billing.budget.exceed_readonly
              ? '当前已触发预算熔断保护：已向告警中心推送 ModelBudgetExceeded 告警，小马自动切回只读模式并优先使用备选低成本模型。'
              : '已向告警中心推送 ModelBudgetExceeded 告警（未开启只读熔断）。'
          }
        />
      ) : null}

      {billing ? (
        <Row gutter={[12, 12]}>
          <Col xs={12} md={6}>
            <Card size="small">
              <div className="zb-text-caption text-[var(--zb-text-3)]">今日全渠道费用（含流式）</div>
              <div style={{ fontSize: 22, fontWeight: 700, margin: '4px 0', fontFamily: 'var(--zb-font-mono)' }}>
                ¥{billing.today.cost_yuan.toFixed(4)}
              </div>
              {billing.budget.daily_budget_yuan > 0 ? (
                <Progress
                  percent={dailyPct}
                  size="small"
                  status={dailyPct >= 100 ? 'exception' : 'active'}
                  format={() => `预算 ¥${billing.budget.daily_budget_yuan}`}
                />
              ) : (
                <div className="zb-text-micro text-[var(--zb-text-3)]">未设每日上限</div>
              )}
            </Card>
          </Col>
          <Col xs={12} md={6}>
            <Card size="small">
              <div className="zb-text-caption text-[var(--zb-text-3)]">本月全渠道费用（含流式）</div>
              <div style={{ fontSize: 22, fontWeight: 700, margin: '4px 0', fontFamily: 'var(--zb-font-mono)' }}>
                ¥{billing.month.cost_yuan.toFixed(4)}
              </div>
              {billing.budget.monthly_budget_yuan > 0 ? (
                <Progress
                  percent={monthPct}
                  size="small"
                  status={monthPct >= 100 ? 'exception' : 'active'}
                  format={() => `预算 ¥${billing.budget.monthly_budget_yuan}`}
                />
              ) : (
                <div className="zb-text-micro text-[var(--zb-text-3)]">未设每月上限</div>
              )}
            </Card>
          </Col>
          <Col xs={12} md={6}>
            <StatTile
              label="本月 Token 合流（小马 + RAG）"
              value={`${(billing.month.tokens / 1000).toFixed(1)}k`}
              icon={<DollarOutlined />}
              hint={`小马 ${billing.month.xiaoma_calls} 次 · 知识库问答 ${billing.month.rag_calls} 次`}
            />
          </Col>
          <Col xs={12} md={6}>
            <StatTile
              label="近 7 天主备自动降级"
              value={billing.failovers_7d}
              icon={<SwapOutlined />}
              tone={billing.failovers_7d > 0 ? 'warn' : 'ok'}
              hint={billing.budget.exceed_readonly ? '超预算只读熔断：已开启' : '超预算只读熔断：未开启'}
            />
          </Col>
        </Row>
      ) : null}

      <Card size="small" title="已接入模型与主备降级链路">
        <Table
          size="small"
          rowKey="id"
          loading={loading}
          dataSource={rows}
          columns={columns as any}
          pagination={false}
          scroll={{ x: 1120 }}
        />
      </Card>

      {editing !== null && (
        <Modal
          title={editing === 'new' ? '新增模型' : '编辑模型'}
          open
          onCancel={() => setEditing(null)}
          onOk={() => void submit()}
          okText="保存"
          width={580}
          destroyOnHidden
        >
          <Form form={form} layout="vertical">
            <Form.Item name="provider" label="服务商" rules={[{ required: true }]}>
              <Select
                options={Object.keys(PRESETS).map(k => ({ value: k, label: k }))}
                onChange={v => form.setFieldsValue({ base_url: PRESETS[v]?.base_url || '' })}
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
                  validator: (_, v: string) => {
                    if (!v) return Promise.resolve();
                    if (!/^https?:\/\//.test(v)) return Promise.reject(new Error('要以 http:// 或 https:// 开头'));
                    if (!/\/(v\d+|compatible-mode|api|openai)/.test(v)) {
                      return Promise.reject(
                        new Error('API 端点一般带版本路径（如 /v1、/v4、/compatible-mode/v1），你填的像是网页地址')
                      );
                    }
                    return Promise.resolve();
                  }
                }
              ]}
            >
              <Input placeholder="https://api.deepseek.com/v1" />
            </Form.Item>
            <Form.Item name="api_key" label={editing === 'new' ? 'API Key' : 'API Key（留空表示不修改）'}>
              <Input.Password placeholder="sk-..." autoComplete="new-password" />
            </Form.Item>
            <Form.Item
              name="fallback_model_id"
              label="备选降级模型（主模型 429/5xx 超时 1 次重试后自动切换）"
            >
              <Select
                options={[
                  { value: 0, label: '不配置备选降级模型' },
                  ...rows
                    .filter(r => editing === 'new' || r.id !== editing.id)
                    .map(r => ({ value: r.id, label: `${r.model} (${r.provider})` }))
                ]}
              />
            </Form.Item>
            <div className="grid grid-cols-2 gap-3">
              <Form.Item name="cost_in" label="输入 · 缓存未命中（元/1K）">
                <InputNumber min={0} step={0.0001} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item name="cost_cache_in" label="输入 · 缓存命中（元/1K）">
                <InputNumber min={0} step={0.00001} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item name="cost_out" label="输出（元/1K）">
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
            >
              <Switch />
            </Form.Item>
          </Form>
        </Modal>
      )}

      <Modal
        title="AI 费用预算配额与超额熔断策略"
        open={budgetModal}
        onCancel={() => setBudgetModal(false)}
        onOk={() => void saveBudget()}
        confirmLoading={budgetSaving}
        okText="保存策略"
        destroyOnHidden
      >
        <Form form={budgetForm} layout="vertical">
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            message="账单覆盖小马 SSE 流式对话与知识库 RAG 同步/流式问答（自动剔除 X-Zebra-Test 联调流量），保存后 30 秒内全栈热生效。"
          />
          <Form.Item name="daily_budget_yuan" label="每日费用预算上限（元，0 表示不限）" rules={[{ required: true }]}>
            <InputNumber min={0} step={5} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="monthly_budget_yuan" label="每月费用预算上限（元，0 表示不限）" rules={[{ required: true }]}>
            <InputNumber min={0} step={50} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="exceed_readonly"
            label="超预算自动熔断为只读保护并优先切备选低成本模型"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
