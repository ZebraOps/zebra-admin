import { cn } from '@/lib/utils';

/**
 * 沿按钮边框循环移动的高光描边。
 *
 * 移植自 shadcn 的 `button-border` 示例，但做了三处适配：
 *   1) 去掉 `motion/react` —— 同一个效果用 CSS `offset-path` + 关键帧就能做，
 *      少一个运行时依赖（本项目不是 shadcn 工程，不为此引入第二套动画库）；
 *   2) 去掉 shadcn `Button` 依赖 —— 本组件只画描边，由调用方决定挂在哪，
 *      登录页挂的是 antd Button；
 *   3) 颜色走 `--zb-trace` 变量，主色按钮上用白色高光，浅色按钮上用品牌青绿。
 *
 * 用法：
 *   <Button className="relative"><TracedBorder />提交</Button>
 * 注意宿主元素必须是 position: relative（antd Button 默认就是）。
 */
export function TracedBorder({
  className,
  color,
  size = 20,
  radius = 8,
  duration = 5,
  inset = -1,
  paused = false,
}: {
  className?: string;
  /** 高光颜色，默认品牌主色；主色按钮上传 '#fff' 或半透明白 */
  color?: string;
  /** 光斑直径（px） */
  size?: number;
  /** 沿走一圈的圆角，通常等于按钮圆角 */
  radius?: number;
  /** 绕一圈的秒数 */
  duration?: number;
  /** 相对按钮外扩的像素，-1 让描边压住按钮自己的 1px 边框 */
  inset?: number;
  /** 暂停流动（例如按钮 loading 时） */
  paused?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn('zb-trace', className)}
      style={{
        inset,
        // 只在这一层暴露颜色，dot 从变量取，方便父级覆盖
        ['--zb-trace-color' as string]: color ?? 'var(--zb-accent)',
      }}
    >
      <span
        className="zb-trace__dot"
        style={{
          width: size,
          offsetPath: `rect(0 auto auto 0 round ${radius}px)`,
          animationDuration: `${duration}s`,
          animationPlayState: paused ? 'paused' : 'running',
        }}
      />
    </span>
  );
}
