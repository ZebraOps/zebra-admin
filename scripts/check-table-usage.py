#!/usr/bin/env python3
"""前端表格用法检查：把「新页面绕过了全站表格默认」变成可自动发现的问题。

背景（2026-11-12）：
- 全站默认截断 + 横向滚动是包在 `src/components/ZProTable.tsx` 里的，
  只有 `import ProTable from '@/components/ZProTable'` 才吃到。
- 谁直接从 '@ant-design/pro-components' 引 ProTable，就等于悄悄退回了旧行为：
  长文本不截断、列宽超容器时没有横向滚动条（右侧「操作」列被裁掉）。
- 直接用 antd `Table` 的页面同理，必须自己写 `scroll={{ x: 'max-content' }}`。

规则：
  A（错误，退出码 1）  从 '@ant-design/pro-components' 直接引 ProTable
  B（提示，--strict 时退出码 1）  antd 的 <Table> 没写 scroll=
  C（提示）             <Table> 的 columns 里写了 width: 但没写 ellipsis（会撑破列宽）

用法：
  python scripts/check-table-usage.py
  python scripts/check-table-usage.py --strict
"""
import argparse
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"

ANTHD_IMPORT = re.compile(r"import\s*\{([^}]*)\}\s*from\s*'antd';", re.S)
PRO_IMPORT = re.compile(r"import\s*\{([^}]*)\}\s*from\s*'@ant-design/pro-components';", re.S)
TABLE_TAG = re.compile(r"<Table\b[^>]*>", re.S)


def imported_names(block: str) -> list[str]:
    return [n.strip() for n in block.replace("\n", " ").split(",") if n.strip()]


def table_tags(text: str) -> list[str]:
    """把每个 <Table ...> 标签整体切出来（要能处理泛型 <Table<Row>> 和属性里的箭头函数）。"""
    out = []
    for m in re.finditer(re.escape("<Table"), text):
        i = m.end()
        # 跳过泛型参数：<Table<Row>> / <Table<Row, Params>>
        if text[i:i + 1] == "<":
            depth, j = 1, i + 1
            while j < len(text) and depth > 0:
                if text[j] == "<":
                    depth += 1
                elif text[j] == ">":
                    depth -= 1
                j += 1
            i = j
        start, depth, quote = m.start(), 0, None
        while i < len(text):
            ch = text[i]
            if quote:
                if ch == quote:
                    quote = None
            elif ch in "\"'`":
                quote = ch
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
            elif ch == ">" and depth == 0:
                out.append(text[start:i + 1])
                break
            i += 1
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--strict", action="store_true", help="把提示项也当失败")
    args = ap.parse_args()

    errors: list[str] = []
    warnings: list[str] = []
    files = 0

    for f in sorted(SRC.rglob("*.tsx")):
        text = f.read_text(encoding="utf-8")
        rel = f.relative_to(ROOT).as_posix()

        # 规则 A：绕过 ZProTable
        m = PRO_IMPORT.search(text)
        if m and "ProTable" in imported_names(m.group(1)):
            errors.append(f"{rel}: 从 '@ant-design/pro-components' 直接引了 ProTable，"
                          f"改成 import ProTable from '@/components/ZProTable'")

        # 规则 B / C：antd Table
        m = ANTHD_IMPORT.search(text)
        if not (m and "Table" in imported_names(m.group(1))):
            continue
        files += 1
        for tag in table_tags(text):
            if "scroll=" not in tag:
                hint = "scroll={ x: 'max-content' }"
                warnings.append(f"{rel}: <Table> 没写 {hint}，"
                                f"列宽超容器时右侧会被裁且没有滚动条")
                break
        if "columns=" in text and re.search(r"width:\s*\d+", text) and "ellipsis" not in text:
            warnings.append(f"{rel}: 列定义了 width 但整个文件没有 ellipsis，长内容可能撑破列宽")

    for e in errors:
        print(f"❌ {e}")
    for w in warnings:
        print(f"⚠️  {w}")
    print(f"\n表格用法：pro-components 直引 {len(errors)} 处，antd Table 文件 {files} 个，"
          f"提示 {len(warnings)} 条")

    if errors or (args.strict and warnings):
        print("❌ 表格用法检查失败")
        return 1
    print("✅ 表格用法检查通过（所有 ProTable 都走 @/components/ZProTable）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
