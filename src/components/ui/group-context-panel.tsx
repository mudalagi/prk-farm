"use client";

import Link from "next/link";
import { I } from "./icons";
import type { GroupSummary } from "@/components/use-active-group";

type Props = {
  group: GroupSummary | null;
  pathname: string;
  isTenantAdmin: boolean;
  /** Inside a group workflow: switching group is disabled (item 9). */
  locked: boolean;
};

const LOCKED_HINT = "Finish or cancel this form to switch group";

// Sidebar "In group" panel: which group you're working in, and the actions
// that apply to it. Everything here acts on this group only.
export function GroupContextPanel({ group, pathname, isTenantAdmin, locked }: Props) {
  if (!group) {
    return (
      <section aria-label="Current group" style={panel}>
        <div className="eyebrow" style={{ marginBottom: 6 }}>
          In group
        </div>
        <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--ink-3)" }}>No group selected.</p>
        <Link href="/groups" className="log-expense-nav" style={accentRow}>
          <I.users size={15} />
          <span>Choose a group</span>
        </Link>
      </section>
    );
  }

  const base = `/groups/${group.id}`;
  const links: { href: string; label: string; Icon: (p: { size?: number }) => React.ReactElement; active: boolean; accent?: boolean }[] = [
    { href: base, label: "Expenses", Icon: I.receipt, active: pathname === base },
    // Hidden while a workflow form is open (item 9): you're already in one.
    ...(locked
      ? []
      : [
          { href: `${base}/expenses/new`, label: "Log expense", Icon: I.plus, active: false, accent: true },
          { href: `${base}/activities/new`, label: "Log activity", Icon: I.leaf, active: false },
        ]),
    { href: `${base}/settle`, label: "Settle up", Icon: I.scale, active: pathname === `${base}/settle` },
    ...(isTenantAdmin
      ? [
          { href: `${base}/members`, label: "Members & ownership", Icon: I.users, active: pathname === `${base}/members` },
          { href: `${base}/edit`, label: "Group settings", Icon: I.edit, active: pathname === `${base}/edit` },
        ]
      : []),
  ];

  return (
    <section aria-label={`Current group: ${group.name}`} style={panel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
        <span className="eyebrow">In group</span>
        {locked ? (
          <span className="eyebrow" aria-disabled="true" title={LOCKED_HINT} style={{ opacity: 0.5 }}>
            Switch
          </span>
        ) : (
          <Link href="/groups" className="eyebrow" style={{ color: "var(--accent)", textDecoration: "none" }}>
            Switch
          </Link>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, minWidth: 0 }}>
        <span
          aria-hidden
          style={{
            width: 24,
            height: 24,
            borderRadius: 7,
            flexShrink: 0,
            background: "color-mix(in oklch, var(--accent) 16%, transparent)",
            color: "var(--accent)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <I.users size={13} />
        </span>
        <span style={{ minWidth: 0 }}>
          <span
            className="serif"
            style={{ display: "block", fontSize: 17, lineHeight: 1.15, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            {group.name}
          </span>
          <span style={{ display: "block", fontSize: 11, color: "var(--ink-3)", fontFamily: "var(--font-mono)" }}>
            {group.memberCount} {group.memberCount === 1 ? "member" : "members"}
          </span>
        </span>
      </div>
      <nav aria-label={`${group.name} actions`} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={l.active ? "page" : undefined}
            className={l.accent ? "log-expense-nav" : undefined}
            style={l.accent ? accentRow : { ...row, ...(l.active ? activeRow : null) }}
          >
            <l.Icon size={15} />
            <span>{l.label}</span>
          </Link>
        ))}
      </nav>
    </section>
  );
}

const panel: React.CSSProperties = {
  marginTop: 14,
  padding: 12,
  borderRadius: 12,
  border: "1px solid color-mix(in oklch, var(--accent) 35%, var(--rule))",
  background: "color-mix(in oklch, var(--accent) 5%, var(--card))",
};
const row: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "7px 8px",
  borderRadius: 8,
  textDecoration: "none",
  color: "var(--ink-2)",
  fontSize: 13,
};
const activeRow: React.CSSProperties = {
  background: "var(--card)",
  color: "var(--ink)",
  fontWeight: 500,
  boxShadow: "0 0 0 1px var(--rule)",
};
const accentRow: React.CSSProperties = {
  ...row,
  background: "color-mix(in oklch, var(--accent) 12%, transparent)",
  color: "var(--accent)",
  fontWeight: 500,
};
