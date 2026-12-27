import StatTile from '@/components/dashboard/StatTile';
import ApprovalRules from './ApprovalRules';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Segmented,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  message
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BellOutlined,
  ClockCircleOutlined,
  EditOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import * as api from '@/service/api/job';
import type { ApprovalRow, JobRow, JobRun, JobRunStep, SchedulerStatus } from '@/service/api/job';
import { isHandledError } from '@/service/request';
import { useXiaomaStore } from '@/store/xiaoma';

/**
 * 任务调度（ZebraJob）。
 *
 * 三个取舍：
 * 1. **下次执行时间放在第一屏**。运维看调度页面，最常问的是「这个任务还活着吗、下次什么时候跑」，
 *    而不是「它的 cron 表达式是什么」。
 * 2. **last_status 用颜色区分 skipped 与 failed**。skipped 往往是并发策略生效（正常），
 *    和 failed 混在一起会让人误判任务坏了。
 * 3. **执行记录里带 instance_id**。多副本环境下「到底是哪台机器跑的」必须一眼可见，
 *    否则排障第一步就卡住。
 */

const STATUS_COLOR: Record<string, string> = {
  success: 'green',
  failed: 'red',
  timeout: 'volcano',
  skipped: 'default',
  running: 'processing',
  blocked: 'orange',
  unknown: 'default'
};

function freqText(job: JobRow) {
  if (job.kind === 'cron') return `cron ${job.cron}`;
  if (job.kind === 'interval') return `每 ${job.interval_s}s`;
  return '一次性';
}

interface StepFormValues {
  type?: 'http' | 'approval';
  name?: string;
  target?: string;
  method?: string;
  expect_status?: number;
  verify_url?: string;
  verify_status?: number;
  on_failure?: 'stop' | 'continue';
  retries?: number;
  retry_backoff_s?: number;
  /** 并发组：连续同名 = 同时执行 */
  group?: string;
  // 审批
  prompt?: string;
  timeout_minutes?: number;
  min_approvals?: number;
  grace_minutes?: number;
  on_timeout?: 'escalate' | 'expire';
  // 前置条件
  has_when?: boolean;
  when_url?: string;
  when_status?: number;
  when_contains?: string;
  on_skip?: 'continue' | 'stop';
}

interface JobFormValues {
  mode: 'single' | 'steps';
  steps?: StepFormValues[];
  name: string;
  kind: 'cron' | 'interval' | 'once';
  cron?: string;
  interval_s?: number;
  target_type: 'http' | 'internal';
  target: string;
  method?: string;
  headersText?: string;
  bodyText?: string;
  timeout_s: number;
  max_retries: number;
  retry_backoff_s: number;
  concurrency: 'allow' | 'forbid' | 'replace';
  misfire_policy: 'skip' | 'run_once' | 'catch_up';
  severity: 'P0' | 'P1' | 'P2';
  notify_alert: boolean;
  enabled: boolean;
}

const DEFAULTS: Partial<JobFormValues> = {
  mode: 'single',
  steps: [],
  kind: 'interval',
  interval_s: 60,
  target_type: 'http',
  method: 'POST',
  timeout_s: 60,
  max_retries: 0,
  retry_backoff_s: 30,
  concurrency: 'forbid',
  misfire_policy: 'skip',
  severity: 'P1',
  notify_alert: true,
  enabled: true,
  headersText: '{}',
  bodyText: '{}'
};

function jsonOrEmpty(text?: string, field = 'JSON') {
  if (!text || !text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${field} 不是合法 JSON`);
  }
}

function StepItem({
  field,
  idx,
  remove,
  canRemove
}: {
  field: { key: number; name: number };
  idx: number;
  remove: (index: number) => void;
  canRemove: boolean;
}) {
  const form = Form.useFormInstance();
  const base = ['steps', field.name];
  const type = (Form.useWatch([...base, 'type'], form) as string) || 'http';
  const hasWhen = Form.useWatch([...base, 'has_when'], form) as boolean | undefined;

  return (
    <Card
      size="small"
      title={`步骤 ${idx + 1}`}
      extra={
        <Button size="small" type="link" danger disabled={!canRemove} onClick={() => remove(field.name)}>
          删除
        </Button>
      }
    >
      <Row gutter={8}>
        <Col span={6}>
          <Form.Item name={[field.name, 'type']} label="步骤类型" initialValue="http">
            <Select
              options={[
                { label: 'HTTP 请求', value: 'http' },
                { label: '人工审批', value: 'approval' }
              ]}
            />
          </Form.Item>
        </Col>
        <Col span={10}>
          <Form.Item name={[field.name, 'name']} label="步骤名">
            <Input placeholder={type === 'approval' ? '2-人工确认' : '1-健康检查'} />
          </Form.Item>
        </Col>
        {type === 'http' ? (
          <Col span={8}>
            <Form.Item
              name={[field.name, 'has_when']}
              label="前置条件"
              valuePropName="checked"
              tooltip="满足才执行；不满足默认跳过本步（不算失败）"
            >
              <Switch size="small" />
            </Form.Item>
          </Col>
        ) : null}
      </Row>

      {type === 'approval' ? (
        <>
          <Row gutter={8}>
            <Col span={24}>
              <Form.Item name={[field.name, 'prompt']} label="需要确认的事">
                <Input placeholder="即将清理 30 天前的告警数据，确认继续？" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={8}>
            <Col span={6}>
              <Form.Item name={[field.name, 'timeout_minutes']} label="超时（分钟）" tooltip="到期进入下一步动作">
                <InputNumber min={1} max={10080} style={{ width: '100%' }} placeholder="60" />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item
                name={[field.name, 'on_timeout']}
                label="超时后"
                tooltip="升级：先提醒并给宽限，期间仍可批准；中止：到点直接判失败"
              >
                <Select
                  options={[
                    { label: '升级提醒', value: 'escalate' },
                    { label: '直接中止', value: 'abort' }
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item
                name={[field.name, 'grace_minutes']}
                label="宽限（分钟）"
                tooltip="仅「升级提醒」生效：这段时间内仍可批准，超时才中止"
              >
                <InputNumber min={0} max={1440} style={{ width: '100%' }} placeholder="15" />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item
                name={[field.name, 'min_approvals']}
                label="需几人批准"
                tooltip="同一人不能重复计票，任一否决即中止；高危操作按风险自动提高"
              >
                <Select
                  options={[
                    { label: '1 人（普通）', value: 1 },
                    { label: '2 人（高危）', value: 2 },
                    { label: '3 人（极高危）', value: 3 }
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>
        </>
      ) : (
        <>
          <Row gutter={8}>
            <Col span={16}>
              <Form.Item name={[field.name, 'target']} label="目标 URL" rules={[{ required: true, message: '必填' }]}>
                <Input placeholder="http://127.0.0.1:4127/health" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name={[field.name, 'method']} label="方法">
                <Select options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(m => ({ label: m, value: m }))} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={8}>
            <Col span={5}>
              <Form.Item name={[field.name, 'expect_status']} label="期望状态码" tooltip="留空 = 2xx 都算成功">
                <InputNumber min={100} max={599} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={9}>
              <Form.Item name={[field.name, 'on_failure']} label="失败后">
                <Select
                  options={[
                    { label: 'stop · 中止后续（推荐）', value: 'stop' },
                    { label: 'continue · 继续执行', value: 'continue' }
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={4}>
              <Form.Item
                name={[field.name, 'retries']}
                label="重试"
                tooltip="只对瞬时故障（连不上 / 5xx / 429）重试；4xx 和「验证不通过」不重试——重放动作可能重复创建"
              >
                <InputNumber min={0} max={5} style={{ width: '100%' }} placeholder="0" />
              </Form.Item>
            </Col>
            <Col span={4}>
              <Form.Item
                name={[field.name, 'group']}
                label="并发组"
                tooltip="连续几步填同一个组名 = 同时打出去，组与组之间仍然串行。留空 = 单独执行"
              >
                <Input placeholder="可选" allowClear />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name={[field.name, 'retry_backoff_s']} label="间隔(s)" tooltip="指数退避：首次等待这么久，之后每次翻倍">
                <InputNumber min={0} max={300} style={{ width: '100%' }} placeholder="5" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={8}>
            <Col span={16}>
              <Form.Item
                name={[field.name, 'verify_url']}
                label="验证 URL（可选）"
                tooltip="动作执行后再查一次，确认效果真的达成了"
              >
                <Input placeholder="http://127.0.0.1:4127/health" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name={[field.name, 'verify_status']} label="验证期望状态码">
                <InputNumber min={100} max={599} style={{ width: '100%' }} placeholder="200" />
              </Form.Item>
            </Col>
          </Row>
          {hasWhen ? (
            <Row gutter={8}>
              <Col span={12}>
                <Form.Item name={[field.name, 'when_url']} label="条件检查 URL" tooltip="GET 这个地址，结果满足才执行本步">
                  <Input placeholder="http://127.0.0.1:4127/health" />
                </Form.Item>
              </Col>
              <Col span={4}>
                <Form.Item name={[field.name, 'when_status']} label="条件状态码">
                  <InputNumber min={100} max={599} style={{ width: '100%' }} placeholder="200" />
                </Form.Item>
              </Col>
              <Col span={4}>
                <Form.Item name={[field.name, 'when_contains']} label="包含文本">
                  <Input placeholder="可选" />
                </Form.Item>
              </Col>
              <Col span={4}>
                <Form.Item name={[field.name, 'on_skip']} label="不满足时">
                  <Select
                    options={[
                      { label: '跳过继续', value: 'continue' },
                      { label: '中止编排', value: 'stop' }
                    ]}
                  />
                </Form.Item>
              </Col>
            </Row>
          ) : null}
        </>
      )}
    </Card>
  );
}

function JobFormModal({
  open,
  initial,
  onClose,
  onSaved
}: {
  open: boolean;
  initial: JobRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<JobFormValues>();
  const kind = Form.useWatch('kind', form);
  const targetType = Form.useWatch('target_type', form);
  const mode = Form.useWatch('mode', form);
  const stepsWatch = Form.useWatch('steps', form);
  const [saving, setSaving] = useState(false);
  const [riskInfo, setRiskInfo] = useState<{ score: number; level: string; required: number; steps: { reasons: string[] }[] } | null>(null);

  // 风险自检：边填边算，让人当场看到「这个 DELETE 会要求 3 个人批」。
  // 不做这层提示，配置人只会按习惯填「1 人」，等出事才发现护栏没生效。
  useEffect(() => {
    if (!open) return;
    const list = Array.isArray(stepsWatch) ? stepsWatch.filter(Boolean) : [];
    if (!list.length) {
      setRiskInfo(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const r = await api.previewRisk({ steps: list });
        setRiskInfo(r);
      } catch {
        setRiskInfo(null);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [open, stepsWatch]);

  useEffect(() => {
    if (!open) return;
    if (initial) {
      form.setFieldsValue({
        ...DEFAULTS,
        ...initial,
        mode: (initial.steps?.length ?? 0) > 0 ? 'steps' : 'single',
        steps: (initial.steps ?? []).map(st => ({
          type: (st.type as 'http' | 'approval') || 'http',
          name: st.name,
          target: st.target,
          method: st.method || 'GET',
          expect_status: st.expect_status,
          verify_url: st.verify?.url,
          verify_status: st.verify?.expect_status,
          on_failure: st.on_failure || 'stop',
          retries: st.retries ?? 0,
          group: st.group ?? '',
          retry_backoff_s: st.retry_backoff_s ?? 5,
          prompt: (st as unknown as { prompt?: string }).prompt,
          timeout_minutes: (st as unknown as { timeout_minutes?: number }).timeout_minutes ?? 60,
          has_when: !!st.when,
          when_url: st.when?.url,
          when_status: st.when?.expect_status,
          when_contains: st.when?.contains,
          on_skip: (st as unknown as { on_skip?: 'continue' | 'stop' }).on_skip || 'continue'
        })),
        cron: initial.cron || '',
        headersText: JSON.stringify(initial.headers ?? {}, null, 0),
        bodyText: JSON.stringify(initial.body ?? {}, null, 0)
      } as JobFormValues);
    } else {
      form.resetFields();
      form.setFieldsValue(DEFAULTS as JobFormValues);
    }
  }, [open, initial, form]);

  const submit = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      if (v.mode === 'steps' && !(v.steps ?? []).length) {
        message.error('多步骤模式至少要有一个步骤');
        setSaving(false);
        return;
      }
      const stepPayload = (v.mode === 'steps' ? v.steps ?? [] : []).map(st => {
        if (st.type === 'approval') {
          return {
            name: st.name,
            type: 'approval',
            min_approvals: Number(st.min_approvals ?? 1),
            on_timeout: st.on_timeout || 'escalate',
            grace_minutes: Number(st.grace_minutes ?? 15),
            prompt: st.prompt || '请确认是否继续执行后续步骤',
            timeout_minutes: st.timeout_minutes || 60
          };
        }
        return {
          name: st.name,
          target: st.target,
          method: st.method || 'GET',
          ...(st.expect_status ? { expect_status: st.expect_status } : {}),
          ...(st.verify_url
            ? { verify: { url: st.verify_url, ...(st.verify_status ? { expect_status: st.verify_status } : {}) } }
            : {}),
          on_failure: st.on_failure || 'stop',
          // 并发组只在填了名字时下发：空串会被后端当成「无组」，但没必要污染步骤定义
          ...(String(st.group || '').trim() ? { group: String(st.group).trim() } : {}),
          ...(st.retries ? { retries: Number(st.retries) } : {}),
          ...(st.retry_backoff_s ? { retry_backoff_s: Number(st.retry_backoff_s) } : {}),
          ...(st.has_when && st.when_url
            ? {
                when: {
                  url: st.when_url,
                  ...(st.when_status ? { expect_status: st.when_status } : {}),
                  ...(st.when_contains ? { contains: st.when_contains } : {})
                },
                on_skip: st.on_skip || 'continue'
              }
            : {})
        };
      });
      const payload: Record<string, unknown> = {
        steps: stepPayload,
        name: v.name,
        kind: v.kind,
        cron: v.kind === 'cron' ? v.cron : '',
        interval_s: v.interval_s ?? 60,
        target_type: v.target_type,
        target: v.target,
        method: v.method || 'POST',
        headers: jsonOrEmpty(v.headersText, 'headers'),
        body: jsonOrEmpty(v.bodyText, 'body'),
        timeout_s: v.timeout_s,
        max_retries: v.max_retries,
        retry_backoff_s: v.retry_backoff_s,
        concurrency: v.concurrency,
        misfire_policy: v.misfire_policy,
        severity: v.severity,
        notify_alert: v.notify_alert,
        enabled: v.enabled
      };
      if (initial) await api.updateJob(initial.id, payload);
      else await api.createJob(payload);
      message.success(initial ? '已保存' : '任务已创建');
      onSaved();
      onClose();
    } catch (err) {
      if (!isHandledError(err)) {
        const msg = (err as { message?: string })?.message || '保存失败';
        message.error(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={initial ? `编辑任务 · ${initial.name}` : '新建任务'}
      onCancel={onClose}
      onOk={submit}
      okText="保存"
      confirmLoading={saving}
      width={760}
      destroyOnClose
      styles={{ body: { maxHeight: '64vh', overflowY: 'auto', paddingRight: 8 } }}
    >
      <Form form={form} layout="vertical" size="small" style={{ marginTop: 12 }}>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="name" label="任务名" rules={[{ required: true, message: '必填' }]}>
              <Input placeholder="例：alert.probe.tick" disabled={!!initial} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="kind" label="类型" rules={[{ required: true }]}>
              <Select
                options={[
                  { label: '间隔（interval）', value: 'interval' },
                  { label: 'Cron 表达式', value: 'cron' },
                  { label: '一次性（once）', value: 'once' }
                ]}
              />
            </Form.Item>
          </Col>
        </Row>
        {kind === 'cron' ? (
          <Form.Item
            name="cron"
            label="Cron（5 段：分 时 日 月 周，按 Asia/Shanghai 解释）"
            rules={[{ required: true, message: '必填' }]}
            extra="例：0 3 * * *（每天 3 点）、*/15 9-18 * * 1-5（工作日 9-18 点每 15 分钟）"
          >
            <Input placeholder="0 3 * * *" />
          </Form.Item>
        ) : (
          <Form.Item name="interval_s" label="间隔（秒）" rules={[{ required: true }]}>
            <InputNumber min={1} max={2592000} style={{ width: 200 }} />
          </Form.Item>
        )}
        <Form.Item name="mode" label="执行方式" tooltip="多步骤编排会按顺序执行，失败默认中止">
          <Segmented
            options={[
              { label: '单目标', value: 'single' },
              { label: '多步骤编排', value: 'steps' }
            ]}
          />
        </Form.Item>

        {mode === 'single' ? (
          <>
  
          <Row gutter={12}>
            <Col span={6}>
              <Form.Item name="target_type" label="目标类型" rules={[{ required: true }]}>
                <Select
                  options={[
                    { label: 'HTTP', value: 'http' },
                    { label: '内建任务', value: 'internal' }
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="target"
                label={targetType === 'internal' ? '内建任务名（alert.prune / noop）' : '目标 URL'}
                rules={[{ required: true, message: '必填' }]}
              >
                <Input placeholder={targetType === 'internal' ? 'alert.prune' : 'http://127.0.0.1:4127/health'} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="method" label="方法">
                <Select
                  options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(m => ({ label: m, value: m }))}
                />
              </Form.Item>
            </Col>
          </Row>
  
          {targetType === 'http' ? (
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item
                  name="headersText"
                  label="请求头（JSON）"
                  rules={[
                    {
                      validator: (_, v) => {
                        try {
                          jsonOrEmpty(v, 'headers');
                          return Promise.resolve();
                        } catch (e) {
                          return Promise.reject(new Error((e as Error).message));
                        }
                      }
                    }
                  ]}
                >
                  <Input.TextArea rows={2} placeholder='{"Authorization":"Bearer ..."}' />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  name="bodyText"
                  label="请求体（JSON）"
                  rules={[
                    {
                      validator: (_, v) => {
                        try {
                          jsonOrEmpty(v, 'body');
                          return Promise.resolve();
                        } catch (e) {
                          return Promise.reject(new Error((e as Error).message));
                        }
                      }
                    }
                  ]}
                >
                  <Input.TextArea rows={2} placeholder='{"days":30}' />
                </Form.Item>
              </Col>
            </Row>
          ) : null}
          </>
        ) : (
          <Form.List name="steps">
            {(fields, { add, remove }) => (
              <Space direction="vertical" size={8} style={{ width: '100%' }}>
                {fields.map((field, idx) => (
                  <StepItem
                    key={field.key}
                    field={{ key: field.key, name: field.name }}
                    idx={idx}
                    remove={remove}
                    canRemove={fields.length > 1}
                  />
                ))}
                <Button type="dashed" block icon={<PlusOutlined />} onClick={() => add({ method: 'GET', on_failure: 'stop' })}>
                  添加步骤
                </Button>
              </Space>
            )}
          </Form.List>
        )}

        <Row gutter={12}>
          <Col span={6}>
            <Form.Item name="timeout_s" label="超时（秒）" rules={[{ required: true }]}>
              <InputNumber min={1} max={3600} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="max_retries" label="重试次数"
              tooltip="任务级：失败后整单重跑。多步骤任务慎用——前面已生效的步骤会被再做一遍；多步骤请用步骤里的「重试」">
              <InputNumber min={0} max={10} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="retry_backoff_s" label="重试间隔（秒）">
              <InputNumber min={0} max={3600} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="severity" label="失败告警级别">
              <Select
                options={[
                  { label: 'P0', value: 'P0' },
                  { label: 'P1', value: 'P1' },
                  { label: 'P2', value: 'P2' }
                ]}
              />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={12}>
          <Col span={8}>
            <Form.Item name="concurrency" label="并发策略" tooltip="上一轮没跑完时这一轮怎么办">
              <Select
                options={[
                  { label: 'forbid · 跳过（推荐）', value: 'forbid' },
                  { label: 'allow · 允许并行', value: 'allow' },
                  { label: 'replace · 替换旧的', value: 'replace' }
                ]}
              />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="misfire_policy" label="错过执行" tooltip="重启/选主切换期间漏掉的执行怎么处理">
              <Select
                options={[
                  { label: 'skip · 跳过并记录（推荐）', value: 'skip' },
                  { label: 'run_once · 补一次', value: 'run_once' },
                  { label: 'catch_up · 按计划补', value: 'catch_up' }
                ]}
              />
            </Form.Item>
          </Col>
          <Col span={4}>
            <Form.Item name="notify_alert" label="失败告警" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col span={4}>
            <Form.Item name="enabled" label="启用" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>
        {riskInfo ? (
          <Alert
            type={riskInfo.required >= 3 ? 'error' : riskInfo.required === 2 ? 'warning' : 'info'}
            showIcon
            style={{ marginTop: 8 }}
            message={
              riskInfo.required >= 3
                ? `风险高：审批步骤至少需要 3 人批准（声明值只能加严，不能放宽）`
                : riskInfo.required === 2
                  ? `风险中：审批步骤至少需要 2 人批准`
                  : `风险低：1 人审批即可`
            }
            description={
              <span style={{ fontSize: 12 }}>
                评分 {riskInfo.score} ·{' '}
                {riskInfo.steps
                  .filter(st => st.reasons?.length)
                  .map(st => st.reasons.join('、'))
                  .filter((v, i, a) => a.indexOf(v) === i)
                  .join('；')}
              </span>
            }
          />
        ) : null}
      </Form>
    </Modal>
  );
}

export default function JobCenter() {
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [status, setStatus] = useState<SchedulerStatus | null>(null);
  const [recent, setRecent] = useState<JobRun[]>([]);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<{ job: JobRow; runs: JobRun[] } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<JobRow | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [rejecting, setRejecting] = useState<ApprovalRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [deciding, setDeciding] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, st, runs, aps] = await Promise.all([
        api.listJobs(),
        api.getStatus(),
        api.listRuns(20),
        api.listApprovals('pending')
      ]);
      setJobs(list.items ?? []);
      setStatus(st);
      setRecent(runs.items ?? []);
      setApprovals(aps.items ?? []);
    } catch (err) {
      if (!isHandledError(err)) message.error('加载任务失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 20_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const openDetail = async (job: JobRow) => {
    try {
      const runs = await api.getJobRuns(job.id, 30);
      setDetail({ job, runs: runs.items ?? [] });
    } catch (err) {
      if (!isHandledError(err)) message.error('加载执行记录失败');
    }
  };

  const doRun = async (job: JobRow) => {
    setBusy(job.id);
    try {
      const r = await api.runNow(job.id);
      const st = String((r as Record<string, unknown>).status ?? '');
      if (st === 'success') message.success(`执行成功：${job.name}`);
      else if (st === 'skipped') message.warning(`已跳过：${job.name}（上一轮未结束）`);
      else message.error(`执行失败：${job.name} — ${String((r as Record<string, unknown>).error ?? '')}`);
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('执行失败');
    } finally {
      setBusy(null);
    }
  };

  const decide = async (ap: ApprovalRow, approve: boolean, reason = '') => {
    setDeciding(ap.id);
    try {
      const r = await api.decideApproval(ap.id, approve, 'admin', reason);
      const resumed = String((r.resume?.status as string) ?? '');
      if (!approve) message.warning(`已拒绝：${ap.job_name}`);
      else if (resumed === 'success') message.success(`已批准并执行完成：${ap.job_name}`);
      else if (resumed === 'blocked') message.info(`已批准，又在下一步再次挂起：${ap.job_name}`);
      else message.warning(`已批准，后续执行失败：${ap.job_name}`);
      setRejecting(null);
      setRejectReason('');
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('审批失败');
    } finally {
      setDeciding(null);
    }
  };

  const toggle = async (job: JobRow, enabled: boolean) => {
    try {
      await api.updateJob(job.id, { enabled });
      message.success(enabled ? '已启用' : '已停用');
      load();
    } catch (err) {
      if (!isHandledError(err)) message.error('更新失败');
    }
  };

  const columns: ColumnsType<JobRow> = [
    {
      title: '任务',
      dataIndex: 'name',
      width: 280,
      render: (_, r) => (
        <div style={{ minWidth: 0, maxWidth: 256, overflow: 'hidden' }}>
          <Typography.Text strong style={{ display: 'block' }} ellipsis={{ tooltip: r.name }}>
            {r.name}
          </Typography.Text>
          <Typography.Text
            type="secondary"
            style={{ fontSize: 12, display: 'block' }}
            ellipsis={{ tooltip: r.target_type === 'internal' ? `内建：${r.target}` : `${r.method} ${r.target}` }}
          >
            {r.target_type === 'internal' ? `内建：${r.target}` : `${r.method} ${r.target}`}
          </Typography.Text>
        </div>
      )
    },
    { title: '频率', width: 150, render: (_, r) => <span style={{ fontVariantNumeric: 'tabular-nums' }}>{freqText(r)}</span> },
    {
      title: '下次执行',
      dataIndex: 'next_run_at',
      width: 170,
      render: v =>
        v ? (
          <Tooltip title={dayjs(v).format('YYYY-MM-DD HH:mm:ss')}>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{dayjs(v).format('MM-DD HH:mm:ss')}</span>
          </Tooltip>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        )
    },
    {
      title: '最近结果',
      width: 110,
      render: (_, r) => <Tag color={STATUS_COLOR[r.last_status] ?? 'default'}>{r.last_status}</Tag>
    },
    {
      title: '并发 / 错过',
      width: 150,
      render: (_, r) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {r.concurrency} / {r.misfire_policy}
        </Typography.Text>
      )
    },
    {
      title: '启用',
      width: 80,
      render: (_, r) => <Switch size="small" checked={r.enabled} onChange={v => toggle(r, v)} />
    },
    {
      title: '操作',
      width: 160,
      fixed: 'right',
      render: (_, r) => (
        <Space size={4}>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => {
              setEditing(r);
              setFormOpen(true);
            }}
          >
            编辑
          </Button>
          <Button type="link" size="small" onClick={() => openDetail(r)}>
            记录
          </Button>
          <Button
            type="link"
            size="small"
            icon={<PlayCircleOutlined />}
            loading={busy === r.id}
            onClick={() => doRun(r)}
          >
            立即执行
          </Button>
        </Space>
      )
    }
  ];

  const runSteps = (r: JobRun) => {
    const steps = r.detail?.steps ?? [];
    if (!steps.length) return null;
    return (
      <Table<JobRunStep>
        className="zo-table"
        size="small"
        rowKey="index"
        scroll={{ x: 'max-content' }}
        pagination={false}
        dataSource={steps}
        columns={[
          { title: '#', dataIndex: 'index', width: 44 },
          { title: '步骤', dataIndex: 'step', ellipsis: true },
          {
            title: '并发组',
            dataIndex: 'group',
            width: 90,
            render: (v?: string) => (v ? <Tag color="blue">{v}</Tag> : <span style={{ color: 'var(--zb-text-3)' }}>—</span>)
          },
          {
            title: '状态',
            dataIndex: 'status',
            width: 80,
            render: (v: string) => <Tag color={v === 'success' ? 'green' : v === 'skipped' ? 'default' : 'red'}>{v}</Tag>
          },
          {
            title: '尝试',
            dataIndex: 'attempts',
            width: 70,
            align: 'right',
            // 重试过的步骤必须一眼看出来：1 次和 3 次代表两种完全不同的故障性质
            render: (v?: number) => (v && v > 1 ? <Tag color="orange">{v} 次</Tag> : (v ?? '—'))
          },
          {
            title: '耗时',
            dataIndex: 'duration_ms',
            width: 90,
            align: 'right',
            render: (v?: number) => (v == null ? '—' : `${v}ms`)
          },
          {
            title: '错误',
            dataIndex: 'error',
            ellipsis: true,
            render: (v?: string) => (v ? <Typography.Text type="danger" style={{ fontSize: 12 }}>{v}</Typography.Text> : '—')
          }
        ]}
      />
    );
  };

  const diagnoseRun = (r: JobRun, fallbackJobName?: string) => {
    const jobName = r.job_name || fallbackJobName || `job#${r.job_id}`;
    const failedSteps = (r.detail?.steps ?? [])
      .filter(s => s.status === 'failed')
      .map(s => `步骤#${s.index} ${s.step}: code=${s.status_code ?? '-'} err=${s.error || '-'}`)
      .join('；');
    const evidence = [
      `- 任务名称：${jobName}（job_id=${r.job_id}，run_id=#${r.id}）`,
      `- 执行状态：${r.status}（尝试 ${r.attempt} 次，耗时 ${r.duration_ms ?? '-'}ms，实例 ${r.instance_id}）`,
      failedSteps ? `- 失败步骤明细：${failedSteps}` : '',
      r.error ? `- 错误输出：${r.error.slice(0, 400)}` : '',
      r.output ? `- 标准输出摘要：${r.output.slice(0, 300)}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    useXiaomaStore.getState().setPendingDiagnosis({
      source: 'job_run',
      job_id: r.job_id,
      run_id: r.id,
      question: `定时/编排任务「${jobName}」（执行记录 #${r.id}）状态异常（${r.status}），请结合 SOP 与调度/服务状态排查失败原因并给出修复建议。`,
      evidence
    });
  };

  const runColumns: ColumnsType<JobRun> = [
    { title: '时间', dataIndex: 'started_at', width: 150, render: v => dayjs(v).format('MM-DD HH:mm:ss') },
    { title: '结果', dataIndex: 'status', width: 90, render: v => <Tag color={STATUS_COLOR[v] ?? 'default'}>{v}</Tag> },
    { title: '尝试', dataIndex: 'attempt', width: 72, align: 'right' },
    { title: '耗时', dataIndex: 'duration_ms', width: 80, align: 'right', render: v => (v == null ? '—' : `${v}ms`) },
    { title: '实例', dataIndex: 'instance_id', width: 130 },
    {
      title: '输出 / 错误',
      width: 300,
      render: (_, r) => (
        <Typography.Text
          type={r.error ? 'danger' : 'secondary'}
          style={{ fontSize: 12, display: 'block', maxWidth: 276 }}
          ellipsis={{ tooltip: r.error || r.output || undefined }}
        >
          {r.error || r.output || '—'}
        </Typography.Text>
      )
    },
    {
      title: '排障',
      width: 76,
      render: (_, r) =>
        r.status === 'failed' || r.status === 'timeout' || r.error ? (
          <Button
            type="link"
            size="small"
            style={{ paddingInline: 4, color: 'var(--zb-xiaoma)' }}
            onClick={() => diagnoseRun(r, detail?.job.name)}
          >
            排障
          </Button>
        ) : (
          <span style={{ color: 'var(--zo-text-3)' }}>—</span>
        )
    }
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Row gutter={12}>
        <Col xs={12} md={6}>
          <StatTile label="Leader" value={status?.leader?.holder ?? '—'} hint={status?.leader ? `租约至 ${dayjs(status.leader.expires_at).format('HH:mm:ss')}` : '未选出'} />
        </Col>
        <Col xs={12} md={6}>
          <StatTile label="任务数" value={jobs.length} hint={`启用 ${jobs.filter(j => j.enabled).length}`} />
        </Col>
        <Col xs={12} md={6}>
          <StatTile label="调度间隔" value={`${status?.tick_seconds ?? '—'}s`} hint={`线程池 ${status?.workers ?? '—'}`} />
        </Col>
        <Col xs={12} md={6}>
          <StatTile
            label="近 20 次执行"
            value={`${recent.filter(r => r.status === 'success').length}/${recent.length}`}
            hint="成功 / 总数"
          />
        </Col>
      </Row>

      {approvals.length ? (
        <Card
          size="small"
          title={
            <Space>
              <BellOutlined />
              待审批
              <Badge count={approvals.length} />
            </Space>
          }
          extra={<Typography.Text type="secondary">执行已挂起，等待有人做决定</Typography.Text>}
        >
          <Table<ApprovalRow>
            className="zo-table"
            size="small"
            rowKey="id"
            pagination={false}
            // 这张表列多（8 列），没有滚动容器时会把整页撑宽 136px ——
            // 同页另外两张表都有 scroll，只有这张漏了（审计 P0）
            scroll={{ x: 'max-content' }}
            dataSource={approvals}
            columns={[
              { title: '任务', dataIndex: 'job_name', width: 180, ellipsis: true },
              { title: '步骤', dataIndex: 'step_name', width: 140 },
              {
                title: '该谁批',
                width: 150,
                render: (_, r: ApprovalRow) =>
                  r.approver_group?.length && !r.approver_group.includes('*')
                    ? r.approver_group.map(x => <Tag key={x} style={{ marginInlineEnd: 4 }}>{x}</Tag>)
                    : <Tag>不限</Tag>
              },
              { title: '需要确认的事', dataIndex: 'prompt', width: 260, ellipsis: true },
              {
                title: '等待时长',
                dataIndex: 'requested_at',
                width: 150,
                render: v => (
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {dayjs().diff(dayjs(v), 'minute')} 分钟
                  </span>
                )
              },
              {
                title: '超时',
                width: 132,
                render: (_, r: any) => {
                  if (r.is_escalated) {
                    return (
                      <Tooltip title={`已超时升级；宽限至 ${dayjs(r.grace_until).format('MM-DD HH:mm')}，此前仍可批准`}>
                        <Tag color="orange">已升级</Tag>
                      </Tooltip>
                    );
                  }
                  const mins = dayjs(r.expires_at).diff(dayjs(), 'minute');
                  return mins > 0 ? (
                    <span style={{ color: 'var(--zo-text-3)' }}>{mins} 分钟后</span>
                  ) : (
                    <Tag>待升级</Tag>
                  );
                }
              },
              {
                title: '批准进度',
                width: 130,
                render: (_, r) => {
                  const need = Number((r as any).min_approvals ?? 1);
                  const got = Number((r as any).vote_count ?? 0);
                  if (need <= 1) return <Tag>单人</Tag>;
                  const voters = ((r as any).votes ?? []).map((v: any) => v.actor).join('、');
                  return (
                    <Tooltip title={voters ? `已投：${voters}` : '还没有人投'}>
                      <Tag color={got + 1 >= need ? 'orange' : 'default'}>
                        {got}/{need} 已批准
                      </Tag>
                    </Tooltip>
                  );
                }
              },
              { title: '执行记录', dataIndex: 'run_id', width: 100, render: v => `#${v}` },
              {
                title: '操作',
                width: 160,
                render: (_, r) => (
                  <Space size={4}>
                    <Button
                      type="primary"
                      size="small"
                      loading={deciding === r.id}
                      onClick={() => decide(r, true)}
                    >
                      批准
                    </Button>
                    <Button size="small" danger onClick={() => setRejecting(r)}>
                      拒绝
                    </Button>
                  </Space>
                )
              }
            ]}
          />
        </Card>
      ) : null}

      <Card
        size="small"
        title={
          <Space>
            <ClockCircleOutlined />
            定时任务
          </Space>
        }
        extra={
          <Space>
            <Button
              size="small"
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              新建任务
            </Button>
            <Button size="small" onClick={() => setRulesOpen(true)}>
              审批路由
            </Button>
            <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>
              刷新
            </Button>
          </Space>
        }
      >
        <Table<JobRow>
          className="zo-table"
          size="small"
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={jobs}
          scroll={{ x: 'max-content' }}
          pagination={false}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有任务" /> }}
        />
      </Card>

      <Card size="small" title="最近执行">
        <Table<JobRun>
          className="zo-table"
          size="small"
          rowKey="id"
          columns={[
            { title: '任务', dataIndex: 'job_name', width: 180, ellipsis: true },
            ...runColumns
          ]}
          dataSource={recent}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      </Card>


      <Modal
        open={!!rejecting}
        title={rejecting ? `拒绝审批 · ${rejecting.job_name}` : ''}
        okText="确认拒绝"
        okButtonProps={{ danger: true, loading: deciding === rejecting?.id }}
        onOk={() => rejecting && decide(rejecting, false, rejectReason)}
        onCancel={() => {
          setRejecting(null);
          setRejectReason('');
        }}
      >
        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
          {rejecting?.prompt}
        </Typography.Paragraph>
        <Input.TextArea
          rows={3}
          placeholder="拒绝理由（会写进执行记录，给下一个看的人）"
          value={rejectReason}
          onChange={e => setRejectReason(e.target.value)}
        />
      </Modal>

      <JobFormModal
        open={formOpen}
        initial={editing}
        onClose={() => setFormOpen(false)}
        onSaved={load}
      />

      <Drawer
        open={!!detail}
        onClose={() => setDetail(null)}
        width={860}
        title={detail ? `${detail.job.name} · 执行记录` : null}
      >
        {detail ? (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Typography.Text type="secondary">
              {freqText(detail.job)} · 超时 {detail.job.timeout_s}s · 重试 {detail.job.max_retries} 次 ·
              失败通知 {detail.job.notify_alert ? `开（${detail.job.severity}）` : '关'}
            </Typography.Text>
            <Table<JobRun>
              className="zo-table"
              size="small"
              rowKey="id"
              columns={runColumns}
              dataSource={detail.runs}
              scroll={{ x: 'max-content' }}
              pagination={{ pageSize: 10, showSizeChanger: false }}
              expandable={{
                rowExpandable: r => (r.detail?.steps?.length ?? 0) > 0,
                expandedRowRender: runSteps
              }}
            />
          </Space>
        ) : null}
      </Drawer>

      <ApprovalRules open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </Space>
  );
}
