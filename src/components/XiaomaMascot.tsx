/**
 * 小马的「机器人脸」——纯 CSS，零依赖。
 *
 * 参考的是 AiMascotInput 里那个 LED 屏小机器人：深黑屏幕 + 两条竖条眼睛 + 扫描线 + 侧耳指示灯。
 * 这里不引 framer-motion / react-icons：
 *   1. 我们已经有 Tailwind v4，动画用 CSS keyframes 就够，省两个依赖；
 *   2. 图标体系统一走 @ant-design/icons，混入 react-icons 会出现两套线宽不一致的图标。
 *
 * 三种状态：
 *   idle     待命：绿眼，2.8~5s 随机眨一次（用 CSS 的 steps 动画近似，不做随机）
 *   thinking 思考：琥珀色，眼睛变小并上下浮，整体微微上浮
 *   listening 听写：侧耳变红并呼吸，眼睛保持绿色
 */
type Props = {
  state?: 'idle' | 'thinking' | 'listening';
  /** 输入的字数：眼睛会随字数轻微左右移动（像在看着你打字） */
  textLength?: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
};

export default function XiaomaMascot({ state = 'idle', textLength = 0, size = 'md' }: Props) {
  const scale = size === 'xs' ? 0.37 : size === 'sm' ? 0.62 : size === 'lg' ? 1.45 : 1;
  // 用 sin 让眼睛移动有惯性感；幅度 3px 足够，过大会像故障
  const eyeOffset = Math.sin(textLength * 0.45) * 3;

  return (
    <div
      className={`zb-bot zb-bot--${state}`}
      // 缩放用 CSS 变量：外层按 scale 收窄占位，内层再 scale，这样布局高度跟着变小
      // （只给内层写 transform: scale 的话，占位仍是原尺寸，在左上行里会撑出一大块空白）
      style={{ ['--bot-scale' as string]: String(scale) }}
      aria-hidden="true"
    >
      <div className="zb-bot__inner">
        {/* 头顶两个小耳朵 */}
        <div className="zb-bot__ears">
          <i />
          <i />
        </div>

        {/* 机身 + 屏幕 */}
        <div className="zb-bot__body">
          <span className="zb-bot__side zb-bot__side--l" />
          <span className="zb-bot__side zb-bot__side--r" />
          <div className="zb-bot__screen">
            <div className="zb-bot__eyes">
              <i style={{ transform: `translateX(${eyeOffset}px)` }} />
              <i style={{ transform: `translateX(${eyeOffset}px)` }} />
            </div>
            <span className="zb-bot__scan" />
            <span className="zb-bot__glare" />
          </div>
        </div>
      </div>
    </div>
  );
}
