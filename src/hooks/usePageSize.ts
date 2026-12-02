import { useEffect, useState } from 'react';
import { fmtCount } from '@/utils';

/**
 * 全局每页条数。
 *
 * 为什么要有它：每个列表各自 `useState(20)` 的结果是——在审批中心把每页调成 50，
 * 切到事件中心还是 20；刷新页面又回到默认值。用户调的是「我的习惯」，
 * 不是「这一张表的一次性设置」，所以必须是全局且持久的。
 *
 * 做法：模块级单例 + 订阅表（同屏多个列表即时同步）+ localStorage（跨刷新/跨标签页）。
 */
const KEY = 'zb_page_size';
export const PAGE_SIZES = [10, 20, 50, 100];
export const DEFAULT_PAGE_SIZE = 20;

function readStored(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    return PAGE_SIZES.includes(v) ? v : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

let current = readStored();
const subscribers = new Set<(n: number) => void>();

export function setPageSizeGlobal(n: number) {
  if (!PAGE_SIZES.includes(n) || n === current) return;
  current = n;
  try {
    localStorage.setItem(KEY, String(n));
  } catch {
    /* 隐私模式下写不进去也不影响本次会话 */
  }
  subscribers.forEach((fn) => fn(n));
}

export function getPageSizeGlobal() {
  return current;
}

export default function usePageSize(): [number, (n: number) => void] {
  const [size, setSize] = useState(current);

  useEffect(() => {
    const fn = (n: number) => setSize(n);
    subscribers.add(fn);

    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      current = readStored();
      setSize(current);
    };
    window.addEventListener('storage', onStorage);

    return () => {
      subscribers.delete(fn);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return [size, setPageSizeGlobal];
}

/**
 * antd / ProTable 用的分页配置。
 *
 * 存在的理由：antd 默认文案是「第 1-2 条/总共 2 条」，和自写 Pager 的
 * 「共 93 条 第 1–50 条」是两套说法；同一个产品里两种分页文案会被当成两个模块。
 * 这里统一文案、尺寸和每页选项，剩下的视觉差异交给 index.css 的 .ant-pagination 规则。
 */
export function antdPagination(pageSize: number) {
  return {
    pageSize,
    showSizeChanger: true,
    pageSizeOptions: PAGE_SIZES.map(String),
    // 计数加千分位：4146 → 4,146。分页条是「一眼看量级」的地方，不加逗号要数位数
    showTotal: (total: number, range: [number, number]) =>
      total > 0 ? `共 ${fmtCount(total)} 条　第 ${fmtCount(range[0])}–${fmtCount(range[1])} 条` : '共 0 条',
  };
}
