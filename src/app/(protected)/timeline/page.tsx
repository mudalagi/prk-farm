import { requireUserAndTenant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { cookies } from "next/headers";
import { Fragment, ViewTransition } from "react";
import { Avatar } from "@/components/ui/avatar";
import { I } from "@/components/ui/icons";
import { formatCalendarDate, formatInr } from "@/lib/format";
import { isSpend, totalSpent } from "@/lib/spend";
import { payerLabel } from "@/lib/payers";
import { expenseHref } from "@/lib/expense-links";
import { displayDescription, settlementNames } from "@/lib/settlement-label";
import { fromPaise, toPaise } from "@/lib/money";
import {
  activityHref,
  categoryInfo,
  formatQuantity,
  logActivityHref,
  openFollowUps,
  parseTimelineShow,
  type TimelineShow,
} from "@/lib/activities";
import { ACTIVE_GROUP_COOKIE } from "@/lib/workflow";
import { getViewerTimeZone } from "@/lib/timezone-server";
import { ymdInTimeZone } from "@/lib/timezone";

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

type ActivityRow = {
  id: string;
  group_id: string;
  category: string;
  title: string;
  date: string;
  notes: string | null;
  quantity: number | string | null;
  unit: string | null;
  follow_up_on: string | null;
  created_at: string;
  created_by: string | null;
  profiles: { display_name: string } | null;
  groups: { name: string } | null;
  expenses: { amount: number } | null;
};

type Item = { kind: "expense"; date: string; row: ExpenseRow } | { kind: "activity"; date: string; row: ActivityRow };

type SearchParams = { show?: string | string[]; group?: string | string[] };

export default async function TimelinePage({ searchParams }: { searchParams?: Promise<SearchParams> } = {}) {
  const { tenantId } = await requireUserAndTenant();
  const sp = (await searchParams) ?? {};
  const show: TimelineShow = parseTimelineShow(sp.show);

  const supabase = await createClient();

  const groupsRes = await supabase.from("groups").select("id, name").eq("tenant_id", tenantId);
  const groups = (groupsRes.data ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
  // ?group= narrows to one group (only one of this tenant's).
  const groupFilter = typeof sp.group === "string" && groups.some((g) => g.id === sp.group) ? sp.group : null;
  const groupIds = groupFilter ? [groupFilter] : groups.map((g) => g.id);

  const [expensesRes, activitiesRes] = await Promise.all([
    groupIds.length && show !== "activities"
      ? supabase
          .from("expenses")
          .select(
            "id, group_id, description, amount, date, paid_by, is_settlement, profiles!expenses_paid_by_fkey(display_name), expense_payers(user_id), groups!inner(name)",
          )
          .in("group_id", groupIds)
          .order("date", { ascending: false })
          .order("created_at", { ascending: false })
      : { data: [] as ExpenseRow[] },
    groupIds.length
      ? supabase
          .from("farm_activities")
          .select(
            "id, group_id, category, title, date, notes, quantity, unit, follow_up_on, created_at, created_by, profiles!farm_activities_created_by_fkey(display_name), groups!inner(name), expenses(amount)",
          )
          .in("group_id", groupIds)
          .order("date", { ascending: false })
          .order("created_at", { ascending: false })
      : { data: [] as ActivityRow[] },
  ]);

  const rows = (expensesRes.data ?? []) as unknown as ExpenseRow[];
  const activities = (activitiesRes.data ?? []) as unknown as ActivityRow[];
  // Settlement rows store member ids; show names instead (lib/settlement-label).
  const names = await settlementNames(supabase, rows);

  // Running total of spend by chronological order (oldest → newest).
  // Settlements are listed but don't add to it (see lib/spend.ts), and
  // activities never do.
  const asc = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const running = new Map<string, number>();
  let runPaise = 0;
  for (const e of asc) {
    if (isSpend(e)) runPaise += toPaise(e.amount);
    running.set(e.id, fromPaise(runPaise));
  }
  const grandTotal = totalSpent(rows);

  const today = ymdInTimeZone(await getViewerTimeZone());
  const comingUp = openFollowUps(activities, today);

  const items: Item[] = [
    ...rows.map((row) => ({ kind: "expense" as const, date: row.date, row })),
    ...(show === "money" ? [] : activities.map((row) => ({ kind: "activity" as const, date: row.date, row }))),
  ];

  // Group by date (newest first). Within a day, activities first, then money
  // (each list is already newest first).
  const byDate = new Map<string, Item[]>();
  for (const it of items) {
    const list = byDate.get(it.date) ?? [];
    list.push(it);
    byDate.set(it.date, list);
  }
  for (const list of byDate.values()) list.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "activity" ? -1 : 1));
  const dates = Array.from(byDate.keys()).sort().reverse();

  // Cards are visible by default. Only the first few get the entrance
  // animation (short delays); a long staggered delay used to leave cards
  // below the fold invisible for seconds. .rise is off with reduced motion.
  const ANIMATED_CARDS = 8;
  const cardOrder = new Map<string, number>();
  let nth = 0;
  for (const d of dates) for (const it of byDate.get(d)!) cardOrder.set(it.row.id, nth++);

  // "Log activity" opens the filtered group, else the active group, else the picker.
  const activeGroupId = (await cookies()).get(ACTIVE_GROUP_COOKIE)?.value;
  const logTarget = logActivityHref(groupFilter ?? (groups.some((g) => g.id === activeGroupId) ? activeGroupId : null));

  const href = (next: { show?: TimelineShow; group?: string | null }) => {
    const q = new URLSearchParams();
    const s = next.show ?? show;
    const g = next.group === undefined ? groupFilter : next.group;
    if (s !== "all") q.set("show", s);
    if (g) q.set("group", g);
    const qs = q.toString();
    return qs ? `/timeline?${qs}` : "/timeline";
  };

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
            Farm log
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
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
            <Link href={logTarget} className="btn btn-accent">
              <I.leaf size={14} /> Log activity
            </Link>
          </div>
          <div style={{ display: "flex", gap: 28, marginTop: 18, marginBottom: 20, flexWrap: "wrap" }}>
            {show !== "activities" && <Stat label="Grand total" value={formatInr(grandTotal)} big />}
            {show !== "activities" && <Stat label="Money entries" value={rows.length} />}
            {show !== "money" && <Stat label="Activities" value={activities.length} />}
            <Stat label={groupFilter ? "Group" : "Active groups"} value={groupFilter ? groups.find((g) => g.id === groupFilter)!.name : groups.length} />
          </div>

          <nav aria-label="Timeline filters" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 28 }}>
            <Segmented
              label="Show"
              options={[
                { key: "all", label: "Everything", href: href({ show: "all" }) },
                { key: "activities", label: "Activities", href: href({ show: "activities" }) },
                { key: "money", label: "Money", href: href({ show: "money" }) },
              ]}
              current={show}
            />
            {groups.length > 1 && (
              <Segmented
                label="Group"
                options={[
                  { key: "", label: "All groups", href: href({ group: null }) },
                  ...groups.map((g) => ({ key: g.id, label: g.name, href: href({ group: g.id }) })),
                ]}
                current={groupFilter ?? ""}
              />
            )}
          </nav>

          {show !== "money" && comingUp.length > 0 && (
            <section aria-labelledby="coming-up" className="card" style={{ padding: 16, marginBottom: 28 }}>
              <h2 id="coming-up" className="eyebrow" style={{ margin: "0 0 10px" }}>
                Coming up
              </h2>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
                {comingUp.map((a) => {
                  const info = categoryInfo(a.category);
                  return (
                    <li key={a.id}>
                      <Link
                        href={activityHref(a.group_id, a.id)}
                        style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "inherit", fontSize: 13 }}
                      >
                        <CategoryDot hue={info.hue} other={a.category === "other"} />
                        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          <span style={{ color: "var(--ink)" }}>{a.title}</span>
                          <span style={{ color: "var(--ink-3)" }}> · {a.groups?.name ?? ""}</span>
                        </span>
                        <span
                          className="mono"
                          style={{ fontSize: 11, color: a.overdue ? "var(--neg)" : "var(--ink-2)", flexShrink: 0 }}
                        >
                          {a.overdue ? "overdue · " : a.follow_up_on === today ? "today · " : "due "}
                          {formatCalendarDate(a.follow_up_on, { day: "numeric", month: "short", year: "numeric" })}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {items.length === 0 ? (
            <div className="card" style={{ padding: 40, textAlign: "center" }}>
              <div className="serif" style={{ fontSize: 22, color: "var(--ink-2)", marginBottom: 4 }}>
                {show === "activities" ? "No farm activities yet" : show === "money" ? "No expenses yet" : "Nothing logged yet"}
              </div>
              <p className="eyebrow" style={{ color: "var(--ink-3)", margin: "0 0 16px" }}>
                {show === "money"
                  ? "Log one to start the timeline."
                  : "Planting, fertiliser, pump set, electricity, CCTV — log what was done on the farm."}
              </p>
              <Link href={show === "money" ? "/groups" : logTarget} className="btn btn-ghost">
                {show === "money" ? "Go to groups" : "Log activity"}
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
                const dayItems = byDate.get(d)!;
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
                        {dayItems.map((it) => {
                          const order = cardOrder.get(it.row.id) ?? 0;
                          const cardClass = order < ANIMATED_CARDS ? "rise" : undefined;
                          const cardStyle: React.CSSProperties = {
                            animationDelay: `${order * 40}ms`,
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
                          };
                          if (it.kind === "activity") {
                            return (
                              <ActivityCard key={it.row.id} a={it.row} className={cardClass} style={cardStyle} />
                            );
                          }
                          const e = it.row;
                          const payerName = e.profiles?.display_name ?? "Unknown";
                          const payerCount = e.expense_payers?.length ?? 0;
                          const groupName = e.groups?.name ?? "";
                          return (
                            <Link key={e.id} href={expenseHref(e.group_id, e.id)} className={cardClass} style={cardStyle}>
                              <Avatar id={e.paid_by} name={payerName} size={32} />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={titleStyle}>{displayDescription(e, (id) => names.get(id))}</div>
                                <div style={metaStyle}>
                                  {payerLabel(payerName.split(" ")[0], payerCount)} · {groupName}
                                </div>
                              </div>
                              <div style={{ textAlign: "right" }}>
                                <div className="serif tnum" style={{ fontSize: 16, color: "var(--ink)" }}>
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

const titleStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 450,
  color: "var(--ink)",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};
const metaStyle: React.CSSProperties = { fontSize: 11, color: "var(--ink-3)", marginTop: 2 };

function ActivityCard({ a, className, style }: { a: ActivityRow; className?: string; style: React.CSSProperties }) {
  const info = categoryInfo(a.category);
  const qty = formatQuantity(a.quantity, a.unit);
  const by = a.profiles?.display_name?.split(" ")[0] ?? "Someone";
  return (
    <Link
      href={activityHref(a.group_id, a.id)}
      className={className}
      data-kind="activity"
      style={{ ...style, borderStyle: "dashed" }}
    >
      <span
        aria-hidden
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          flexShrink: 0,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: a.category === "other" ? "var(--surface-2)" : `oklch(0.72 0.12 ${info.hue} / 0.16)`,
          color: a.category === "other" ? "var(--ink-3)" : `oklch(0.78 0.13 ${info.hue})`,
        }}
      >
        <I.leaf size={15} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={titleStyle}>{a.title}</div>
        <div style={{ ...metaStyle, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {info.label} · {by} · {a.groups?.name ?? ""}
          {a.notes ? " · " : ""}
          {a.notes && <span title={a.notes}>{a.notes.length > 60 ? `${a.notes.slice(0, 60)}…` : a.notes}</span>}
        </div>
      </div>
      <div style={{ textAlign: "right", flexShrink: 0, whiteSpace: "nowrap" }}>
        {qty && (
          <div className="mono tnum" style={{ fontSize: 13, color: "var(--ink)" }}>
            {qty}
          </div>
        )}
        {a.expenses && (
          <div className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
            cost · {formatInr(Number(a.expenses.amount))}
          </div>
        )}
        {a.follow_up_on && (
          <div className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
            next · {formatCalendarDate(a.follow_up_on)}
          </div>
        )}
      </div>
    </Link>
  );
}

function CategoryDot({ hue, other }: { hue: number; other: boolean }) {
  return (
    <span
      aria-hidden
      style={{
        width: 8,
        height: 8,
        borderRadius: "50%",
        flexShrink: 0,
        background: other ? "var(--ink-4)" : `oklch(0.75 0.13 ${hue})`,
      }}
    />
  );
}

function Segmented({
  label,
  options,
  current,
}: {
  label: string;
  options: { key: string; label: string; href: string }[];
  current: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: "flex",
        gap: 2,
        padding: 3,
        borderRadius: 999,
        background: "var(--surface-2)",
        border: "1px solid var(--rule)",
        flexWrap: "wrap",
        maxWidth: "100%",
      }}
    >
      {options.map((o) => {
        const on = o.key === current;
        return (
          <Link
            key={o.key || "all"}
            href={o.href}
            aria-current={on ? "page" : undefined}
            style={{
              padding: "5px 12px",
              borderRadius: 999,
              fontSize: 11,
              fontFamily: "var(--font-mono)",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              textDecoration: "none",
              fontWeight: on ? 600 : 400,
              background: on ? "var(--accent)" : "transparent",
              color: on ? "var(--accent-ink)" : "var(--ink-3)",
              whiteSpace: "nowrap",
            }}
          >
            {o.label}
          </Link>
        );
      })}
    </div>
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
