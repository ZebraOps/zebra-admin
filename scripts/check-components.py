#!/usr/bin/env python3
"""校验组件权限清单：代码里用到的 hasComp('x') 必须在 staticComponents.ts 里登记。

为什么需要：组件清单是手写的，而按钮是否显示由 hasComp 决定。
代码里写了 hasComp('foo') 但清单里没有 foo 时，普通用户永远看不到这个按钮，
组件管理里也查不到这条权限——排查起来非常费劲（表现是「这个按钮凭空消失」）。

退出码：0 通过；1 有未登记（阻止构建）；--strict 时未使用也算失败。
用法：
  python scripts/check-components.py
  python scripts/check-components.py --strict
"""
import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
REGISTRY = SRC / "router" / "staticComponents.ts"

USE_RE = re.compile(r"hasComp\(\s*['\"]([a-zA-Z0-9_]+)['\"]\s*\)")
REG_RE = re.compile(r"component_name:\s*'([^']+)'")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--strict", action="store_true", help="未使用的组件也算失败")
    args = ap.parse_args()

    if not REGISTRY.exists():
        sys.exit(f"找不到 {REGISTRY}")
    registered = set(REG_RE.findall(REGISTRY.read_text(encoding="utf-8")))

    used = {}
    for f in SRC.rglob("*"):
        if f.suffix not in (".ts", ".tsx"):
            continue
        if f == REGISTRY:
            continue
        text = f.read_text(encoding="utf-8", errors="ignore")
        for name in USE_RE.findall(text):
            used.setdefault(name, set()).add(f.relative_to(ROOT).as_posix())

    missing = sorted(set(used) - registered)
    unused = sorted(registered - set(used))

    print(f"清单条目 {len(registered)}，代码中引用 {len(used)}")

    if missing:
        print(f"\n[未登记] {len(missing)} 个 —— 这些按钮普通用户永远看不到：")
        for n in missing:
            where = ", ".join(sorted(used[n])[:2])
            print(f"  {n}    ← {where}")
    else:
        print("未登记：0")

    if unused:
        print(f"\n[未使用] {len(unused)} 个（清单里有、代码里没人判断）：")
        for n in unused[:20]:
            print(f"  {n}")
        if len(unused) > 20:
            print(f"  …另有 {len(unused) - 20} 个")

    if missing or (args.strict and unused):
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
