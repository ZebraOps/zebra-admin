#!/usr/bin/env python3
"""从 ZebraCICD 的 Go 路由定义生成 staticFunctions.ts 里的「基础设施」接口清单。

为什么不用 swagger：docs/swagger.json 是手工重生成的，长期落后于代码；
而 RegisterXxxRoutes 里的路由是唯一事实来源，且改动必然经过它。

做的事：
  1. 扫 internal/api/*.go，解析 gin 的 r.Group / g.Group 前缀与 GET/POST/PUT/DELETE
  2. 服务本地路径 /api/x/:id → 网关路径 /cicd/api/x/{id}（RBAC 存的是网关路径）
  3. 只重写 staticFunctions.ts 里 BEGIN/END 标记之间的内容，RBAC 自己的条目不动

用法：
  python scripts/gen-static-functions.py --cicd ../ZebraCICD --write
  python scripts/gen-static-functions.py --cicd ../ZebraCICD        # 只打印
"""
import argparse
import re
import sys
from pathlib import Path

BEGIN = "  // === 基础设施（ZebraCICD，自动生成 BEGIN）==="
END = "  // === 基础设施（ZebraCICD，自动生成 END）==="

GROUP_RE = re.compile(r'(\w+)\s*:?=\s*(\w+)\.Group\("([^"]+)"\)')
ROUTE_RE = re.compile(r'(\w+)\.(GET|POST|PUT|DELETE|PATCH)\("([^"]*)"')

# 这些不是业务接口，不进权限表
SKIP_PREFIX = ("/docs", "/swagger", "/health")


def collect(api_dir: Path):
    groups = {"r": ""}
    routes = []
    for f in sorted(api_dir.glob("*.go")):
        if f.name.endswith("_test.go"):
            continue
        text = f.read_text(encoding="utf-8")
        for m in GROUP_RE.finditer(text):
            var, parent, prefix = m.group(1), m.group(2), m.group(3)
            groups[var] = groups.get(parent, "") + prefix
        for m in ROUTE_RE.finditer(text):
            var, method, path = m.group(1), m.group(2).upper(), m.group(3)
            if var not in groups:
                continue
            full = groups[var] + path
            if any(full.startswith(p) for p in SKIP_PREFIX):
                continue
            routes.append((method, full))
    return routes


PUBLISH_PREFIX = ("/cicd/api/deploys", "/cicd/api/applications", "/cicd/api/application/",
                  "/cicd/api/repos", "/cicd/api/repo", "/cicd/api/templates",
                  "/cicd/api/build-templates", "/cicd/api/deployment-templates",
                  "/cicd/api/envs", "/cicd/api/batch")


def group_of(uri: str) -> str:
    """发布相关的接口归「发布中心」，其余归「基础设施」"""
    for p in PUBLISH_PREFIX:
        if uri.startswith(p):
            return "发布中心"
    return "基础设施"


def to_gateway(path: str) -> str:
    p = re.sub(r":(\w+)", r"{\1}", path)
    if p.startswith("/api/"):
        return "/cicd" + p
    return p


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cicd", default="../ZebraCICD", help="ZebraCICD 仓库路径")
    ap.add_argument("--ts", default="src/router/staticFunctions.ts")
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    api_dir = Path(args.cicd) / "internal" / "api"
    if not api_dir.is_dir():
        sys.exit(f"找不到 {api_dir}")

    seen, items = set(), []
    for method, path in collect(api_dir):
        gw = to_gateway(path)
        if (method, gw) in seen:
            continue
        seen.add((method, gw))
        items.append((method, gw))
    items.sort(key=lambda x: (x[1], x[0]))
    print(f"解析到 {len(items)} 个接口", file=sys.stderr)

    lines = [BEGIN]
    for method, uri in items:
        name = f"{method} {uri}"
        lines.append(
            f"  {{ func_name: '{name}', uri: '{uri}', method_type: '{method}', group_name: '{group_of(uri)}' }},"
        )
    lines.append(END)
    block = "\n".join(lines)

    ts = Path(args.ts)
    src = ts.read_text(encoding="utf-8")
    nl = "\r\n" if "\r\n" in src else "\n"
    if BEGIN in src:
        start = src.index(BEGIN)
        end = src.index(END) + len(END)
        new = src[:start] + block.replace("\n", nl) + src[end:]
    else:
        idx = src.rindex("];")
        new = src[:idx] + block.replace("\n", nl) + nl + src[idx:]

    if args.write:
        ts.write_text(new, encoding="utf-8")
        print(f"已写入 {ts}", file=sys.stderr)
    else:
        print(block)


if __name__ == "__main__":
    main()
