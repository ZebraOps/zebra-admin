import { ProTable as RawProTable } from '@ant-design/pro-components';

/**
 * 全站表格默认「单行截断 + 悬停看全文」。
 *
 * 起因：参数模板的「参数」列、集群事件的「原因/消息」列内容一长就把相邻列挤出去，
 * 表头和数据的对应关系直接错位。逐个页面加 ellipsis 一定会漏（现在 27 个页面用 ProTable），
 * 所以在这里包一层：所有列默认 ellipsis: { showTitle: true }，
 * 列上显式写了 ellipsis（true 或 false）的尊重原样，操作列（valueType: 'option'）不截断。
 *
 * 注意：ellipsis 生效需要列有宽度或表格是 fixed 布局；宽度没给的列 antd 会用
 * table-layout: auto 算出宽度，此时截断仍然生效（超出部分省略 + title 提示）。
 */
type AnyColumn = Record<string, any>;

function withEllipsis(columns?: AnyColumn[]): AnyColumn[] | undefined {
  if (!Array.isArray(columns)) return columns;
  return columns.map((col) => {
    if (!col || typeof col !== 'object') return col;
    if (Array.isArray(col.children)) {
      return { ...col, children: withEllipsis(col.children) };
    }
    const isOption = col.valueType === 'option' || col.key === 'option';
    if (isOption || col.ellipsis !== undefined) return col;
    // 有自定义 render 的列不加：ProTable 一旦给列套了 ellipsis，render 的第一个参数
    // 会从「原始值」变成「React 节点」，页面里 `Number(val)` 这种写法会静默变成 NaN
    // （2026-11-12 项目列表「应用数」就是这么坏掉的）。
    if (typeof col.render === 'function') return col;
    return { ...col, ellipsis: { showTitle: true } };
  });
}

function ZProTable(props: Record<string, any>) {
  // 表格列宽之和经常超过容器宽度（参数、事件、日志类页面尤甚）：
  // 不给 scroll.x 时 antd 不生成横向滚动条，右侧「操作」列会被裁掉且看不到。
  const scroll = props.scroll ?? { x: 'max-content' };
  return <RawProTable {...props} scroll={scroll} columns={withEllipsis(props.columns as AnyColumn[]) as any} />;
}

export default ZProTable as unknown as typeof RawProTable;
