#!/usr/bin/env python3
"""扫描 index.css 里「自己钉控件高度」的写法——它会让按钮和输入框差几个像素。

起因（2026-11-18）：index.css 给 `.ant-input / .ant-input-affix-wrapper /
.ant-select-selector / .ant-picker` 钉了 `min-height: 38px`，还把它们上下 padding
压成 0。antd 的高度来自 token `controlHeight`（当时是 34），按钮走 token → 34px，
输入框走 CSS → 38px（或被 padding 归零压成 24px）。

结果：文档管理页「搜索框」和它右边的「搜索按钮」不一样高，最右侧的刷新按钮也参差不齐。
这类问题肉眼能看出、单测测不到、tsc 也不管，只能靠这条规则拦住。

规则：这几个 antd 容器选择器里，不许出现
      min-height / height / padding-top: 0 !important / padding-bottom: 0 !important
高度只有一个来源：src/App.tsx 的 token.controlHeight。

用法：
    python scripts/check-control-height.py            # 只报告
    python scripts/check-control-height.py --strict    # 有命中就返回非 0（进 CI）
"""
import re
import sys
import pathlib

TARGETS = (
    'ant-input',
    'ant-input-affix-wrapper',
    'ant-select-selector',
    'ant-picker',
    'ant-input-number',
)

# 会被钉死高度的声明
HEIGHT_DECL = re.compile(r'(?<![-\w])(min-height|height)\s*:\s*\d', re.I)
PAD_ZERO = re.compile(r'padding-(top|bottom)\s*:\s*0\s*!important', re.I)


def selector_blocks(css: str):
    """粗粒度切出「选择器 { 声明 }」块（够用：index.css 没有嵌套规则）"""
    for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', css):
        selectors = [s.strip() for s in m.group(1).split(',')]
        body = m.group(2)
        line = css[:m.start(1)].count('\n') + 1
        yield selectors, body, line


def main() -> int:
    css_path = pathlib.Path('src/index.css')
    if not css_path.exists():
        print('找不到 src/index.css')
        return 2
    css = css_path.read_text(encoding='utf-8')
    # 注释掉的内容不算（我们上面就是这么删的）
    css = re.sub(r'/\*.*?\*/', lambda m: '\n' * m.group(0).count('\n'), css, flags=re.S)

    hits = []
    for selectors, body, line in selector_blocks(css):
        hit_targets = [s for s in selectors if any(t in s for t in TARGETS)]
        if not hit_targets:
            continue
        # 例外：分页器里的「每页 N 条」下拉是 antd 已知怪癖（ant-select-sm 用 min-height 顶高度），
        # CSS 里有注释说明，属于局部件尺寸而不是全局控件高度，放行。
        # 放行条件是**所有**命中选择器都在 .ant-pagination 作用域内，避免顺手放过全局规则。
        if all('.ant-pagination' in s for s in hit_targets):
            continue
        if HEIGHT_DECL.search(body) or PAD_ZERO.search(body):
            hits.append('src/index.css:%d  %s' % (line, ', '.join(hit_targets)))

    for h in hits:
        print(h)
    print('可疑 %d 处' % len(hits))
    if hits:
        print('\n改法：删掉这里的 min-height/height 与 padding 归零，'
              '高度只改 src/App.tsx 的 token.controlHeight —— '
              'CSS 钉一条、token 钉一条，按钮和输入框就必然差 4px。')
    return 1 if (hits and '--strict' in sys.argv) else 0


if __name__ == '__main__':
    raise SystemExit(main())
