import { describe, expect, it } from "vitest";
import {
  allocatePaise,
  displayRupees,
  equalPercentages,
  fromPaise,
  splitEqually,
  sumPaise,
  toPaise,
} from "../money";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("toPaise / fromPaise", () => {
  it("converts exactly, including values that are inexact as floats", () => {
    expect(toPaise("1234.56")).toBe(123456);
    expect(toPaise(0.29)).toBe(29); // 0.29 * 100 = 28.999999999999996
    expect(toPaise(null)).toBe(0);
    expect(fromPaise(1568410)).toBe(15684.1);
    expect(sumPaise([0.1, 0.2, "0.3"])).toBe(60);
  });
});

describe("split remainders", () => {
  it("₹100 split 3 ways sums to exactly ₹100", () => {
    const parts = splitEqually(10_000, 3);
    expect(parts).toEqual([3334, 3333, 3333]);
    expect(sum(parts)).toBe(10_000);
  });

  it("₹1 split 3 ways, ₹0.01 split 2 ways", () => {
    expect(splitEqually(100, 3)).toEqual([34, 33, 33]);
    expect(splitEqually(1, 2)).toEqual([1, 0]);
  });

  it("ownership % splits always sum to the total", () => {
    const cases: [number, number[]][] = [
      [99_99, [50, 30, 20]],
      [1_000_01, [33.33, 33.33, 33.34]],
      [6_000_000, [25, 25, 25, 25]],
      [12_345, [12.5, 37.5, 50]],
      [7, [33.33, 33.33, 33.34]],
    ];
    for (const [total, pcts] of cases) {
      const parts = allocatePaise(total, pcts);
      expect(sum(parts), `${total} by ${pcts}`).toBe(total);
      parts.forEach((p, i) => expect(Math.abs(p - (total * pcts[i]) / 100)).toBeLessThan(1));
    }
  });

  it("gives the leftover paise to the largest remainders, deterministically", () => {
    // 50/30/20 of ₹99.99: exact 4999.5 / 2999.7 / 1999.8 paise. Floors sum to
    // 9997; the 2 leftover paise go to the largest remainders (.8, then .7).
    expect(allocatePaise(9999, [50, 30, 20])).toEqual([4999, 3000, 2000]);
    expect(allocatePaise(9999, [50, 30, 20])).toEqual(allocatePaise(9999, [50, 30, 20]));
  });

  it("handles negative totals, zero weights and empty input", () => {
    expect(allocatePaise(-10_000, [1, 1, 1])).toEqual([-3334, -3333, -3333]);
    expect(allocatePaise(100, [0, 0])).toEqual([50, 50]);
    expect(allocatePaise(100, [])).toEqual([]);
  });
});

describe("equalPercentages", () => {
  it("sums to exactly 100", () => {
    expect(equalPercentages(3)).toEqual([33.34, 33.33, 33.33]);
    for (const n of [1, 2, 3, 6, 7, 9]) expect(Math.round(sum(equalPercentages(n)) * 100)).toBe(10_000);
  });
});

describe("displayRupees", () => {
  it("rounds half away from zero", () => {
    expect(displayRupees(2080950)).toBe(20810);
    expect(displayRupees(512540)).toBe(5125);
    expect(displayRupees(-150)).toBe(-2);
  });
});
