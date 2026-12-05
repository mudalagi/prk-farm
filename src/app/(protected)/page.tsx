import { requireUserAndTenant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { ViewTransition } from "react";
import { AnimatedInr } from "@/components/ui/animated-inr";
import { MiniStat } from "@/components/ui/mini-stat";
import { SectionHeader } from "@/components/ui/section-header";
import { GroupCard, type GroupCardMember } from "@/components/ui/group-card";
import { ExpenseRow } from "@/components/ui/expense-row";
import { ReportsCtaCard } from "@/components/ui/reports-cta-card";
import { NotificationsButton } from "@/components/notifications-button";
import { I } from "@/components/ui/icons";
import { firstName, formatInr } from "@/lib/format";
import { spendByGroup, spendRows } from "@/lib/spend";
import { displayRupees } from "@/lib/money";
import { payerLabel } from "@/lib/payers";
import { getMyBalanceSummary } from "@/lib/balance-summary-server";
import { BalanceBasisToggle } from "@/components/balance-basis-toggle";
import { byLatestActivity, latestActivityByGroup } from "@/lib/group-activity";
import { hourInTimeZone, lastNDays } from "@/lib/timezone";
import { getViewerTimeZone } from "@/lib/timezone-server";
import { cookies } from "next/headers";
import { ACTIVE_GROUP_COOKIE, logExpenseHref } from "@/lib/workflow";
import { expenseHref } from "@/lib/expense-links";
import { displayDescription, settlementNames } from "@/lib/settlement-label";

// Per-day spend for the 7-day window (oldest → today) in the viewer's zone.
// Expense dates are calendar dates, so compare them as YYYY-MM-DD strings.
function weekBuckets(
  rows: { date: string; amount: number }[],
  window: { start: string; end: string },
): { total: number; spark: number[] } {
  const days: number[] = new Array(7).fill(0);
  let total = 0;
  for (const r of rows) {
    if (r.date < window.start || r.date > window.end) continue;
    const offset = Math.round((Date.parse(r.date) - Date.parse(window.start)) / 86_400_000);
    if (offset < 0 || offset > 6) continue;
    const amt = Number(r.amount) || 0;
    days[offset] += amt;
    total += amt;
  }
  return { total, spark: days };
}

type BalanceRow = { group_id: string; creditor_id: string; debtor_id: string; net_amount: number };

function greet(tz: string) {
  const h = hourInTimeZone(tz);
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function formatDateHeader(d: Date, tz: string) {
  const weekday = d.toLocaleDateString("en-IN", { weekday: "short", timeZone: tz });
  const day = d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: tz });
  return `${weekday} · ${day}`;
}

export default async function DashboardPage() {
  const { user, tenantId } = await requireUserAndTenant();

  const supabase = await createClient();
  // "Last 7 days" in the viewer's time zone, today inclusive.
  const tz = await getViewerTimeZone();
  const last7 = lastNDays(tz, 7);

  const [summary, profileRes, tenantRes, groupsRes, pendingInvitesRes] = await Promise.all([
    // Same basis as the sidebar and the Balances page (lib/balance-summary).
    getMyBalanceSummary(tenantId, user.id),
    supabase.from("profiles").select("display_name").eq("id", user.id).single(),
    supabase.from("tenants").select("name").eq("id", tenantId).single(),
    supabase
      .from("groups")
      .select("id, name, created_at, updated_at, group_members(user_id, profiles(id, display_name))")
      .eq("tenant_id", tenantId)
      .order("updated_at", { ascending: false }),
    // RLS policy on tenant_invites lets the invitee see their own pending
    // invites even before they're a member. Filter tenants to the ones they
    // aren't already in below.
    supabase
      .from("tenant_invites")
      .select("id, token, tenant_id, role, expires_at, tenants(name)")
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString()),
  ]);

  const totalYouOwe = summary.youOwe;
  const totalOwedToYou = summary.owedToYou;
  // Net as shown = shown owed − shown owe, so the three figures on screen add
  // up (₹20,810 − ₹5,125 = ₹15,685). Each is rounded from exact paise.
  const net = displayRupees(summary.owedPaise) - displayRupees(summary.owePaise);
  const profile = profileRes.data;
  const tenant = tenantRes.data;
  type GroupRow = {
    id: string;
    name: string;
    created_at: string;
    updated_at: string;
    group_members: { user_id: string; profiles: { id: string; display_name: string } | null }[] | null;
  };
  const groups: GroupRow[] = (groupsRes.data ?? []) as unknown as GroupRow[];
  const groupIds = groups.map((g) => g.id);

  // Recent expenses + per-group totals/expense count + per-group my balance.
  const [expensesRes, balancesRes, groupTotalsRes] = groupIds.length
    ? await Promise.all([
        supabase
          .from("expenses")
          .select("id, group_id, description, amount, date, paid_by, is_settlement, profiles!expenses_paid_by_fkey(display_name), expense_payers(user_id), groups!inner(name)")
          .in("group_id", groupIds)
          .gte("date", last7.start)
          .lte("date", last7.end)
          .order("date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(6),
        supabase.from("group_balances").select("*").in("group_id", groupIds),
        supabase.from("expenses").select("group_id, amount, date, is_settlement, created_at, updated_at").in("group_id", groupIds),
      ])
    : [
        { data: [] as unknown[] },
        { data: [] as BalanceRow[] },
        {
          data: [] as {
            group_id: string;
            amount: number;
            date: string;
            is_settlement: boolean | null;
            created_at: string;
            updated_at: string;
          }[],
        },
      ];

  type ExpenseRowRaw = {
    id: string;
    group_id: string;
    description: string;
    amount: number;
    date: string;
    paid_by: string;
    is_settlement: boolean | null;
    profiles: { display_name: string } | null;
    expense_payers: { user_id: string }[] | null;
    groups: { name: string } | null;
  };
  const recentExpenses = (expensesRes.data ?? []) as ExpenseRowRaw[];
  const balances = (balancesRes.data ?? []) as BalanceRow[];
  const groupExpenseTotals = (groupTotalsRes.data ?? []) as {
    group_id: string;
    amount: number;
    date: string;
    is_settlement: boolean | null;
    created_at: string;
    updated_at: string;
  }[];
  // Settlements are transfers, not spend (see lib/spend.ts).
  const week = weekBuckets(spendRows(groupExpenseTotals), last7);
  const totalsByGroup = spendByGroup(groupExpenseTotals);
  // "Updated" = latest expense / settlement / edit, not just the group row.
  const activityByGroup = latestActivityByGroup(groups, groupExpenseTotals);
  const groupsByActivity = byLatestActivity(groups, activityByGroup);

  // Settlement rows store member ids; show names instead (lib/settlement-label).
  const knownNames = new Map<string, string>();
  for (const g of groups) {
    for (const m of g.group_members ?? []) if (m.profiles) knownNames.set(m.profiles.id, m.profiles.display_name);
  }
  const names = await settlementNames(supabase, recentExpenses, knownNames);

  const myBalanceByGroup = new Map<string, number>();
  for (const b of balances) {
    if (b.creditor_id !== user.id && b.debtor_id !== user.id) continue;
    const cur = myBalanceByGroup.get(b.group_id) ?? 0;
    const delta = b.creditor_id === user.id ? Number(b.net_amount) : -Number(b.net_amount);
    myBalanceByGroup.set(b.group_id, cur + delta);
  }

  const greeting = greet(tz);
  const first = firstName(profile?.display_name);
  const today = formatDateHeader(new Date(), tz);
  const showDesktopLogExpense = groups.length > 0;
  // Log expense opens the active group's form, or the group picker (item 10).
  const activeGroupId = (await cookies()).get(ACTIVE_GROUP_COOKIE)?.value;
  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? null;
  const logExpenseTarget = logExpenseHref(activeGroup?.id ?? null);

  // Surface tenant invites the user hasn't accepted yet. Skip any for the
  // active tenant (they're already in it) — the pending-invite unique index
  // and the acceptance handler already ensure the membership side is clean,
  // but filtering here keeps the banner from being noisy.
  type PendingInvite = {
    id: string;
    token: string;
    tenant_id: string;
    role: "admin" | "member";
    expires_at: string;
    tenants: { name: string } | null;
  };
  const pendingInvites = ((pendingInvitesRes.data ?? []) as unknown as PendingInvite[]).filter(
    (i) => i.tenant_id !== tenantId,
  );

  return (
    <ViewTransition
      enter={{ "nav-forward": "slide-from-right", "nav-back": "slide-from-left", default: "none" }}
      exit={{ "nav-forward": "slide-to-left", "nav-back": "slide-to-right", default: "none" }}
      default="none"
    >
      <div style={{ viewTransitionName: "screen" }}>
        <div
          className="mx-auto"
          style={{ maxWidth: 1120, padding: "clamp(18px, 3vw, 32px) clamp(18px, 4vw, 44px) 56px" }}
        >
          {/* Pending-invite banner: shown when someone invited this email to
              another tenant and they haven't accepted yet. */}
          {pendingInvites.length > 0 && (
            <div
              role="status"
              style={{
                marginBottom: 20,
                padding: "14px 18px",
                borderRadius: 14,
                background: "var(--accent-wash)",
                border: "1px solid color-mix(in oklch, var(--accent) 25%, transparent)",
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <span
                aria-hidden
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: "50%",
                  background: "var(--accent)",
                  color: "var(--accent-ink)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <I.bell size={13} />
              </span>
              <div style={{ flex: "1 1 240px", fontSize: 13, color: "var(--ink-2)" }}>
                {pendingInvites.length === 1
                  ? `You've been invited to join ${pendingInvites[0].tenants?.name ?? "another tenant"}.`
                  : `You have ${pendingInvites.length} pending tenant invitations.`}
              </div>
              {pendingInvites.slice(0, 1).map((i) => (
                <Link
                  key={i.id}
                  href={`/auth/accept-invite?token=${encodeURIComponent(i.token)}`}
                  className="btn btn-accent"
                  style={{ height: 34, fontSize: 12 }}
                >
                  Accept {i.tenants?.name ?? "invite"}
                </Link>
              ))}
              {pendingInvites.length > 1 && (
                <Link
                  href="/profile"
                  className="mono"
                  style={{
                    fontSize: 11,
                    color: "var(--ink-3)",
                    textDecoration: "none",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                  }}
                >
                  see all →
                </Link>
              )}
            </div>
          )}

          {/* Top bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              marginBottom: 24,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>
                {today} · {tenant?.name ?? "Farm"}
              </div>
              {/* The page title (h1); styled exactly as before. */}
              <h1
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  gap: 8,
                  flexWrap: "wrap",
                  margin: 0,
                  fontSize: "inherit",
                  fontWeight: "normal",
                }}
              >
                <span style={{ fontSize: "clamp(18px, 2.2vw, 20px)", fontWeight: 500, color: "var(--ink-2)" }}>
                  {greeting},
                </span>
                <span
                  className="serif"
                  style={{
                    fontSize: "clamp(28px, 4.5vw, 34px)",
                    color: "var(--ink)",
                    letterSpacing: "-0.02em",
                  }}
                >
                  <em>{first}</em>
                </span>
              </h1>
            </div>
            <div className="hidden md:flex" style={{ gap: 8 }}>
              <NotificationsButton
                items={pendingInvites.map((i) => ({
                  id: i.id,
                  text: `You've been invited to join ${i.tenants?.name ?? "another tenant"}.`,
                  href: `/auth/accept-invite?token=${encodeURIComponent(i.token)}`,
                  action: `Accept ${i.tenants?.name ?? "invite"}`,
                }))}
              />
              {showDesktopLogExpense && (
                <Link
                  href={logExpenseTarget}
                  className="btn btn-accent shimmer"
                >
                  <I.plus size={14} /> Log expense
                </Link>
              )}
            </div>
          </div>

          {/* The group you're working in (lib/workflow.ts). */}
          <ActiveGroupStrip
            group={
              activeGroup
                ? {
                    id: activeGroup.id,
                    name: activeGroup.name,
                    memberCount: activeGroup.group_members?.length ?? 0,
                    spent: totalsByGroup.get(activeGroup.id)?.total ?? 0,
                    entries: totalsByGroup.get(activeGroup.id)?.count ?? 0,
                    myBalance: myBalanceByGroup.get(activeGroup.id) ?? 0,
                  }
                : null
            }
            hasGroups={groups.length > 0}
          />

          {/* Hero */}
          <div
            className="rise"
            style={{
              position: "relative",
              overflow: "hidden",
              padding: "clamp(20px, 3.5vw, 40px) clamp(20px, 4vw, 44px)",
              borderRadius: 20,
              background: "var(--card)",
              border: "1px solid var(--rule)",
              marginBottom: 32,
            }}
          >
            <div className="mesh" style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
            <div
              style={{
                position: "relative",
                display: "flex",
                gap: 32,
                flexWrap: "wrap",
                alignItems: "flex-end",
                justifyContent: "space-between",
              }}
            >
              <div style={{ flex: "1 1 280px", minWidth: 0 }}>
                <div className="eyebrow" style={{ marginBottom: 14 }}>
                  Your net position
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div
                    className="serif"
                    style={{
                      fontSize: "clamp(56px, 10vw, 96px)",
                      lineHeight: 0.95,
                      color: net >= 0 ? "var(--pos)" : "var(--neg)",
                      letterSpacing: "-0.03em",
                    }}
                  >
                    <AnimatedInr value={Math.abs(net)} />
                  </div>
                  <div
                    style={{
                      fontSize: "clamp(13px, 1.6vw, 18px)",
                      color: "var(--ink-3)",
                      paddingBottom: 8,
                    }}
                  >
                    {net === 0 ? "all squared up" : net > 0 ? "in your favor" : "you owe"}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 20, marginTop: 24, flexWrap: "wrap", alignItems: "center" }}>
                  <MiniStat label="People owe you" amount={totalOwedToYou} tone="pos" />
                  <div style={{ width: 1, alignSelf: "stretch", background: "var(--rule)" }} />
                  <MiniStat label="You owe" amount={totalYouOwe} tone="neg" />
                  <BalanceBasisToggle
                    basis={summary.basis}
                    className="eyebrow"
                    style={{ color: "var(--ink-3)", alignSelf: "flex-end", paddingBottom: 2 }}
                  />
                  {week.total > 0 && (
                    <>
                      <div style={{ width: 1, alignSelf: "stretch", background: "var(--rule)" }} />
                      <MiniStat label="This week" amount={week.total} tone="neutral" spark={week.spark} />
                    </>
                  )}
                </div>
              </div>
              <div className="hidden md:flex" style={{ flexDirection: "column", gap: 10, alignItems: "flex-end" }}>
                <Link href="/balances" className="btn btn-ghost">
                  View balances <I.arrow size={12} />
                </Link>
                <Link href="/timeline" className="btn btn-ghost">
                  Timeline <I.arrow size={12} />
                </Link>
              </div>
            </div>
          </div>

          {/* Groups */}
          <SectionHeader
            title="Groups"
            trailing={`${groups.length} ${groups.length === 1 ? "active" : "active"}`}
            actionLabel="View all"
            actionHref="/groups"
          />
          {groups.length === 0 ? (
            <div className="card" style={{ padding: 40, textAlign: "center", marginBottom: 32 }}>
              <div className="serif" style={{ fontSize: 22, color: "var(--ink)", marginBottom: 6 }}>
                No groups yet
              </div>
              <p style={{ color: "var(--ink-3)", fontSize: 13, margin: "0 0 20px" }}>
                Create your first group to start splitting expenses.
              </p>
              <Link href="/groups/new" className="btn btn-accent">
                <I.plus size={14} /> Create group
              </Link>
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gap: 12,
                marginBottom: 32,
                gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))",
              }}
            >
              {groupsByActivity.slice(0, 6).map((g, i) => {
                const members: GroupCardMember[] = (g.group_members ?? [])
                  .map((gm) =>
                    gm.profiles ? { id: gm.profiles.id, name: gm.profiles.display_name } : null
                  )
                  .filter((m): m is GroupCardMember => m !== null);
                const totals = totalsByGroup.get(g.id) ?? { total: 0, count: 0 };
                const myBal = myBalanceByGroup.get(g.id);
                const updated = new Date(activityByGroup.get(g.id) ?? g.updated_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: tz });
                return (
                  <GroupCard
                    key={g.id}
                    id={g.id}
                    name={g.name}
                    members={members}
                    expenseCount={totals.count}
                    totalInr={totals.total}
                    myBalance={myBal ?? null}
                    updatedLabel={updated}
                    idx={i}
                  />
                );
              })}
            </div>
          )}

          {/* Monthly statement — visible only once there's at least one
              group worth reporting on. */}
          {groups.length > 0 && <ReportsCtaCard tz={tz} />}

          {/* Recent */}
          <SectionHeader
            title="Recent activity"
            trailing="last 7 days"
            actionLabel="Timeline"
            actionHref="/timeline"
          />
          {recentExpenses.length === 0 ? (
            <div className="card" style={{ padding: 32, textAlign: "center" }}>
              <div className="eyebrow" style={{ marginBottom: 6 }}>
                Nothing in the last 7 days
              </div>
              <p style={{ color: "var(--ink-3)", fontSize: 13, margin: 0 }}>
                Older entries are on the{" "}
                <Link href="/timeline" style={{ color: "var(--ink)", textDecoration: "underline" }}>
                  Timeline
                </Link>
                .
              </p>
            </div>
          ) : (
            <div className="card" style={{ overflow: "hidden", padding: 0 }}>
              {recentExpenses.map((e, i) => (
                <ExpenseRow
                  key={e.id}
                  href={expenseHref(e.group_id, e.id)}
                  description={displayDescription(e, (id) => names.get(id))}
                  amount={Number(e.amount)}
                  date={e.date}
                  paidById={e.paid_by}
                  paidByName={payerLabel(e.profiles?.display_name ?? "Unknown", e.expense_payers?.length ?? 0)}
                  groupName={e.groups?.name}
                  isLast={i === recentExpenses.length - 1}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </ViewTransition>
  );
}

// "Working in <group>" strip at the top of Overview, so it's always clear
// which group Log expense / Settle up act on.
function ActiveGroupStrip({
  group,
  hasGroups,
}: {
  group: { id: string; name: string; memberCount: number; spent: number; entries: number; myBalance: number } | null;
  hasGroups: boolean;
}) {
  if (!hasGroups) return null;
  if (!group) {
    return (
      <section
        aria-label="Current group"
        className="card"
        style={{ padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}
      >
        <span className="eyebrow">No group selected</span>
        <span style={{ fontSize: 13, color: "var(--ink-3)", flex: "1 1 200px" }}>
          Pick a group to log expenses and settle up.
        </span>
        <Link href="/groups" className="btn btn-accent" style={{ height: 34, fontSize: 12 }}>
          Choose a group
        </Link>
      </section>
    );
  }
  const bal = Math.round(group.myBalance);
  return (
    <section
      aria-label={`Working in ${group.name}`}
      className="card"
      style={{
        padding: "14px 18px",
        marginBottom: 16,
        display: "flex",
        alignItems: "center",
        gap: 16,
        flexWrap: "wrap",
        borderColor: "color-mix(in oklch, var(--accent) 35%, var(--rule))",
        background: "color-mix(in oklch, var(--accent) 5%, var(--card))",
      }}
    >
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <div className="eyebrow" style={{ marginBottom: 4 }}>
          Working in
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <Link
            href={`/groups/${group.id}`}
            className="serif"
            style={{ fontSize: 24, color: "var(--ink)", textDecoration: "none", letterSpacing: "-0.01em" }}
          >
            {group.name}
          </Link>
          <span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
            {group.memberCount} members · {group.entries} entries · {formatInr(group.spent)}
          </span>
        </div>
        <div style={{ fontSize: 12, marginTop: 4, color: bal > 0 ? "var(--pos)" : bal < 0 ? "var(--neg)" : "var(--ink-3)" }}>
          {bal > 0 ? `You're owed ${formatInr(bal)} here` : bal < 0 ? `You owe ${formatInr(-bal)} here` : "You're settled up here"}
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <Link href={`/groups/${group.id}/expenses/new`} className="btn btn-accent" style={{ height: 34, fontSize: 12 }}>
          <I.plus size={13} /> Log expense
        </Link>
        <Link href={`/groups/${group.id}/settle`} className="btn btn-ghost" style={{ height: 34, fontSize: 12 }}>
          Settle up
        </Link>
        <Link href={`/groups/${group.id}`} className="btn btn-ghost" style={{ height: 34, fontSize: 12 }}>
          Open group
        </Link>
        <Link href="/groups" className="mono" style={{ fontSize: 11, color: "var(--ink-3)", textTransform: "uppercase", letterSpacing: "0.08em", textDecoration: "none" }}>
          Switch
        </Link>
      </div>
    </section>
  );
}
