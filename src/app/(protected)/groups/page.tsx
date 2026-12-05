import { requireUserAndTenant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { ViewTransition } from "react";
import { GroupCard, type GroupCardMember } from "@/components/ui/group-card";
import { I } from "@/components/ui/icons";
import { formatUpdatedAt } from "@/lib/format";
import { spendByGroup } from "@/lib/spend";
import { byLatestActivity, latestActivityByGroup } from "@/lib/group-activity";
import { getViewerTimeZone } from "@/lib/timezone-server";
import { cookies } from "next/headers";
import { ACTIVE_GROUP_COOKIE, safeGroupNext } from "@/lib/workflow";

type BalanceRow = { group_id: string; creditor_id: string; debtor_id: string; net_amount: number };

export default async function GroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ switch?: string; next?: string }>;
}) {
  const { user, tenantId } = await requireUserAndTenant();
  const params = await searchParams;

  const supabase = await createClient();
  const tz = await getViewerTimeZone();

  const groupsRes = await supabase
    .from("groups")
    .select("id, name, created_at, updated_at, group_members(user_id, profiles(id, display_name))")
    .eq("tenant_id", tenantId)
    .order("updated_at", { ascending: false });

  type GroupRow = {
    id: string;
    name: string;
    created_at: string;
    updated_at: string;
    group_members:
      | { user_id: string; profiles: { id: string; display_name: string } | null }[]
      | null;
  };
  const groups: GroupRow[] = (groupsRes.data ?? []) as unknown as GroupRow[];
  const groupIds = groups.map((g) => g.id);

  const [balancesRes, totalsRes] = groupIds.length
    ? await Promise.all([
        supabase.from("group_balances").select("*").in("group_id", groupIds),
        supabase.from("expenses").select("group_id, amount, is_settlement, created_at, updated_at").in("group_id", groupIds),
      ])
    : [
        { data: [] as BalanceRow[] },
        {
          data: [] as {
            group_id: string;
            amount: number;
            is_settlement: boolean | null;
            created_at: string;
            updated_at: string;
          }[],
        },
      ];

  const balances = (balancesRes.data ?? []) as BalanceRow[];
  const totals = (totalsRes.data ?? []) as {
    group_id: string;
    amount: number;
    is_settlement: boolean | null;
    created_at: string;
    updated_at: string;
  }[];

  // Settlements are transfers, not spend (see lib/spend.ts).
  const totalsByGroup = spendByGroup(totals);
  // "Updated" = latest expense / settlement / edit, not just the group row.
  const activityByGroup = latestActivityByGroup(groups, totals);
  const groupsByActivity = byLatestActivity(groups, activityByGroup);

  // A deep link into another group's workflow lands here with that group
  // preselected; the user confirms the switch (lib/workflow.ts).
  const switchTo = params.switch ? groups.find((g) => g.id === params.switch) : undefined;
  const activeGroupId = (await cookies()).get(ACTIVE_GROUP_COOKIE)?.value;
  const activeGroup = activeGroupId ? groups.find((g) => g.id === activeGroupId) : undefined;
  const switchNext = switchTo ? safeGroupNext(switchTo.id, params.next) : null;

  const myBalanceByGroup = new Map<string, number>();
  for (const b of balances) {
    if (b.creditor_id !== user.id && b.debtor_id !== user.id) continue;
    const cur = myBalanceByGroup.get(b.group_id) ?? 0;
    const delta = b.creditor_id === user.id ? Number(b.net_amount) : -Number(b.net_amount);
    myBalanceByGroup.set(b.group_id, cur + delta);
  }

  return (
    <ViewTransition
      enter={{ "nav-forward": "slide-from-right", "nav-back": "slide-from-left", default: "none" }}
      exit={{ "nav-forward": "slide-to-left", "nav-back": "slide-to-right", default: "none" }}
      default="none"
    >
      <div style={{ viewTransitionName: "screen" }}>
        <div
          className="mx-auto"
          style={{ maxWidth: 1120, padding: "clamp(20px, 3vw, 32px) clamp(20px, 4vw, 40px) 56px" }}
        >
          {switchTo && switchNext && (
            <div
              role="alert"
              className="card"
              style={{ padding: 16, marginBottom: 20, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}
            >
              <p style={{ margin: 0, flex: "1 1 260px", fontSize: 14 }}>
                Switch to <strong>{switchTo.name}</strong>?
                {activeGroup && activeGroup.id !== switchTo.id ? (
                  <> You were working in <strong>{activeGroup.name}</strong>.</>
                ) : null}
              </p>
              <a
                className="btn btn-primary btn-press"
                href={`/groups/activate?group=${encodeURIComponent(switchTo.id)}&next=${encodeURIComponent(switchNext)}`}
              >
                Switch to {switchTo.name}
              </a>
              {activeGroup && activeGroup.id !== switchTo.id && (
                <Link className="btn btn-ghost" href={`/groups/${activeGroup.id}`}>
                  Stay in {activeGroup.name}
                </Link>
              )}
            </div>
          )}

          {/* Header */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              gap: 16,
              marginBottom: 28,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>
                Tenant · {groups.length} {groups.length === 1 ? "group" : "groups"}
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
                Groups
              </h1>
            </div>
            <Link
              href="/groups/new"
              transitionTypes={["nav-forward"]}
              className="btn btn-primary"
            >
              <I.plus size={14} /> New group
            </Link>
          </div>

          {groups.length === 0 ? (
            <div
              className="card"
              style={{
                padding: "clamp(32px, 6vw, 56px) clamp(24px, 4vw, 40px)",
                textAlign: "center",
                maxWidth: 520,
                margin: "24px auto 0",
              }}
            >
              <div className="eyebrow" style={{ marginBottom: 10 }}>
                No groups yet
              </div>
              <div
                className="serif"
                style={{
                  fontSize: "clamp(22px, 3.5vw, 28px)",
                  letterSpacing: "-0.015em",
                  lineHeight: 1.1,
                  margin: "0 0 10px",
                }}
              >
                Start with your first <em>activity</em>.
              </div>
              <p style={{ fontSize: 13, color: "var(--ink-3)", margin: "0 0 20px", maxWidth: 320, marginInline: "auto" }}>
                Groups organize expenses by farm project — crops, land, water,
                equipment — each with its own ownership split.
              </p>
              <Link
                href="/groups/new"
                transitionTypes={["nav-forward"]}
                className="btn btn-primary"
              >
                <I.plus size={14} /> Create your first group
              </Link>
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gap: 12,
                gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))",
              }}
            >
              {groupsByActivity.map((g, i) => {
                const preselected = switchTo?.id === g.id;
                const members: GroupCardMember[] = (g.group_members ?? [])
                  .map((gm) =>
                    gm.profiles ? { id: gm.profiles.id, name: gm.profiles.display_name } : null,
                  )
                  .filter((m): m is GroupCardMember => m !== null);
                const summary = totalsByGroup.get(g.id) ?? { total: 0, count: 0 };
                const myBal = myBalanceByGroup.get(g.id);
                const card = (
                  <GroupCard
                    key={g.id}
                    id={g.id}
                    name={g.name}
                    members={members}
                    expenseCount={summary.count}
                    totalInr={summary.total}
                    myBalance={myBal ?? null}
                    updatedLabel={formatUpdatedAt(activityByGroup.get(g.id) ?? g.updated_at, tz)}
                    idx={i}
                  />
                );
                return preselected ? (
                  <div
                    key={g.id}
                    aria-current="true"
                    style={{ outline: "2px solid var(--accent)", outlineOffset: 3, borderRadius: 20 }}
                  >
                    {card}
                  </div>
                ) : (
                  card
                );
              })}
            </div>
          )}
        </div>
      </div>
    </ViewTransition>
  );
}
