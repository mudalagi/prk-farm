"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { I } from "./icons";
import { ThemeToggle } from "./theme-toggle";
import { isWorkflowPath } from "@/lib/workflow";
import { useCurrentGroup, type GroupSummary } from "@/components/use-active-group";

type Props = {
  tenantName: string;
  /** The tenant's groups (to name the current group). */
  groups?: GroupSummary[];
};

const tenantStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  textDecoration: "none",
  color: "var(--ink)",
  minWidth: 0,
};

export function MobileTopBar({ tenantName, groups = [] }: Props) {
  const pathname = usePathname() ?? "/";
  // Inside a group workflow the tenant switcher is disabled (lib/workflow.ts).
  const locked = isWorkflowPath(pathname);
  const group = useCurrentGroup(groups, pathname);

  const inside = (
    <>
      <span
        aria-hidden
        style={{
          width: 26,
          height: 26,
          borderRadius: 8,
          background: "var(--accent)",
          color: "var(--accent-ink)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <I.leaf size={13} />
      </span>
      <span
        style={{
          fontSize: 14,
          fontWeight: 500,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {tenantName}
      </span>
      {!locked && <I.chevronD size={14} stroke="var(--ink-3)" />}
    </>
  );

  return (
    <header
      className="flex md:hidden"
      style={{
        alignItems: "center",
        justifyContent: "space-between",
        padding: "14px 16px",
        borderBottom: "1px solid var(--rule)",
        background: "var(--bg)",
        position: "sticky",
        // Stick just below the notch / status bar (0 on devices without one).
        top: "env(safe-area-inset-top, 0px)",
        zIndex: 20,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
        {locked ? (
          <span aria-disabled="true" title="Finish or cancel this form to switch tenant" style={tenantStyle}>
            {inside}
          </span>
        ) : (
          <Link href="/tenants" style={tenantStyle}>
            {inside}
          </Link>
        )}
        {group && (
          <>
            <span aria-hidden style={{ color: "var(--ink-4)" }}>›</span>
            <Link
              href={`/groups/${group.id}`}
              aria-label={`Current group: ${group.name}`}
              style={{
                fontSize: 14,
                fontWeight: 500,
                color: "var(--accent)",
                textDecoration: "none",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {group.name}
            </Link>
          </>
        )}
      </div>
      <ThemeToggle compact />
    </header>
  );
}
