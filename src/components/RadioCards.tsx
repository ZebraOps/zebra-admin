import type { ReactNode } from 'react';
import { Radio } from 'antd';

/**
 * 单选卡片（finesse · workflow-ui §3）。
 *
 * 普通 Radio 只给"选项名"，用户看不出选了会怎样；这里每个选项下面带一行后果说明。
 * 用在「选错代价高」的地方（构建源、发布方式），不适合当普通选项列表用。
 */
export type RadioCardOption = {
  value: string;
  title: string;
  /** 一行后果说明，写"会发生什么"，不要复述标题 */
  desc?: string;
  icon?: ReactNode;
};

export default function RadioCards({
  value,
  onChange,
  options,
  columns = 2,
}: {
  value?: string;
  onChange?: (v: string) => void;
  options: RadioCardOption[];
  columns?: number;
}) {
  return (
    <Radio.Group
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      className="zb-rcards"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {options.map((o) => (
        <Radio key={o.value} value={o.value} className={`zb-rcard${value === o.value ? ' is-on' : ''}`}>
          <span className="zb-rcard__body">
            <span className="zb-rcard__title">
              {o.icon}
              {o.title}
            </span>
            {o.desc && <span className="zb-rcard__desc">{o.desc}</span>}
          </span>
        </Radio>
      ))}
    </Radio.Group>
  );
}
