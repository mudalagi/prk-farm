import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

// <ViewTransition> ships in Next's bundled React canary, not the test React.
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  ViewTransition: ({ children }: { children: ReactNode }) => children,
}));
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import RootLoading from "@/app/(protected)/loading";
import GroupsLoading from "@/app/(protected)/groups/loading";
import GroupLoading from "@/app/(protected)/groups/[groupId]/loading";
import ReportsLoading from "@/app/(protected)/reports/loading";

afterEach(cleanup);

describe("loading skeletons", () => {
  it.each([
    ["root", RootLoading],
    ["groups", GroupsLoading],
    ["group", GroupLoading],
    ["reports", ReportsLoading],
  ])("%s renders visible skeleton blocks and announces loading", (_, Comp) => {
    const { container } = render(<Comp />);
    expect(container.querySelectorAll(".skeleton").length).toBeGreaterThan(3);
    expect(container.querySelector(".shimmer")).toBeNull(); // transparent hover sheen, not a skeleton
    expect(screen.getByRole("status").textContent).toMatch(/Loading/);
  });

  it(".skeleton has a visible background and respects reduced motion", () => {
    const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
    const rule = css.slice(css.indexOf(".skeleton {"), css.indexOf("}", css.indexOf(".skeleton {")));
    expect(rule).toMatch(/background:\s*color-mix/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.skeleton::after/);
  });
});
