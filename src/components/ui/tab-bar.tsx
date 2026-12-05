"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { I } from "./icons";
import { isWorkflowPath } from "@/lib/workflow";
import { useLogExpenseHref } from "@/components/use-active-group";

type Tab = {
  href: string;
  label: string;
  Icon: (p: { size?: number }) => React.ReactElement;
  match: (pathname: string) => boolean;
};

const tabs: Tab[] = [
  { href: "/", label: "Home", Icon: I.home, match: (p) => p === "/" },
  { href: "/groups", label: "Groups", Icon: I.users, match: (p) => p.startsWith("/groups") },
  { href: "/balances", label: "Balances", Icon: I.scale, match: (p) => p.startsWith("/balances") },
  { href: "/profile", label: "You", Icon: I.user, match: (p) => p.startsWith("/profile") || p.startsWith("/admin") || p.startsWith("/tenants") },
];

const tabStyle: React.CSSProperties = {
  flex: 1,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 3,
  padding: "8px 0",
  textDecoration: "none",
  transition: "color 0.2s",
};

export function TabBar() {
  const pathname = usePathname() ?? "/";
  // Inside a group workflow, switching group is disabled (lib/workflow.ts).
  const locked = isWorkflowPath(pathname);
  const logExpenseHref = useLogExpenseHref();

  return (
    <nav
      className="flex md:hidden"
      aria-label="Primary"
      style={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 30,
        padding: "8px 8px calc(env(safe-area-inset-bottom, 0px) + 12px)",
        background: "color-mix(in oklch, var(--card) 88%, transparent)",
        backdropFilter: "blur(20px)",
        WebkitBackdropFilter: "blur(20px)",
        borderTop: "1px solid var(--rule)",
        justifyContent: "space-around",
        alignItems: "flex-end",
      }}
    >
      <NavTab tab={tabs[0]} pathname={pathname} />
      <NavTab tab={tabs[1]} pathname={pathname} disabled={locked} />
      <LogExpenseTab locked={locked} href={logExpenseHref} />
      <NavTab tab={tabs[2]} pathname={pathname} />
      <NavTab tab={tabs[3]} pathname={pathname} />
    </nav>
  );
}

function NavTab({ tab, pathname, disabled = false }: { tab: Tab; pathname: string; disabled?: boolean }) {
  const active = tab.match(pathname);
  if (disabled) {
    return (
      <span
        aria-disabled="true"
        title="Finish or cancel this form to switch group"
        style={{ ...tabStyle, color: "var(--ink-4)", opacity: 0.5 }}
      >
        <tab.Icon size={20} />
        <span style={{ fontSize: 11, fontWeight: 500 }}>{tab.label}</span>
      </span>
    );
  }
  return (
    <Link
      href={tab.href}
      aria-current={active ? "page" : undefined}
      style={{ ...tabStyle, color: active ? "var(--ink)" : "var(--ink-4)" }}
    >
      <tab.Icon size={20} />
      <span style={{ fontSize: 11, fontWeight: 500 }}>{tab.label}</span>
    </Link>
  );
}

// Centre "+" button: Log expense for the active group, or the group picker
// when there's none (item 10). Disabled inside a workflow, where you're
// already in a group's form (item 9).
function LogExpenseTab({ locked, href }: { locked: boolean; href: string }) {
  const circle: React.CSSProperties = {
    width: 46,
    height: 46,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "var(--accent)",
    color: "var(--accent-ink)",
    boxShadow: "0 6px 18px color-mix(in oklch, var(--accent) 35%, transparent)",
    marginTop: -14,
  };
  const wrap: React.CSSProperties = { ...tabStyle, padding: "0 0 4px", color: "var(--ink)" };
  const inner = (
    <>
      <span style={circle}>
        <I.plus size={20} />
      </span>
      <span style={{ fontSize: 11, fontWeight: 500 }} aria-hidden>
        Log
      </span>
    </>
  );
  if (locked) {
    return (
      <span aria-disabled="true" aria-label="Log expense" title="Finish or cancel this form first" style={{ ...wrap, opacity: 0.4 }}>
        {inner}
      </span>
    );
  }
  return (
    <Link href={href} aria-label="Log expense" style={wrap}>
      {inner}
    </Link>
  );
}
