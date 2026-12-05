import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { BalanceBasisToggle } from "../balance-basis-toggle";
import { parseBalanceBasis } from "@/lib/balance-summary";

afterEach(() => {
  cleanup();
  document.cookie = "balance_basis=; path=/; max-age=0";
});

describe("BalanceBasisToggle", () => {
  it("switches Simplified → Actual, saves it and re-renders", () => {
    render(<BalanceBasisToggle basis="simplified" />);
    const btn = screen.getByRole("button", { name: "Showing Simplified balances. Switch to Actual" });
    fireEvent.click(btn);
    expect(document.cookie).toContain("balance_basis=actual");
    expect(refresh).toHaveBeenCalled();
  });

  it("switches back to Simplified", () => {
    render(<BalanceBasisToggle basis="actual" />);
    fireEvent.click(screen.getByRole("button", { name: /Switch to Simplified/ }));
    expect(document.cookie).toContain("balance_basis=simplified");
  });

  it("defaults to Simplified for missing or unknown values", () => {
    expect(parseBalanceBasis(undefined)).toBe("simplified");
    expect(parseBalanceBasis("weird")).toBe("simplified");
    expect(parseBalanceBasis("actual")).toBe("actual");
  });
});
