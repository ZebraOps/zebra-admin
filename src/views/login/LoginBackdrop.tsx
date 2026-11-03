/**
 * 登录页动态背景。
 *
 * 思路：不铺大图、不跑 canvas（登录页每秒都有人打开，canvas 空转最费电），
 * 只用五层 CSS 叠加 + transform 动画：
 *   1) 斑马斜纹        —— 品牌符号，60s 平移一格，几乎察觉不到在动，但不会"死"
 *   2) 网格            —— 运维仪表盘的底噪，边缘用 mask 淡出
 *   3) 扫描光带        —— 一条极淡的青绿斜光，22s 扫过一次，给页面"在跑"的暗示
 *   4) 两团柔光        —— 上下缓慢呼吸，撑住画面重心
 *   5) 噪点            —— 压住渐变的色带，避免大面积平涂发灰
 *
 * 三条约束：
 *   - 除品牌色外一律不加新颜色，青绿只出现在光带与柔光里
 *   - 动效全部在卡片之外，卡片内保持静止，不跟输入抢注意力
 *   - prefers-reduced-motion 下全部静止（见 index.css）
 */
export default function LoginBackdrop({ dark }: { dark: boolean }) {
  return (
    <div className="zb-login-bg" data-dark={dark ? '1' : '0'} aria-hidden>
      <div className="zb-login-bg__stripes" />
      <div className="zb-login-bg__grid" />
      <div className="zb-login-bg__scan" />
      <div className="zb-login-bg__orb zb-login-bg__orb--a" />
      <div className="zb-login-bg__orb zb-login-bg__orb--b" />
      <div className="zb-noise" />
    </div>
  );
}
