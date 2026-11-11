import { useEffect, useState } from 'react';
import { getCapabilities } from '@/service/api/publish/authz';

export type CapKey =
  | 'pod.terminal' | 'pod.transfer' | 'workload.restart' | 'pod.diagnostics'
  | 'node.terminal' | 'container.terminal' | 'container.action' | 'node.transfer' | 'batch.command'
  | 'configmap.update' | 'secret.update' | 'workload.scale' | 'workload.resources'
  | 'pod.delete';

export type Capabilities = Record<CapKey, boolean>;

const ALL_FALSE: Capabilities = {
  'pod.terminal': false, 'pod.transfer': false, 'workload.restart': false, 'pod.diagnostics': false,
  'node.terminal': false, 'container.terminal': false, 'container.action': false,
  'node.transfer': false, 'batch.command': false,
  'configmap.update': false, 'secret.update': false, 'workload.scale': false, 'workload.resources': false, 'pod.delete': false,
};

const ALL_TRUE: Capabilities = {
  'pod.terminal': true, 'pod.transfer': true, 'workload.restart': true, 'pod.diagnostics': true,
  'node.terminal': true, 'container.terminal': true, 'container.action': true,
  'node.transfer': true, 'batch.command': true,
  'configmap.update': true, 'secret.update': true, 'workload.scale': true, 'workload.resources': true, 'pod.delete': true,
};

// 模块级缓存：一次会话只问一次后端，避免每个表格行都发一次请求
let cache: Capabilities | null = null;
let inflight: Promise<Capabilities> | null = null;

function load(): Promise<Capabilities> {
  if (cache) return Promise.resolve(cache);
  if (!inflight) {
    inflight = getCapabilities()
      .then((res) => {
        cache = { ...ALL_TRUE, ...(res || {}) } as Capabilities;
        return cache;
      })
      // 拿不到能力清单时一律按「没权限」处理：
      // 能力接口本身也要过网关的 RBAC，非管理员若没被授予这个 URI 会 403；
      // 这时如果按「有权限」兜底，就会出现「按钮看得见、点了报 403」。
      // 隐藏比报错好，并且后端还有一道 403 兜底。
  }
  return inflight;
}

/** 当前用户在各高危动作上的权限。「没权限的按钮不显示」，不是置灰。 */
export default function useCapabilities(): Capabilities {
  const [cap, setCap] = useState<Capabilities>(cache || ALL_FALSE);
  useEffect(() => {
    let alive = true;
    void load().then((c) => alive && setCap(c));
    return () => { alive = false; };
  }, []);
  return cap;
}
