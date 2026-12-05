import Link from "next/link";
import { I } from "@/components/ui/icons";
import { ActiveGroupMarker } from "@/components/active-group-marker";

type Props = {
  groupId: string;
  groupName: string;
  title: string;
  /** Preposition before the group name: "to Farm Expense", "in Farm Expense". */
  preposition?: "to" | "in" | "for";
  /** Extra description after the group name. */
  description?: string;
};

// Header for every group workflow screen (lib/workflow.ts): a Back link to
// the group, the page's <h1>, and the active group's name. It also marks
// the group as active.
export function WorkflowHeader({ groupId, groupName, title, preposition = "in", description }: Props) {
  return (
    <header className="mb-2">
      <ActiveGroupMarker groupId={groupId} />
      <Link
        href={`/groups/${groupId}`}
        className="mono inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.08em] text-ink-muted no-underline"
        style={{ marginBottom: 16 }}
      >
        <I.chevronL size={12} />
        Back to {groupName}
      </Link>
      <h1 className="font-display text-2xl font-bold text-ink">{title}</h1>
      <p className="mt-1 text-sm text-ink-muted">
        {preposition} <strong className="font-medium text-ink">{groupName}</strong>
        {description ? ` · ${description}` : ""}
      </p>
    </header>
  );
}
