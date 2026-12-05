import { requireUserAndTenant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Fragment, ViewTransition } from "react";
import { Avatar } from "@/components/ui/avatar";
import { formatCalendarDate, formatInr } from "@/lib/format";
import { isSpend, totalSpent } from "@/lib/spend";
import { payerLabel } from "@/lib/payers";
import { expenseHref } from "@/lib/expense-links";
import { displayDescription, settlementNames } from "@/lib/settlement-label";
import { fromPaise, toPaise } from "@/lib/money";

type ExpenseRow = {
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

export default async function TimelinePage() {
  const { tenantId } = await requireUserAndTenant();

  const supabase = await createClient();

  const [groupsRes] = await Promise.all([
    supabase.from("groups").select("id, name").eq("tenant_id", tenantId),
  ]);
  const groups = groupsRes.data ?? [];
  const groupIds = groups.map((g) => g.id);

  const expensesRes = groupIds.length
    ? await supabase
        .from("expenses")
        .select(
          "id, group_id, description, amount, date, paid_by, is_settlement, profiles!expenses_paid_by_fkey(display_name), expense_payers(user_id), groups!inner(name)",
        )
        .in("group_id", groupIds)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
    : { data: [] as ExpenseRow[] };

  const rows = (expensesRes.data ?? []) as unknown as ExpenseRow[];
  // Settlement rows store member ids; show names instead (lib/settlement-label).
  const names = await settlementNames(supabase, rows);

  // Running total of spend by chronological order (oldest → newest).
  // Settlements are listed but don't add to it (see lib/spend.ts).
  const asc = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const running = new Map<string, number>();
  let runPaise = 0;
  for (const e of asc) {
    if (isSpend(e)) runPaise += toPaise(e.amount);
    running.set(e.id, fromPaise(runPaise));
  }
  const grandTotal = totalSpent(rows);

  // Group by date (newest first).
  const byDate = new Map<string, ExpenseRow[]>();
  for (const e of rows) {
    const list = byDate.get(e.date) ?? [];
    list.push(e);
    byDate.set(e.date, list);
  }
  const dates = Array.from(byDate.keys()).sort().reverse();

  // Cards are visible by default. Only the first few get the entrance
  // animation (short delays); a long staggered delay used to leave cards
  // below the fold invisible for seconds. .rise is off with reduced motion.
  const ANIMATED_CARDS = 8;
  const cardOrder = new Map<string, number>();
  let nth = 0;
  for (const d of dates) for (const e of byDate.get(d)!) cardOrder.set(e.id, nth++);

  return (
    <ViewTransition
      enter={{ "nav-forward": "slide-from-right", "nav-back": "slide-from-left", default: "none" }}
      exit={{ "nav-forward": "slide-to-left", "nav-back": "slide-to-right", default: "none" }}
      default="none"
    >
      <div style={{ viewTransitionName: "screen" }}>
        <div
          className="mx-auto"
          style={{ maxWidth: 920, padding: "clamp(20px, 3vw, 32px) clamp(20px, 4vw, 40px) 56px" }}
        >
          <div className="eyebrow" style={{ marginBottom: 6 }}>
            Tenant ledger
          </div>
          <h1
            className="serif"
            style={{
              fontSize: "clamp(34px, 6vw, 48px)",
              margin: 0,
              letterSpacing: "-0.02em",
              lineHeight: 1,
            }}
          >
            Timeline
          </h1>
          <div style={{ display: "flex", gap: 28, marginTop: 18, marginBottom: 32, flexWrap: "wrap" }}>
            <Stat label="Grand total" value={formatInr(grandTotal)} big />
            <Stat label="Entries" value={rows.length} />
            <Stat label="Active groups" value={groups.length} />
          </div>

          {rows.length === 0 ? (
            <div className="card" style={{ padding: 40, textAlign: "center" }}>
              <div className="serif" style={{ fontSize: 22, color: "var(--ink-2)", marginBottom: 4 }}>
                No expenses yet
              </div>
              <p className="eyebrow" style={{ color: "var(--ink-3)", margin: "0 0 16px" }}>
                Log one to start the timeline.
              </p>
              <Link href="/groups" className="btn btn-ghost">
                Go to groups
              </Link>
            </div>
          ) : (
            <div style={{ position: "relative" }}>
              <div
                style={{
                  position: "absolute",
                  left: 74,
                  top: 0,
                  bottom: 0,
                  width: 1,
                  background: "var(--rule)",
                }}
              />
              {dates.map((d, di) => {
                // Calendar dates: read in UTC so the day never shifts.
                const day = Number(d.slice(8, 10));
                const month = formatCalendarDate(d, { month: "short" });
                const items = byDate.get(d)!;
                // Dates show day + month only, so mark each year.
                const year = d.slice(0, 4);
                const newYear = di === 0 || dates[di - 1].slice(0, 4) !== year;
                return (
                  <Fragment key={d}>
                  {newYear && (
                    <h2
                      className="serif"
                      style={{
                        position: "relative",
                        margin: di === 0 ? "0 0 16px" : "28px 0 16px",
                        paddingLeft: 92,
                        fontSize: 22,
                        letterSpacing: "-0.01em",
                        color: "var(--ink)",
                        background: "var(--bg)",
                      }}
                    >
                      {year}
                    </h2>
                  )}
                  <div style={{ display: "flex", gap: 16, marginBottom: 20 }}>
                    <div style={{ width: 58, flexShrink: 0, textAlign: "right", paddingTop: 10 }}>
                      <div className="serif" style={{ fontSize: 28, lineHeight: 1, color: "var(--ink)" }}>
                        {day}
                      </div>
                      <div className="eyebrow" style={{ marginTop: 2 }}>
                        {month}
                      </div>
                    </div>
                    <div
                      style={{
                        width: 32,
                        flexShrink: 0,
                        display: "flex",
                        justifyContent: "center",
                        paddingTop: 14,
                      }}
                    >
                      <div
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: "50%",
                          background: "var(--accent)",
                          border: "3px solid var(--bg)",
                          zIndex: 1,
                        }}
                      />
                    </div>
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                      {items.map((e) => {
                        const payerName = e.profiles?.display_name ?? "Unknown";
                        const payerCount = e.expense_payers?.length ?? 0;
                        const groupName = e.groups?.name ?? "";
                        return (
                          <Link
                            key={e.id}
                            href={expenseHref(e.group_id, e.id)}
                            className={(cardOrder.get(e.id) ?? 0) < ANIMATED_CARDS ? "rise" : undefined}
                            style={{
                              animationDelay: `${(cardOrder.get(e.id) ?? 0) * 40}ms`,
                              padding: 14,
                              borderRadius: 12,
                              background: "var(--card)",
                              border: "1px solid var(--rule)",
                              display: "flex",
                              alignItems: "center",
                              gap: 12,
                              textDecoration: "none",
                              color: "inherit",
                              transition: "border-color 0.15s",
                            }}
                          >
                            <Avatar id={e.paid_by} name={payerName} size={32} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: 13,
                                  fontWeight: 450,
                                  color: "var(--ink)",
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {displayDescription(e, (id) => names.get(id))}
                              </div>
                              <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 2 }}>
                                {payerLabel(payerName.split(" ")[0], payerCount)} · {groupName}
                              </div>
                            </div>
                            <div style={{ textAlign: "right" }}>
                              <div
                                className="serif tnum"
                                style={{ fontSize: 16, color: "var(--ink)" }}
                              >
                                {formatInr(Number(e.amount))}
                              </div>
                              <div className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
                                running · {formatInr(running.get(e.id) ?? 0)}
                              </div>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                  </Fragment>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </ViewTransition>
  );
}

function Stat({ label, value, big = false }: { label: string; value: React.ReactNode; big?: boolean }) {
  return (
    <div>
      <div className="eyebrow" style={{ marginBottom: 4 }}>
        {label}
      </div>
      <div
        className={big ? "serif" : "mono tnum"}
        style={{
          fontSize: big ? 28 : 18,
          fontWeight: big ? 400 : 500,
          color: "var(--ink)",
          letterSpacing: big ? "-0.01em" : 0,
        }}
      >
        {value}
      </div>
    </div>
  );
}
