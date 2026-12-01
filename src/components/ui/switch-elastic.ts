/**
 * 弹性开关（squash & stretch）
 *
 * 需求：小圆点滑动时「先拉长再缩回」。
 * 为什么不用 CSS `:active`：CDP / 部分输入路径下 button 拿不到 :active，
 * 实测按住时 scaleX 一直是 1；而且真的要「滑动过程中拉长」，触发点应该是"状态翻转"而不是"按住"。
 * 所以这里用一次全局委托：点击 .ant-switch 时打一个 data-elastic 标记，
 * CSS 用 keyframes 在 320ms 内完成「拉长 → 缩回」，动画结束即摘标记（不污染 DOM）。
 *
 * 方向：按「即将变成的状态」决定 transform-origin —— 要变开就往右长、要变关就往左长。
 */
export function installSwitchElastic(): () => void {
  const timers = new WeakMap<HTMLElement, number>();

  const onClick = (event: MouseEvent) => {
    const el = (event.target as HTMLElement | null)?.closest?.('.ant-switch') as HTMLElement | null;
    if (!el || el.classList.contains('ant-switch-disabled')) return;
    const willBeOn = !el.classList.contains('ant-switch-checked');
    el.setAttribute('data-elastic', willBeOn ? 'on' : 'off');
    const prev = timers.get(el);
    if (prev) window.clearTimeout(prev);
    timers.set(
      el,
      window.setTimeout(() => {
        el.removeAttribute('data-elastic');
        timers.delete(el);
      }, 340),
    );
  };

  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}
