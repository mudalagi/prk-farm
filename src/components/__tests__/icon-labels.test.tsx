import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";

vi.mock("@/actions/tags", () => ({ createTagAction: vi.fn(), updateTagAction: vi.fn() }));
import { TagPicker } from "../tag-picker";

afterEach(cleanup);

describe("icon-only controls have accessible names", () => {
  it("tag chips: Edit tag / Remove tag <name>", () => {
    const tag = { id: "t1", name: "Electricity", color: "#6aaccc", tenant_id: "x", created_by: "u", created_at: "" };
    render(<TagPicker tenantId="x" availableTags={[tag]} selectedTagIds={["t1"]} />);
    expect(screen.getByRole("button", { name: "Edit tag Electricity" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove tag Electricity" })).toBeTruthy();
  });

  it("group page rename pencil is labelled", () => {
    const src = readFileSync(path.resolve(__dirname, "../../app/(protected)/groups/[groupId]/page.tsx"), "utf8");
    expect(src).toMatch(/href=\{`\/groups\/\$\{groupId\}\/edit`\}[\s\S]{0,80}aria-label="Rename group"/);
  });
});
