import multiavatar from '@multiavatar/multiavatar';

/**
 * 全站头像：用户上传过真实图片就用图片，否则用 multiavatar 按「用户名 + 头像种子」生成。
 *
 * 从 GlobalHeader 里抽出来的：小马的对话里也要显示当前用户头像，
 * 两处各写一份必然走岔（一处改了尺寸、另一处还按老规则）。
 */
export function isImageUrl(v?: string | null): boolean {
  return Boolean(v && /^(https?:)?\/\//.test(v));
}

type Props = {
  size?: 'xs' | 'sm' | 'lg';
  name?: string | null;
  seed?: string | null;
};

export default function ZbAvatar({ size = 'sm', name, seed }: Props) {
  const label = (name || '?').toString();
  const cls = `zb-avatar zb-avatar--${size}`;
  if (isImageUrl(seed)) {
    return (
      <span className={cls}>
        <img src={seed as string} alt={label} />
      </span>
    );
  }
  try {
    const svg = multiavatar(`${label || 'Admin'}${seed || ''}`);
    return <span className={cls} dangerouslySetInnerHTML={{ __html: svg }} />;
  } catch {
    const ch = label.trim().slice(0, 1).toUpperCase() || '?';
    return <span className={cls}>{ch}</span>;
  }
}
