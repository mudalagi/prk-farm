import { describe, expect, it, vi } from "vitest";
import {
  displayDescription,
  settlementDescription,
  settlementNames,
  settlementParties,
} from "../settlement-label";

const KIRAN = "a46c477e-1111-4222-8333-444455556666";
const PAVAN = "d0b70128-aaaa-4bbb-8ccc-ddddeeeeffff";
const names = new Map([[KIRAN, "Kiran"], [PAVAN, "Pavan"]]);

describe("displayDescription", () => {
  it("renders member names for auto-generated settlement descriptions", () => {
    const row = { description: `Settlement from ${KIRAN} to ${PAVAN}`, is_settlement: true };
    expect(displayDescription(row, (id) => names.get(id))).toBe("Kiran → Pavan");
  });

  it("is case-insensitive and tolerates surrounding whitespace", () => {
    const row = { description: `  Settlement from ${KIRAN.toUpperCase()} to ${PAVAN}  `, is_settlement: true };
    expect(displayDescription(row, (id) => names.get(id))).toBe("Kiran → Pavan");
  });

  it("falls back for members it can't name", () => {
    const row = { description: `Settlement from ${KIRAN} to ${PAVAN}`, is_settlement: true };
    expect(displayDescription(row, () => undefined)).toBe("Former member → Former member");
  });

  it("leaves user-written settlement notes and normal expenses alone", () => {
    expect(displayDescription({ description: "Cash for April", is_settlement: true }, () => "X")).toBe("Cash for April");
    const lookalike = { description: `Settlement from ${KIRAN} to ${PAVAN}`, is_settlement: false };
    expect(displayDescription(lookalike, (id) => names.get(id))).toBe(lookalike.description);
  });

  it("round-trips with settlementDescription", () => {
    expect(settlementParties(settlementDescription(KIRAN, PAVAN))).toEqual({ fromId: KIRAN, toId: PAVAN });
  });
});

describe("settlementNames", () => {
  it("fetches only the names it doesn't already know, in one query", async () => {
    const inFn = vi.fn(async () => ({ data: [{ id: PAVAN, display_name: "Pavan" }] }));
    const supabase = { from: vi.fn(() => ({ select: vi.fn(() => ({ in: inFn })) })) };
    const rows = [
      { description: `Settlement from ${KIRAN} to ${PAVAN}`, is_settlement: true },
      { description: "Diesel", is_settlement: false },
    ];
    const map = await settlementNames(supabase as never, rows, new Map([[KIRAN, "Kiran"]]));
    expect(inFn).toHaveBeenCalledTimes(1);
    expect(inFn).toHaveBeenCalledWith("id", [PAVAN]);
    expect(map.get(KIRAN)).toBe("Kiran");
    expect(map.get(PAVAN)).toBe("Pavan");
  });

  it("makes no query when nothing needs naming", async () => {
    const supabase = { from: vi.fn() };
    await settlementNames(supabase as never, [{ description: "Diesel" }]);
    expect(supabase.from).not.toHaveBeenCalled();
  });
});
