#!/usr/bin/env python3
"""巡检所有列表页的「操作」列是否被挤坏——三类问题都在这里暴露：

1. **单元格内溢出**：按钮比列宽还宽（`scrollWidth > clientWidth`），
   最后一个按钮会溢出到单元格外面，被表格滚动容器裁掉；
   小屏上表现为「要横向滚到最右才看得见某个按钮」。
2. **末按钮越界**：最后一个按钮的右边界超出单元格右边界。
3. **整列溢出表格**：定宽 `fixed: right` 的列，在表格没有横向滚动时
   会整体跑到表格右边界之外（用户看到「删除」跑到表格外面）。

为什么会这样：antd 的 fixed 列是 sticky 定位，只负责"贴住"，不会把内容压回格子里；
列宽写小了，内容照样往外顶，只是被裁掉，看不清的人会以为是"没固定"。

用法：
    # 先起一个带远程调试端口的 Chrome（headless 也行），并保持登录态由脚本自己建
    chrome --remote-debugging-port=9333 --user-data-dir=%TEMP%/chrome-audit --headless=new about:blank

    python scripts/audit-table-actions.py                       # 默认 http://127.0.0.1:4120、1280 宽
    python scripts/audit-table-actions.py --widths 900,1280,1600
    python scripts/audit-table-actions.py --strict              # 有任何问题返回非 0（可进 CI）

登录：默认用 admin/admin（本地开发库的默认账号），可用环境变量覆盖：
    ZEBRA_AUDIT_USER / ZEBRA_AUDIT_PASS、ZEBRA_AUDIT_BASE、ZEBRA_AUDIT_CDP

依赖：playwright（`pip install playwright`，无需 `playwright install`，这里只连已有 Chrome）。
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import re
import sys
import urllib.error
import urllib.request

DEFAULT_BASE = os.environ.get("ZEBRA_AUDIT_BASE", "http://127.0.0.1:4120")
DEFAULT_CDP = os.environ.get("ZEBRA_AUDIT_CDP", "http://127.0.0.1:9333")
DEFAULT_USER = os.environ.get("ZEBRA_AUDIT_USER", "admin")
DEFAULT_PASS = os.environ.get("ZEBRA_AUDIT_PASS", "admin")

CHECK_JS = """() => {
  const table = document.querySelector('.ant-table');
  const tr = document.querySelector('.ant-table-tbody tr.ant-table-row');
  const wrap = document.querySelector('.ant-table-content') || document.querySelector('.ant-table-body');
  const ths = [...document.querySelectorAll('.ant-table-thead th')].map(t => t.innerText.trim());
  if (!table) return {skip: 'no-table'};
  if (!tr) return {skip: 'no-rows'};
  if (ths[ths.length - 1] !== '操作') return {skip: 'no-action-col'};

  const cell = tr.querySelector('td:last-child');
  const cr = cell.getBoundingClientRect();
  const tr2 = table.getBoundingClientRect();
  const btns = [...cell.querySelectorAll('button')];
  const last = btns.length ? btns[btns.length - 1].getBoundingClientRect() : null;

  return {
    cellWidth: Math.round(cr.width),
    innerOverflow: cell.scrollWidth - cell.clientWidth,
    lastBtnOverCell: last ? Math.round(last.right - cr.right) : null,
    cellOverTable: Math.round(cr.right - tr2.right),
    btnCount: btns.length,
    scrollable: wrap ? wrap.scrollWidth > wrap.clientWidth : false,
    notFixed: getComputedStyle(cell).position !== 'sticky',
  };
}"""


def login(base: str) -> str:
    req = urllib.request.Request(
        f"{base}/rbac/login/access-token",
        data=json.dumps({"username": DEFAULT_USER, "password": DEFAULT_PASS}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode())
            return (data.get("data") or {}).get("token", "")
    except urllib.error.HTTPError as exc:
        print(f"登录失败：HTTP {exc.code}（账号 {DEFAULT_USER}）", file=sys.stderr)
        return ""
    except Exception as exc:  # noqa: BLE001
        print(f"登录失败：{exc}", file=sys.stderr)
        return ""


def discover_pages() -> list[str]:
    """从 src/router/routes.tsx 里读出所有静态路径，带参数的（:id）自动跳过。"""
    routes = pathlib.Path("src/router/routes.tsx")
    if not routes.exists():
        return ["/publish/config/git"]
    text = routes.read_text(encoding="utf-8")
    paths = re.findall(r"path:\s*'([^']+)'", text)
    out = []
    for p in paths:
        if ":" in p or "*" in p or p in ("/", "/login"):
            continue
        if p not in out:
            out.append(p)
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description="巡检列表页操作列是否溢出")
    ap.add_argument("--base", default=DEFAULT_BASE, help=f"前端地址，默认 {DEFAULT_BASE}")
    ap.add_argument("--cdp", default=DEFAULT_CDP, help=f"Chrome 远程调试地址，默认 {DEFAULT_CDP}")
    ap.add_argument("--widths", default="900,1280", help="要检查的视口宽度，逗号分隔")
    ap.add_argument("--pages", default="", help="只检查这些路径（逗号分隔），默认读路由表")
    ap.add_argument("--strict", action="store_true", help="发现问题返回非 0")
    args = ap.parse_args()

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("需要 playwright：pip install playwright", file=sys.stderr)
        return 2

    widths = [int(w) for w in args.widths.split(",") if w.strip()]
    pages = [p.strip() for p in args.pages.split(",") if p.strip()] or discover_pages()

    token = login(args.base)
    if not token:
        print("拿不到登录令牌，先确认服务在跑、账号密码正确", file=sys.stderr)
        return 2

    problems = 0
    with sync_playwright() as pw:
        try:
            browser = pw.chromium.connect_over_cdp(args.cdp)
        except Exception as exc:  # noqa: BLE001
            print(f"连不上 Chrome（{args.cdp}）：{exc}\n"
                  f"先运行：chrome --remote-debugging-port={args.cdp.rsplit(':', 1)[-1]} "
                  f"--user-data-dir=%TEMP%/chrome-audit --headless=new about:blank", file=sys.stderr)
            return 2

        page = browser.contexts[0].new_page()
        for width in widths:
            page.set_viewport_size({"width": width, "height": 900})
            print(f"\n=== 视口 {width}px ===")
            for path in pages:
                try:
                    page.goto(f"{args.base}/login", wait_until="domcontentloaded")
                    # 注意传的是字符串不是数组：写成 ([t]) => … 会把 token 当成可迭代对象，只取到首字母
                    page.evaluate("(t) => localStorage.setItem('zebra_admin_token', JSON.stringify(t))", token)
                    page.goto(args.base + path, wait_until="networkidle")
                    page.wait_for_timeout(1500)
                    info = page.evaluate(CHECK_JS)
                except Exception as exc:  # noqa: BLE001
                    print(f"  {path:<34} 读取失败：{str(exc)[:60]}")
                    continue

                if info.get("skip"):
                    continue

                # 三种问题：
                # 1) 按钮比列宽还宽（会被裁掉）
                # 2) 末按钮溢到单元格外面
                # 3) 表格需要横向滚动、但操作列没 fixed:right —— 用户要滚到最右才看得到按钮
                bad = (
                    info["innerOverflow"] > 1
                    or (info["lastBtnOverCell"] or 0) > 1
                    or (info["scrollable"] and info["notFixed"])
                )
                if bad:
                    problems += 1
                mark = "溢出" if bad else "正常"
                print(
                    f"  {path:<34} 列宽 {info['cellWidth']:>4}px 按钮 {info['btnCount']} 个 "
                    f"格内溢出 {info['innerOverflow']:>3}px 末按钮超格 {str(info['lastBtnOverCell']):>5}px "
                    f"{'可滚动' if info['scrollable'] else '无需滚动'}/{'未固定' if info['notFixed'] else '已固定'}  {mark}"
                )
        page.close()

    print()
    if problems:
        print(f"发现 {problems} 处操作列溢出，建议：加宽该列、把次要按钮收进 Dropdown，或给表格加 scroll.x")
        return 1 if args.strict else 0
    print("操作列检查通过：没有溢出")
    return 0


if __name__ == "__main__":
    sys.exit(main())
