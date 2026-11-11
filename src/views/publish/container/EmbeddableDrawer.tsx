import { Drawer, Space } from 'antd';
import type { ReactNode } from 'react';

/**
 * 抽屉 / 内嵌两种形态的容器。
 *
 * 同一份内容既可能在列表页以抽屉弹出，也可能在详情页以 Tab 内嵌。
 * 之前每个抽屉组件都写死 `<Drawer>`，搬到详情页就得复制一遍内容——
 * 这里把「外壳」抽出来：embedded=true 时渲染成普通块，其余行为不变。
 */
export default function EmbeddableDrawer({
  embedded, open, onClose, title, extra, width, children, destroyOnClose,
}: {
  embedded?: boolean;
  open?: boolean;
  onClose?: () => void;
  title?: ReactNode;
  extra?: ReactNode;
  width?: number | string;
  children: ReactNode;
  destroyOnClose?: boolean;
}) {
  if (embedded) {
    return (
      <div>
        <Space style={{ width: '100%', justifyContent: 'flex-end', marginBottom: 10 }} size={8}>
          {extra}
        </Space>
        {children}
      </div>
    );
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      extra={extra}
      width={width as number | string | undefined}
      destroyOnClose={destroyOnClose}
    >
      {children}
    </Drawer>
  );
}
