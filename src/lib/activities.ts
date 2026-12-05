// Farm activities: the non-money entries on the Timeline (planting,
// fertiliser, pump set, electricity, CCTV, harvest...). Stored in
// farm_activities (migration 014). They never touch balances or spend.

export type ActivityCategory =
  | "planting"
  | "fertiliser"
  | "spraying"
  | "weeding"
  | "pruning"
  | "harvest"
  | "soil_test"
  | "land_prep"
  | "irrigation"
  | "borewell"
  | "fencing"
  | "buildings"
  | "pump_set"
  | "electricity"
  | "machinery"
  | "cctv"
  | "labour"
  | "visit"
  | "documents"
  | "livestock"
  | "weather"
  | "other";

export type CategoryInfo = {
  key: ActivityCategory;
  label: string;
  /** Example title, shown as the placeholder. */
  example: string;
  /** Suggested units for the quantity field. */
  units: string[];
  /** Hue (oklch) for the timeline marker. */
  hue: number;
};

export type CategorySection = { label: string; categories: CategoryInfo[] };

// Grouped as they appear in the category picker.
export const ACTIVITY_SECTIONS: CategorySection[] = [
  {
    label: "Crops",
    categories: [
      { key: "planting", label: "Planting & sowing", example: "Planted 200 coconut saplings", units: ["saplings", "plants", "kg seed", "acres"], hue: 145 },
      { key: "fertiliser", label: "Fertiliser & manure", example: "Applied urea + potash to all trees", units: ["bags", "kg", "tractor loads", "litres"], hue: 95 },
      { key: "spraying", label: "Pest & disease spraying", example: "Sprayed neem oil for mites", units: ["litres", "ml", "tanks"], hue: 60 },
      { key: "weeding", label: "Weeding & clearing", example: "Cleared weeds between rows", units: ["acres", "rows"], hue: 120 },
      { key: "pruning", label: "Pruning & trimming", example: "Pruned mango trees after harvest", units: ["trees"], hue: 165 },
      { key: "harvest", label: "Harvest", example: "Coconut harvest — 3,400 nuts", units: ["kg", "quintals", "tonnes", "nuts", "bunches", "crates"], hue: 75 },
      { key: "soil_test", label: "Soil & water testing", example: "Soil sample sent to KVK lab", units: ["samples"], hue: 40 },
    ],
  },
  {
    label: "Land & water",
    categories: [
      { key: "land_prep", label: "Ploughing & land prep", example: "Ploughed and levelled the east field", units: ["acres", "hours"], hue: 30 },
      { key: "irrigation", label: "Irrigation & drip", example: "Replaced drip laterals in row 4", units: ["metres", "hours", "emitters"], hue: 220 },
      { key: "borewell", label: "Borewell & water source", example: "Borewell flushed; yield 2 inch", units: ["feet", "inches"], hue: 235 },
      { key: "fencing", label: "Fencing & boundary", example: "Repaired chain-link fence on the north side", units: ["metres", "poles"], hue: 15 },
      { key: "buildings", label: "Sheds & buildings", example: "Roof sheets replaced on store shed", units: ["sheets", "sq ft"], hue: 350 },
    ],
  },
  {
    label: "Equipment & utilities",
    categories: [
      { key: "pump_set", label: "Pump set", example: "Pump set rewound / replaced (5 HP)", units: ["HP"], hue: 250 },
      { key: "electricity", label: "Electricity", example: "Meter changed; new 3-phase connection", units: ["units (kWh)"], hue: 85 },
      { key: "machinery", label: "Tractor & machinery", example: "Tractor serviced; oil changed", units: ["hours"], hue: 280 },
      { key: "cctv", label: "CCTV & security", example: "Installed 4 CCTV cameras at the gate", units: ["cameras"], hue: 300 },
    ],
  },
  {
    label: "People & paperwork",
    categories: [
      { key: "labour", label: "Labour & workers", example: "4 workers for 2 days — basin cleaning", units: ["workers", "days", "person-days"], hue: 330 },
      { key: "visit", label: "Site visit & inspection", example: "Visited farm; checked young plants", units: [], hue: 195 },
      { key: "documents", label: "Documents & legal", example: "Land tax paid; RTC updated", units: [], hue: 260 },
      { key: "livestock", label: "Livestock", example: "Vaccinated cows", units: ["animals"], hue: 50 },
      { key: "weather", label: "Weather & damage", example: "Heavy rain; 3 trees fell", units: ["mm rain", "trees"], hue: 210 },
      { key: "other", label: "Other", example: "What was done on the farm", units: [], hue: 0 },
    ],
  },
];

export const ACTIVITY_CATEGORIES: CategoryInfo[] = ACTIVITY_SECTIONS.flatMap((s) => s.categories);

const BY_KEY = new Map(ACTIVITY_CATEGORIES.map((c) => [c.key, c]));

export function isActivityCategory(v: unknown): v is ActivityCategory {
  return typeof v === "string" && BY_KEY.has(v as ActivityCategory);
}

export function categoryInfo(key: string): CategoryInfo {
  return BY_KEY.get(key as ActivityCategory) ?? BY_KEY.get("other")!;
}

// ---------------------------------------------------------------------------
// Form parsing (shared by create and update).
// ---------------------------------------------------------------------------

export type ActivityInput = {
  category: ActivityCategory;
  title: string;
  date: string;
  notes: string | null;
  quantity: number | null;
  unit: string | null;
  follow_up_on: string | null;
  expense_id: string | null;
};

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRealDate(v: string): boolean {
  if (!YMD.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function text(fd: FormData, name: string): string {
  const v = fd.get(name);
  return typeof v === "string" ? v.trim() : "";
}

export function parseActivityForm(fd: FormData): { value: ActivityInput } | { error: string } {
  const category = text(fd, "category");
  if (!isActivityCategory(category)) return { error: "Choose what kind of activity this is" };

  // A blank title falls back to the category name ("Pump set").
  const title = (text(fd, "title") || categoryInfo(category).label).replace(/\s+/g, " ");
  if (title.length > 120) return { error: "Keep the title to 120 characters or fewer" };

  const date = text(fd, "date");
  if (!isRealDate(date)) return { error: "Date is required" };

  const notes = text(fd, "notes");
  if (notes.length > 2000) return { error: "Notes must be 2,000 characters or fewer" };

  const qtyRaw = text(fd, "quantity").replace(/,/g, "");
  let quantity: number | null = null;
  if (qtyRaw) {
    const n = Number(qtyRaw);
    if (!Number.isFinite(n) || n <= 0) return { error: "Quantity must be a number greater than zero" };
    if (n >= 1e10) return { error: "Quantity is too large" };
    quantity = Math.round(n * 100) / 100;
  }
  const unit = text(fd, "unit").replace(/\s+/g, " ");
  if (unit.length > 24) return { error: "Unit must be 24 characters or fewer" };
  if (unit && quantity === null) return { error: "Add a quantity for the unit, or clear the unit" };

  const followUp = text(fd, "follow_up_on");
  if (followUp && !isRealDate(followUp)) return { error: "Next due date isn't a valid date" };
  if (followUp && followUp < date) return { error: "Next due date can't be before the activity date" };

  const expenseId = text(fd, "expense_id");
  if (expenseId && !UUID.test(expenseId)) return { error: "Linked expense not found" };

  return {
    value: {
      category,
      title,
      date,
      notes: notes || null,
      quantity,
      unit: quantity !== null ? unit || null : null,
      follow_up_on: followUp || null,
      expense_id: expenseId || null,
    },
  };
}

/** "6 bags", "1,200 saplings", "3.5 acres" — or null without a quantity. */
export function formatQuantity(quantity: number | string | null | undefined, unit: string | null | undefined): string | null {
  if (quantity === null || quantity === undefined || quantity === "") return null;
  const n = Number(quantity);
  if (!Number.isFinite(n)) return null;
  const num = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
  return unit ? `${num} ${unit}` : num;
}

// ---------------------------------------------------------------------------
// Follow-ups ("Next due"). A follow-up is open until someone logs a later
// activity of the same kind in the same group: logging the next fertiliser
// dose closes the previous dose's reminder. Derived at read time, so there's
// no "done" flag to keep in sync.
// ---------------------------------------------------------------------------

export type FollowUpSource = {
  id: string;
  group_id: string;
  category: string;
  date: string;
  created_at: string;
  follow_up_on: string | null;
};

export type OpenFollowUp<T extends FollowUpSource> = T & { follow_up_on: string; overdue: boolean };

export function openFollowUps<T extends FollowUpSource>(rows: readonly T[], today: string): OpenFollowUp<T>[] {
  const later = (a: FollowUpSource, b: FollowUpSource) =>
    b.date > a.date || (b.date === a.date && b.created_at > a.created_at);

  const open: OpenFollowUp<T>[] = [];
  for (const r of rows) {
    if (!r.follow_up_on) continue;
    const closed = rows.some(
      (o) => o.id !== r.id && o.group_id === r.group_id && o.category === r.category && later(r, o),
    );
    if (!closed) open.push({ ...r, follow_up_on: r.follow_up_on, overdue: r.follow_up_on < today });
  }
  return open.sort((a, b) => a.follow_up_on.localeCompare(b.follow_up_on));
}

/** Where "Log activity" goes: the active group's form, or the group picker. */
export function logActivityHref(activeGroupId: string | null | undefined): string {
  return activeGroupId ? `/groups/${encodeURIComponent(activeGroupId)}/activities/new` : "/groups";
}

export function activityHref(groupId: string, activityId: string): string {
  return `/groups/${encodeURIComponent(groupId)}/activities/${encodeURIComponent(activityId)}/edit`;
}

export type TimelineShow = "all" | "money" | "activities";

export function parseTimelineShow(v: string | string[] | undefined): TimelineShow {
  return v === "money" || v === "activities" ? v : "all";
}
