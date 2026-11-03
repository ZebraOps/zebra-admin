#!/usr/bin/env python3
"""扫描「antd 组件 + Tailwind 间距类」的组合——这类写法在浏览器里是**静默失效**的。

原因：Tailwind v4 的 utilities 在 @layer 里，antd 的样式是运行时注入的无层级样式，
无层级优先级高于任何 layer，所以 <Alert className="mb-3"> 的 margin-bottom 会被压成 0。

用法：
    python scripts/check-antd-spacing.py            # 列出所有可疑处
    python scripts/check-antd-spacing.py --strict   # 有任何一处就返回非 0（可进 CI）

允许的例外：带 ! 的写法（如 !m-0）会生成 `margin: 0 !important`，能压过无层级样式，属有效。
"""
import re
import sys
import pathlib

ANTD = [
    'Alert', 'Card', 'Descriptions', 'Tabs', 'Table', 'Modal', 'Drawer', 'Form', 'Tag',
    'Space', 'Button', 'Select', 'Input', 'Switch', 'Tooltip', 'Popover', 'Segmented',
    'Timeline', 'Empty', 'Spin', 'Result', 'Radio', 'Checkbox', 'DatePicker', 'Popconfirm',
    'Row', 'Col', 'Divider', 'Badge', 'Steps', 'Collapse', 'List', 'Typography',
]

TAG = re.compile(r'<(?:[A-Za-z]+\.)?(' + '|'.join(ANTD) + r')\b[^>]*?className="([^"]*)"', re.S)
SPACING = re.compile(r'(?<![!])\b(m|p)(t|b|l|r|x|y)?-(\d+|\[[^\]]+\])')


def main() -> int:
    root = pathlib.Path('src')
    hits = []
    for f in sorted(root.rglob('*.tsx')):
        s = f.read_text(encoding='utf-8')
        for m in TAG.finditer(s):
            cls = m.group(2)
            if SPACING.search(cls):
                line = s[:m.start()].count('\n') + 1
                hits.append('%s:%s  <%s>  %s' % (str(f).replace(chr(92), '/'), line, m.group(1), cls))

    for h in hits:
        print(h)
    print('可疑 %d 处' % len(hits))
    if hits:
        print('\n改法：间距交给 index.css 的组件规则，或改成 style={{ marginTop: \'var(--zb-sp-2)\' }}；'
              'Tailwind 的 m*/p* 不要在 antd 组件上用。')
    return 1 if (hits and '--strict' in sys.argv) else 0


if __name__ == '__main__':
    raise SystemExit(main())
