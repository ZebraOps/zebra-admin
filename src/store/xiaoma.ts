import { create } from 'zustand';

/** 诊断请求：任意页面都能把小马叫上来，并带上定位信息 */
export interface DiagnosisRequest {
  source: 'k8s_workload' | 'k8s_pod' | 'deploy_task' | 'gateway' | 'alert' | 'job_run' | 'manual';
  cluster_id?: number;
  namespace?: string;
  workload?: string;
  workload_kind?: string;
  pod?: string;
  task_id?: number;
  alert_id?: number;
  job_id?: number;
  run_id?: number;
  trace_id?: string;
  service?: string;
  evidence?: string;
  question?: string;
}

/** 小马的开关状态：顶栏按钮与抽屉在两个不同的组件树里，用 store 连起来。 */
interface XiaomaState {
  open: boolean;
  setOpen: (v: boolean) => void;
  toggle: () => void;
  /** 待发送的诊断请求：设置后抽屉自动打开并发出 */
  pendingDiagnosis: DiagnosisRequest | null;
  setPendingDiagnosis: (r: DiagnosisRequest | null) => void;
  /**
   * 内嵌挂载点：首页「小马」页签把自己的容器节点登记进来，
   * 小马组件就把同一份对话 portal 进去。
   * 全站只挂一个小马实例 —— 抽屉和首页共享同一个会话，不是两份状态。
   */
  inlineEl: HTMLElement | null;
  setInlineEl: (el: HTMLElement | null) => void;
}

export const useXiaomaStore = create<XiaomaState>((set, get) => ({
  open: false,
  setOpen: (v) => set({ open: v }),
  toggle: () => set((s) => ({ open: !s.open })),
  pendingDiagnosis: null,
  setPendingDiagnosis: (r) => {
    set({ pendingDiagnosis: r });
    if (r) get().setOpen(true);
  },
  inlineEl: null,
  setInlineEl: (el) => set({ inlineEl: el })
}));
