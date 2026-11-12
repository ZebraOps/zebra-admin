/**
 * 小马的脸 —— 一匹「机器马」。
 *
 * 上一版是个通用机器人（方头 + 两条 LED 眼），跟名字没有关系。这版按「小马」画：
 * 尖耳朵、头顶一撮鬃毛、下方一块浅色口鼻（上面两个鼻孔），
 * 但保留 LED 面罩的机器感 —— 它是平台里的助手，不是吉祥物贴纸。
 *
 * 为什么用内联 SVG 而不是 CSS 拼 div：
 *   1. 尖耳朵、鬃毛这种斜边用 CSS 要 clip-path，暗色主题下容易出锯齿；
 *   2. SVG 能跟着 --bot-* 变量换色，浅色/深色一套代码；
 *   3. 尺寸改了就清晰，47px 和 96px 都不用另调参数。
 *
 * 三种状态只改颜色和动效，形状不动 —— 换形状会让人以为换了个东西。
 */
type Props = {
  state?: 'idle' | 'thinking' | 'listening';
  /** 输入的字数：眼睛会随字数轻微左右移动（像在看着你打字） */
  textLength?: number;
  size?: 'sm' | 'md' | 'lg';
};

const SCALE: Record<NonNullable<Props['size']>, number> = { sm: 0.62, md: 1, lg: 1.45 };

export default function XiaomaMascot({ state = 'idle', textLength = 0, size = 'md' }: Props) {
  const scale = SCALE[size];
  // 用 sin 让眼睛有惯性感；幅度 2.4px 足够，再大就像故障
  const eyeOffset = Math.sin(textLength * 0.45) * 2.4;

  return (
    <div
      className={`zb-bot zb-bot--${state}`}
      // 缩放用 CSS 变量：外层按 scale 算占位宽高，内层再 scale。
      // 只给内层写 transform 的话占位仍是原尺寸，在左上行里会撑出一大块空白。
      style={{ ['--bot-scale' as string]: String(scale) }}
      aria-hidden="true"
    >
      <div className="zb-bot__inner">
        <svg viewBox="0 0 76 64" width="76" height="64">
          <defs>
            {/* 面罩扫描线：4px 一档、暗一档，密度接近真机 CRT */}
            <pattern id="zb-bot-scan" width="4" height="4" patternUnits="userSpaceOnUse">
              <rect width="4" height="2" fill="rgba(0,0,0,0)" />
              <rect y="2" width="4" height="2" fill="rgba(0,0,0,0.5)" />
            </pattern>
          </defs>

          {/* 耳朵：马耳偏长、略带前倾 */}
          <path className="zb-bot__ear" d="M21 17 L24 3 L33 14 Z" />
          <path className="zb-bot__ear" d="M55 17 L52 3 L43 14 Z" />

          {/* 鬃毛：两撮就够，画满在 47px 下会糊成一团 */}
          <path className="zb-bot__mane" d="M34 12 q4 -7 7 -1 q-3 0 -3 3" />
          <path className="zb-bot__mane" d="M42 12 q-4 -7 -7 -1 q3 0 3 3" opacity="0.5" />

          {/* 头 */}
          <rect className="zb-bot__head" x="9" y="13" width="58" height="35" rx="13" />

          {/* 口鼻：浅一档，鼻头两个孔 */}
          <rect className="zb-bot__muzzle" x="27" y="39" width="22" height="13" rx="6.5" />
          <circle className="zb-bot__nostril" cx="34" cy="46" r="1.3" />
          <circle className="zb-bot__nostril" cx="42" cy="46" r="1.3" />

          {/* LED 面罩 + 眼睛 + 扫描线 */}
          <rect className="zb-bot__visor" x="15" y="18" width="46" height="17" rx="6" />
          <g className="zb-bot__eyes-wrap" style={{ transform: `translateX(${eyeOffset}px)` }}>
            <rect className="zb-bot__eye" x="28" y="21" width="5.5" height="11" rx="2.4" />
            <rect className="zb-bot__eye" x="42.5" y="21" width="5.5" height="11" rx="2.4" />
          </g>
          <rect className="zb-bot__scan" x="15" y="18" width="46" height="17" rx="6" fill="url(#zb-bot-scan)" />

          {/* 两侧状态灯：待命青绿 / 思考琥珀 / 听写红 */}
          <rect className="zb-bot__lamp" x="4" y="27" width="3.4" height="12" rx="1.7" />
          <rect className="zb-bot__lamp" x="68.6" y="27" width="3.4" height="12" rx="1.7" />
        </svg>
      </div>
    </div>
  );
}
