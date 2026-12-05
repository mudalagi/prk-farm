"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { I } from "./icons";
import { Avatar } from "./avatar";
import { ThemeToggle } from "./theme-toggle";
import { formatInr } from "@/lib/format";
import { isWorkflowPath } from "@/lib/workflow";
import { useLogExpenseHref } from "@/components/use-active-group";

const LOCKED_HINT = "Finish or cancel this form to switch group";

type NavItem = {
  href: string;
  label: string;
  Icon: (p: { size?: number; stroke?: string }) => React.ReactElement;
  match?: (pathname: string) => boolean;
};

type Props = {
  tenantName: string;
  tenantMemberCount: number;
  userName: string;
  userId: string;
  userRoleLabel: string;
  totalYouOwe: number;
  totalOwedToYou: number;
  /** Which balance basis the totals use (matches the Balances toggle). */
  balanceBasisLabel?: string;
  isTenantAdmin: boolean;
  hasMultipleTenants: boolean;
};

export function Sidebar({
  tenantName,
  tenantMemberCount,
  userName,
  userId,
  userRoleLabel,
  totalYouOwe,
  totalOwedToYou,
  balanceBasisLabel = "Simplified",
  isTenantAdmin,
  hasMultipleTenants,
}: Props) {
  const pathname = usePathname() ?? "/";
  // Inside a group workflow, switching group is disabled (lib/workflow.ts).
  const locked = isWorkflowPath(pathname);
  const logExpenseHref = useLogExpenseHref();

  const items: NavItem[] = [
    { href: "/", label: "Overview", Icon: I.home, match: (p) => p === "/" },
    { href: "/balances", label: "Balances", Icon: I.scale, match: (p) => p.startsWith("/balances") },
    { href: "/groups", label: "Groups", Icon: I.users, match: (p) => p.startsWith("/groups") },
    { href: "/timeline", label: "Timeline", Icon: I.chart, match: (p) => p.startsWith("/timeline") },
    { href: "/reports", label: "Reports", Icon: I.receipt, match: (p) => p.startsWith("/reports") },
  ];

  return (
    <aside
      className="hidden md:flex md:flex-col"
      style={{
        width: 248,
        flexShrink: 0,
        minHeight: "100vh",
        borderRight: "1px solid var(--rule)",
        background: "var(--bg)",
        padding: "18px 14px",
        position: "sticky",
        top: 0,
        alignSelf: "flex-start",
        viewTransitionName: "site-nav",
      }}
    >
      {/* Tenant card — linked to /tenants only when there's a real choice. */}
      {(() => {
        const cardStyle: React.CSSProperties = {
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "8px 10px",
          borderRadius: 10,
          background: "var(--card)",
          border: "1px solid var(--rule)",
          textDecoration: "none",
          marginBottom: 20,
          color: "var(--ink)",
        };
        const inside = (
          <>
            <span
              aria-hidden
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                background: "var(--accent)",
                color: "var(--accent-ink)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <I.leaf size={14} />
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 500,
                  color: "var(--ink)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {tenantName}
              </span>
              <span style={{ display: "block", fontSize: 10, color: "var(--ink-3)", fontFamily: "var(--font-mono)" }}>
                {tenantMemberCount} {tenantMemberCount === 1 ? "member" : "members"}
              </span>
            </span>
            {hasMultipleTenants && <I.chevron size={14} stroke="var(--ink-3)" />}
          </>
        );
        return hasMultipleTenants && !locked ? (
          <Link href="/tenants" style={cardStyle}>
            {inside}
          </Link>
        ) : (
          <div style={cardStyle}>{inside}</div>
        );
      })()}

      {/* Nav */}
      <nav style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {items.map((it) => {
          const active = it.match ? it.match(pathname) : pathname === it.href;
          if (locked && it.href === "/groups") {
            return (
              <span
                key={it.href}
                aria-disabled="true"
                title={LOCKED_HINT}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 10px",
                  borderRadius: 8,
                  color: "var(--ink-4)",
                  fontSize: 13,
                  cursor: "not-allowed",
                }}
              >
                <it.Icon size={16} stroke="currentColor" />
                <span style={{ flex: 1 }}>{it.label}</span>
              </span>
            );
          }
          return (
            <Link
              key={it.href}
              href={it.href}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 10px",
                borderRadius: 8,
                textDecoration: "none",
                background: active ? "var(--card)" : "transparent",
                color: active ? "var(--ink)" : "var(--ink-2)",
                fontSize: 13,
                fontWeight: active ? 500 : 400,
                boxShadow: active ? "0 1px 2px rgba(0,0,0,0.04), 0 0 0 1px var(--rule)" : "none",
                transition: "background 0.15s, color 0.15s",
              }}
            >
              <it.Icon size={16} stroke={active ? "var(--accent)" : "currentColor"} />
              <span style={{ flex: 1 }}>{it.label}</span>
            </Link>
          );
        })}

        {/* Log expense — inline accent action, not a destination. Hidden
            inside a workflow (you're already in a group's form). */}
        <div style={{ height: 6 }} />
        {!locked && <Link
          href={logExpenseHref}
          className="log-expense-nav"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "9px 10px",
            borderRadius: 8,
            textDecoration: "none",
            background: "color-mix(in oklch, var(--accent) 10%, transparent)",
            color: "var(--accent)",
            fontSize: 13,
            fontWeight: 500,
            transition: "background 0.15s",
          }}
        >
          <I.plus size={16} />
          <span>Log expense</span>
        </Link>}
        <style>{`.log-expense-nav:hover { background: color-mix(in oklch, var(--accent) 18%, transparent) !important; }`}</style>
      </nav>

      <div style={{ flex: 1 }} />

      {/* Summary card */}
      <div
        style={{
          padding: 14,
          borderRadius: 12,
          background: "var(--card)",
          border: "1px solid var(--rule)",
          marginBottom: 10,
        }}
      >
        <div
          className="eyebrow"
          style={{ marginBottom: 10, display: "flex", justifyContent: "space-between", gap: 8 }}
        >
          <span>Your position</span>
          <Link
            href="/balances"
            title={`${balanceBasisLabel} balances, as on the Balances page`}
            style={{ color: "inherit", textDecoration: "none" }}
          >
            {balanceBasisLabel}
          </Link>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Owed to you</span>
          <span className="mono tnum" style={{ fontSize: 12, fontWeight: 500, color: "var(--pos)" }}>
            {formatInr(totalOwedToYou)}
          </span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, color: "var(--ink-3)" }}>You owe</span>
          <span className="mono tnum" style={{ fontSize: 12, fontWeight: 500, color: "var(--neg)" }}>
            {formatInr(totalYouOwe)}
          </span>
        </div>
      </div>

      {/* Me */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 4px" }}>
        <Avatar name={userName} id={userId} size={28} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 500,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              color: "var(--ink)",
            }}
          >
            {userName}
          </div>
          <div style={{ fontSize: 10, color: "var(--ink-3)", fontFamily: "var(--font-mono)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            {userRoleLabel}
          </div>
        </div>
        <ThemeToggle compact />
      </div>

      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
        {isTenantAdmin && (
          <Link
            href="/admin"
            className="admin-panel-btn"
            style={{
              flex: 1,
              height: 34,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              borderRadius: 8,
              border: "1px solid var(--rule)",
              background: pathname.startsWith("/admin") ? "var(--card)" : "transparent",
              color: pathname.startsWith("/admin") ? "var(--accent)" : "var(--ink-3)",
              fontSize: 12,
              fontWeight: 500,
              textDecoration: "none",
              transition: "background 0.15s, color 0.15s",
            }}
          >
            <I.settings size={13} />
            Admin
          </Link>
        )}
        <form action="/auth/signout" method="post" style={{ flex: 1 }}>
          <button
            type="submit"
            className="btn btn-ghost"
            style={{ width: "100%", height: 34, fontSize: 12, fontWeight: 500, color: "var(--ink-3)" }}
          >
            Sign out
          </button>
        </form>
      </div>
      <style>{`.admin-panel-btn:hover { background: var(--card) !important; color: var(--ink) !important; }`}</style>
    </aside>
  );
}
