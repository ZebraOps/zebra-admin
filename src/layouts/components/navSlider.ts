/**
 * 侧栏 / 弹出菜单共用的「阻尼高亮滑块」
 *
 * 一份实现两处用：
 * - 展开态侧栏（GlobalSider 的滚动容器）
 * - 收起态下 hover 弹出的二级菜单（antd 把 popup 渲染到 body 的 portal 里）
 *
 * 行为：指针在菜单行之间移动时，滑块以临界阻尼连续游走到指针所在行；
 * 指针离开后回落到当前选中项；目标随时可改写，不会排队。
 *
 * 性能：逐帧只写 transform；left/width/height 仅在目标行变化时写一次。
 * 弹簧按 1/120s 固定步长积分，帧率高低与标签页节流都不改变收敛时间。
 */

const ROW_SELECTOR = '.ant-menu-item, .ant-menu-submenu-title';
const STIFFNESS = 260;
// 临界阻尼：damping ≈ 2·√k。乘 1.02 让它在终点附近略过阻尼，收敛更干净、不回弹。
const DAMPING = 2 * Math.sqrt(STIFFNESS) * 1.02;
const SUBSTEP = 1 / 120;

export interface NavSlider {
  /** 重新计算目标（路由变化 / 分组展开 / 尺寸变化后调用） */
  refresh: () => void;
  /** 卸载：移除元素与全部监听 */
  destroy: () => void;
}

export function createNavSlider(container: HTMLElement): NavSlider {
  const pill = document.createElement('span');
  pill.className = 'zb-nav__indicator';
  pill.setAttribute('aria-hidden', 'true');
  container.appendChild(pill);

  let hoverRow: HTMLElement | null = null;
  let target: number | null = null;
  let raf: number | null = null;
  const pos = { y: 0, v: 0, ready: false };
  let hideTimer: number | null = null;
  let destroyed = false;

  const clearHide = () => {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
  };

  const runSpring = () => {
    if (raf !== null) return;
    let last = performance.now();
    const step = (now: number) => {
      if (destroyed) {
        raf = null;
        return;
      }
      if (target === null) {
        raf = null;
        return;
      }
      // 把「这一帧过了多久」拆成 1/120s 子步，动画时长与帧率解耦
      let remaining = Math.min((now - last) / 1000, 0.25);
      last = now;
      while (remaining > 0) {
        const dt = Math.min(SUBSTEP, remaining);
        remaining -= dt;
        pos.v += (target - pos.y) * STIFFNESS * dt;
        pos.v -= pos.v * DAMPING * dt;
        pos.y += pos.v * dt;
      }
      if (Math.abs(target - pos.y) < 0.6 && Math.abs(pos.v) < 6) {
        pos.y = target;
        pos.v = 0;
        pill.style.transform = `translate3d(0, ${pos.y.toFixed(2)}px, 0)`;
        raf = null;
        return;
      }
      pill.style.transform = `translate3d(0, ${pos.y.toFixed(2)}px, 0)`;
      raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
  };

  const aimAt = (row: HTMLElement | null) => {
    if (!row || !row.isConnected) return;
    const boxContainer = container.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    if (box.height < 4) return; // 藏在收起的分组里，量不到有效高度
    clearHide();
    pill.style.opacity = '1';
    pill.style.left = `${Math.round(box.left - boxContainer.left)}px`;
    pill.style.width = `${Math.round(box.width)}px`;
    pill.style.height = `${Math.round(box.height)}px`;
    const y = box.top - boxContainer.top + container.scrollTop;
    target = y;
    if (!pos.ready) {
      // 首次出现直接落位，不要从 0 滑下来
      pos.y = y;
      pos.v = 0;
      pos.ready = true;
      pill.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
      return;
    }
    runSpring();
  };

  const selectedRow = () => container.querySelector<HTMLElement>('.ant-menu-item-selected');

  const refresh = () => {
    if (destroyed) return;
    if (hoverRow && hoverRow.isConnected) {
      aimAt(hoverRow);
      return;
    }
    hoverRow = null;
    const active = selectedRow();
    // 选中项被收起的分组藏起来（antd 用 height:0），或者这个菜单里没有选中项：
    // 延迟 140ms 再淡出。分组展开动画中途会有一两帧量到 0，立刻隐藏会闪。
    if (!active || active.getBoundingClientRect().height < 4) {
      if (hideTimer !== null) return;
      hideTimer = window.setTimeout(() => {
        hideTimer = null;
        const again = selectedRow();
        if (again && again.getBoundingClientRect().height >= 4) return;
        if (hoverRow) return;
        pill.style.opacity = '0';
      }, 140);
      return;
    }
    aimAt(active);
  };

  const onMove = (event: Event) => {
    const row = (event.target as HTMLElement | null)?.closest<HTMLElement>(ROW_SELECTOR);
    if (!row || !container.contains(row)) return;
    if (hoverRow === row) return;
    hoverRow = row;
    aimAt(row);
  };
  const onLeave = () => {
    hoverRow = null;
    refresh();
  };

  // pointermove 与 mousemove 都挂：合成鼠标事件（自动化、旧环境）不一定产生 pointermove
  container.addEventListener('pointermove', onMove, { passive: true });
  container.addEventListener('mousemove', onMove, { passive: true });
  container.addEventListener('pointerleave', onLeave);
  container.addEventListener('mouseleave', onLeave);
  container.addEventListener('scroll', refresh, { passive: true });

  return {
    refresh,
    destroy() {
      destroyed = true;
      if (raf !== null) window.cancelAnimationFrame(raf);
      clearHide();
      container.removeEventListener('pointermove', onMove);
      container.removeEventListener('mousemove', onMove);
      container.removeEventListener('pointerleave', onLeave);
      container.removeEventListener('mouseleave', onLeave);
      container.removeEventListener('scroll', refresh);
      pill.remove();
    }
  };
}

/**
 * 收起态下 antd 会把二级菜单渲染成 body 里的 popup。给每个 popup 里的 `.ant-menu`
 * 挂一份同样的滑块，弹出的菜单才有和主侧栏一致的悬停手感。
 * popup 是即用即毁的，所以这里盯着 body 的增删，挂上/拆掉。
 */
export function watchPopupSliders(): () => void {
  const attached = new WeakMap<HTMLElement, NavSlider>();

  const scan = () => {
    // 挂在 popup 外层 div 上，不是里面的 <ul>：<ul> 里塞 <span> 虽然能渲染，
    // 但不是合法结构，读屏/校验工具会报。popup 这个 div 的坐标系与菜单内容一致
    // （padding 带来的整体偏移对所有行相同，不影响对齐）。
    document.querySelectorAll<HTMLElement>('.ant-menu-submenu-popup').forEach((popup) => {
      if (attached.has(popup)) return;
      attached.set(popup, createNavSlider(popup));
    });
  };

  const observer = new MutationObserver(() => scan());
  observer.observe(document.body, { childList: true, subtree: true });
  scan();

  return () => {
    observer.disconnect();
    document.querySelectorAll<HTMLElement>('.ant-menu-submenu-popup').forEach((popup) => {
      attached.get(popup)?.destroy();
      attached.delete(popup);
    });
  };
}
