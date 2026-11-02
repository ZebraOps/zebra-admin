import { create } from 'zustand';

/** 小马的开关状态：顶栏按钮与抽屉在两个不同的组件树里，用 store 连起来。 */
interface XiaomaState {
  open: boolean;
  setOpen: (v: boolean) => void;
  toggle: () => void;
}

export const useXiaomaStore = create<XiaomaState>((set) => ({
  open: false,
  setOpen: (v) => set({ open: v }),
  toggle: () => set((s) => ({ open: !s.open }))
}));
