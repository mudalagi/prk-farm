import { test, expect } from "@playwright/test";

// Item 24 in a real browser: keyboard focus draws a visible outline on
// buttons and links (it used to be removed globally for buttons).
// /preview/dashboard needs no database.
test("keyboard focus is visible", async ({ page }) => {
  await page.goto("/preview/dashboard");
  const seen: { tag: string; style: string; width: number }[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    seen.push(
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const cs = getComputedStyle(el);
        return { tag: el.tagName, style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
      }),
    );
  }
  const interactive = seen.filter((s) => s.tag === "A" || s.tag === "BUTTON");
  expect(interactive.length).toBeGreaterThan(0);
  for (const s of interactive) {
    expect(s.style, `${s.tag} outline`).not.toBe("none");
    expect(s.width).toBeGreaterThanOrEqual(2);
  }
});
