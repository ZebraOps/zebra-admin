#!/usr/bin/env python
"""把菜单结构同步进 zebra_rbac.menus（幂等）。

为什么要有脚本：前端 staticMenus 只给超级管理员兜底，普通用户走的是数据库菜单树。
菜单重排只改前端等于白改——用户看到的还是旧结构。

用法（本机）：
    python scripts/sync-menus.py
    DSN=postgresql://zebra:xxx@127.0.0.1:15432/zebra_rbac python scripts/sync-menus.py
"""
from __future__ import annotations

import os
import sys

import psycopg2

DSN = os.getenv("DSN", "postgresql://zebra:local-dev-only-2026@127.0.0.1:15432/zebra_rbac")

# (menu_key, 名称, path, icon, parent_key, order)
# 结构与前端 src/router/menus.ts 一致：7 组，告警与响应一条流水线按使用顺序排。
SPEC: list[tuple[str, str, str, str, str | None, int]] = [
    # 总览是**目录**（path=None）：它自己不是页面，下面挂「首页 / 收藏夹」。
    # 之前它带着 path="/home" 当叶子，前端却是两级，于是收藏夹要打 FRONTEND_ONLY_KEYS 补丁。
    ("overview", "总览", None, "mdi:monitor-dashboard", None, 1),
    ("home", "首页", "/home", "mdi:monitor-dashboard", "overview", 1),
    ("favorites", "收藏夹", "/favorites", "mdi:star-outline", "overview", 2),
    # 组节点的 path 只作占位：不能等于任何一个子节点的 path，否则 RBAC 拼树会成环。
    ("alert_ops", "告警处置", "/alerting", "mdi:bullhorn-outline", None, 2),
    ("alert", "告警中心", "/alerts", "mdi:bell-alert-outline", "alert_ops", 1),
    ("playbooks", "处置预案", "/playbooks", "mdi:lightning-bolt-outline", "alert_ops", 2),
    ("jobs", "任务调度", "/jobs", "mdi:clock-time-eight-outline", "alert_ops", 3),
    ("mappings", "接入映射", "/mappings", "mdi:table-arrow-down", "alert_ops", 4),
    ("notification", "通知路由", "/notification", "mdi:send-outline", "alert_ops", 5),

    ("agent", "智能运维", "/agent", "mdi:robot-outline", None, 3),
    ("agent_console", "事件中心", "/agent/console", "mdi:timeline-clock-outline", "agent", 1),
    ("agent_approvals", "审批中心", "/agent/approvals", "mdi:clipboard-check-outline", "agent", 2),
    ("agent_topology", "系统架构", "/agent/topology", "mdi:transit-connection-variant", "agent", 3),
    ("agent_capabilities", "能力管理", "/agent/capabilities", "mdi:puzzle-outline", "agent", 4),
    ("agent_models", "模型配置", "/agent/models", "mdi:robot-outline", "agent", 5),
    ("agent_memory", "记忆管理", "/agent/memory", "mdi:brain", "agent", 6),
    ("agent_mcp", "MCP 服务器", "/agent/mcp", "mdi:server-network", "agent", 7),

    ("knowledge", "知识库", "/knowledge", "mdi:book-open-page-variant", None, 4),
    ("knowledge_search", "知识检索", "/knowledge/search", "mdi:magnify", "knowledge", 1),
    ("knowledge_documents", "文档管理", "/knowledge/documents", "mdi:file-document-multiple", "knowledge", 2),
    ("knowledge_collections", "集合管理", "/knowledge/collections", "mdi:database", "knowledge", 3),

    ("publish", "发布中心", "/publish", "ic:baseline-rocket-launch", None, 5),
    ("publish_tasks", "发布任务", "/publish/tasks", "mdi:rocket-launch", "publish", 1),
    ("publish_projects", "项目管理", "/publish/projects", "mdi:source-repository", "publish", 2),
    ("publish_config_env", "环境配置", "/publish/config/env", "mdi:environment", "publish", 3),
    ("publish_templates", "发布模板", "/publish/templates", "ic:baseline-dashboard-customize", "publish", 4),
    ("publish_templates_build", "构建模板", "/publish/templates/build", "ic:baseline-playlist-add-check", "publish_templates", 1),
    ("publish_templates_deployment", "部署模板", "/publish/templates/deployment", "carbon:deployment-policy", "publish_templates", 2),
    ("publish_params_build", "构建参数", "/publish/templates/params/build", "mdi:tune-variant", "publish_templates", 3),
    ("publish_params_deployment", "部署参数", "/publish/templates/params/deployment", "mdi:tune", "publish_templates", 4),

    ("infra", "基础设施", "/infra", "carbon:data-center", None, 6),
    ("publish_container_k8s", "容器集群", "/infra/k8s", "mdi:kubernetes", "infra", 1),
    ("publish_container_linux", "主机管理", "/infra/linux", "mdi:linux", "infra", 2),
    ("publish_config_git", "代码仓库", "/infra/git", "mdi:git", "infra", 3),
    ("publish_config_registry", "镜像仓库", "/infra/registry", "carbon:container-registry", "infra", 4),
    ("publish_config_vendor", "云厂商", "/infra/vendor", "ic:baseline-cloud-sync", "infra", 5),
    ("publish_config_language", "语言环境", "/infra/language", "mdi:code-tags", "infra", 6),
    ("infra_audit", "操作审计", "/infra/audit", "mdi:shield-search", "infra", 7),

    # 注意：分组节点不能和子节点共用 path。/org 属于「组织管理」，这里用 /platform 占位。
    # 共用过一次，结果 platform 复用了 org 那一行，最后 org 成了自己的父节点 → RBAC 拼菜单树无限递归。
    ("platform", "平台管理", "/platform", "mdi:cog-outline", None, 7),
    ("org", "组织管理", "/org", "mdi:account-group-outline", "platform", 1),
    ("org_users", "用户管理", "/org/users", "mdi:account-cog", "org", 1),
    ("org_dept", "部门管理", "/org/dept", "mdi:office-building-cog", "org", 2),
    ("org_positions", "职务管理", "/org/positions", "ic:sharp-switch-account", "org", 3),
    ("org_job", "岗位管理", "/org/job", "ic:baseline-emoji-food-beverage", "org", 4),
    ("permission", "菜单权限", "/permission", "ic:baseline-lock-person", "platform", 2),
    ("permission_author", "角色授权", "/permission/author", "ri:shield-user-fill", "permission", 1),
    ("permission_roles", "角色管理", "/permission/roles", "ph:user-switch-fill", "permission", 2),
    ("permission_functions", "功能管理", "/permission/functions", "mdi:function", "permission", 3),
    ("permission_menus", "菜单管理", "/permission/menus", "mdi:card-bulleted", "permission", 4),
    ("permission_groups", "分组管理", "/permission/groups", "ic:sharp-category", "permission", 5),
    ("permission_component", "组件管理", "/permission/component", "mdi:puzzle-edit", "permission", 6),
    ("gateway", "网关配置", "/gateway", "mdi:api", "platform", 3),
    ("gateway_routes", "路由管理", "/gateway/routes", "mdi:routes", "gateway", 1),
    ("gateway_whitelist", "白名单", "/gateway/whitelist", "mdi:format-list-checks", "gateway", 2),
    ("governance", "平台治理", "/governance", "mdi:shield-check-outline", "platform", 4),
    ("governance_logs", "请求日志", "/governance/logs", "mdi:format-list-bulleted", "governance", 1),
    ("governance_audit_replay", "审计回放", "/governance/audit-replay", "mdi:history", "governance", 2),
    ("governance_settings", "治理配置", "/governance/settings", "mdi:cog-outline", "governance", 3),
    ("system", "平台设置", "/settings", "mdi:cog", "platform", 5),
]


# 角色可见性：菜单重排后，role_menus 里挂的还是旧 menu_id，必须一起重建。
#   角色 4（基础设施高危）：全部
#   角色 3（基础设施运维）：除权限/网关/平台设置外的全部
#   角色 2（基础设施只读）：只看不配——总览、告警响应、智能运维、知识库、发布与基础设施的查看页
READONLY_ALLOW = [
    "/home", "/favorites", "/alerts", "/playbooks", "/jobs", "/mappings",
    "/agent", "/agent/console", "/agent/approvals", "/agent/topology",
    "/knowledge", "/knowledge/search", "/knowledge/documents", "/knowledge/collections",
    "/publish", "/publish/tasks", "/publish/projects", "/publish/config/env",
    "/publish/templates", "/publish/templates/build", "/publish/templates/deployment",
    "/publish/templates/params/build", "/publish/templates/params/deployment",
    "/infra", "/infra/k8s", "/infra/linux", "/infra/git", "/infra/registry",
    "/infra/vendor", "/infra/language", "/infra/audit",
    "/governance", "/governance/logs", "/governance/audit-replay",
]
OPS_EXCLUDE = ["/permission", "/permission/author", "/permission/roles", "/permission/functions",
               "/permission/menus", "/permission/groups", "/permission/component",
               "/gateway", "/gateway/routes", "/gateway/whitelist", "/settings"]


def sync_grants(cur) -> tuple[int, int, int]:
    cur.execute("SELECT menu_id, path, parent_id FROM menus WHERE status='0'")
    rows = cur.fetchall()
    parent_of = {i: pid for i, _, pid in rows}
    all_ids = [i for i, _, _ in rows]
    ops_ids = [i for i, p, _ in rows if p not in OPS_EXCLUDE]

    # 白名单命中的叶子，必须连它的祖先目录一起授权。
    # 目录本身没有 path，只按 path 过滤时「总览」这类分组会缺席，
    # 子菜单就挂在一个用户看不见的父节点下（侧栏直接不渲染）。
    ro: set[int] = set()
    for mid, p, _ in rows:
        if p in READONLY_ALLOW:
            node: int | None = mid
            while node is not None:
                ro.add(node)
                node = parent_of.get(node)
    ro_ids = [i for i, _, _ in rows if i in ro]

    def replace(role_id: int, ids: list[int]) -> int:
        cur.execute("DELETE FROM role_menus WHERE role_id=%s", (role_id,))
        for mid in ids:
            cur.execute(
                "INSERT INTO role_menus (role_id, menu_id, ctime, utime) VALUES (%s, %s, now(), now())",
                (role_id, mid),
            )
        return len(ids)

    return replace(4, all_ids), replace(3, ops_ids), replace(2, ro_ids)


def main() -> int:
    paths = [p for _, _, p, _, _, _ in SPEC if p]
    dup = {p for p in paths if paths.count(p) > 1}
    if dup:
        print(f"SPEC 里 path 重复（菜单树会成环）：{sorted(dup)}", file=sys.stderr)
        return 2

    conn = psycopg2.connect(DSN)
    conn.autocommit = False
    ids: dict[str, int] = {}
    created = updated = 0
    try:
        with conn.cursor() as cur:
            for key, name, path, icon, parent, order in SPEC:
                # 先按 key 找，再按 path 找：老数据里 /home 的 key 是 'home'，
                # 重排后改成 'overview'，同一个 path 必须复用同一行（path 有唯一约束）。
                cur.execute("SELECT menu_id, menu_key FROM menus WHERE menu_key=%s", (key,))
                row = cur.fetchone()
                if not row:
                    cur.execute("SELECT menu_id, menu_key FROM menus WHERE path=%s", (path,))
                    row = cur.fetchone()
                if not row:
                    # 再按名称复用：老数据里 key/path 不一致但语义是同一个菜单（如 publish_project），
                    # 复用它而不是新建，既保住 RBAC 里挂在该 menu_id 上的授权，也避免重名冲突。
                    cur.execute("SELECT menu_id, menu_key FROM menus WHERE menu_name=%s", (name,))
                    row = cur.fetchone()
                parent_id = ids.get(parent) if parent else None
                if row:
                    menu_id = row[0]
                    # menu_name 有唯一约束：老数据里可能有别的行占着这个名字，
                    # 先给占用者改名（加「·旧」），而不是放弃同步或删数据。
                    cur.execute(
                        "SELECT menu_id FROM menus WHERE menu_name=%s AND menu_id<>%s", (name, menu_id)
                    )
                    clash = cur.fetchone()
                    if clash:
                        cur.execute(
                            "UPDATE menus SET menu_name=%s, status='9', utime=now() WHERE menu_id=%s",
                            (f"{name}·旧", clash[0]),
                        )
                    cur.execute(
                        """UPDATE menus SET menu_name=%s, menu_key=%s, path=%s, icon=%s, parent_id=%s,
                                  order_num=%s, status='0', utime=now()
                           WHERE menu_id=%s""",
                        (name, key, path, icon, parent_id, order, menu_id),
                    )
                    updated += 1
                else:
                    cur.execute(
                        """INSERT INTO menus (menu_name, path, menu_key, icon, parent_id, order_num, status, ctime, utime)
                           VALUES (%s, %s, %s, %s, %s, %s, '0', now(), now())
                           RETURNING menu_id""",
                        (name, path, key, icon, parent_id, order),
                    )
                    menu_id = cur.fetchone()[0]
                    created += 1
                ids[key] = menu_id
            g4, g3, g2 = sync_grants(cur)
        conn.commit()
    except Exception as exc:  # noqa: BLE001
        conn.rollback()
        print(f"失败，已回滚：{exc}", file=sys.stderr)
        return 1
    finally:
        conn.close()

    # 已废弃的旧菜单：应用管理（应用现在进项目详情里管，不再单独占菜单）
    try:
        conn = psycopg2.connect(DSN)
        with conn, conn.cursor() as cur:
            cur.execute("UPDATE menus SET status='9', utime=now() WHERE path='/publish/applications'")
            if cur.rowcount:
                print(f"已停用旧菜单：应用管理（{cur.rowcount} 行）")
        conn.close()
    except Exception as exc:  # noqa: BLE001
        print(f"停用旧菜单失败（忽略）：{exc}", file=sys.stderr)

    print(f"完成：新建 {created}，更新 {updated}，共 {len(SPEC)} 个菜单")
    print(f"角色可见性已重建：角色4 {g4} 项 / 角色3 {g3} 项 / 角色2 {g2} 项")
    print("提示：网关权限缓存 300s，改完菜单如页面未刷新，等 5 分钟或重启网关。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
