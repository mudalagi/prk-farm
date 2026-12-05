// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

// Item 20: muted text tokens meet WCAG AA (4.5:1) in both themes, and no UI
// label is smaller than 11px. Reads the real tokens from globals.css.

const ROOT = path.resolve(__dirname, "../../..");
const css = readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");

function block(selector: string): string {
  const i = css.indexOf(`${selector} {`);
  return css.slice(i, css.indexOf("}", i));
}
function token(selector: string, name: string): string {
  const m = new RegExp(`^\\s*--${name}:\\s*([^;]+);`, "m").exec(block(selector));
  if (!m) throw new Error(`${name} not in ${selector}`);
  return m[1].trim();
}

function linearFromOklch(L: number, C: number, h: number): number[] {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => Math.min(1, Math.max(0, v)));
}
function luminance(color: string): number {
  let rgb: number[];
  if (color.startsWith("#")) {
    rgb = [1, 3, 5].map((i) => {
      const c = parseInt(color.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  } else {
    const [L, C, h] = (color.match(/[\d.]+/g) ?? []).map(Number);
    rgb = linearFromOklch(L, C, h);
  }
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe("muted text contrast (WCAG AA)", () => {
  for (const [theme, sel] of [["light", ":root"], ["dark", ':root[data-theme="dark"]']] as const) {
    for (const fg of ["ink-2", "ink-3", "ink-4"]) {
      for (const bg of ["bg", "card", "surface-2"]) {
        it(`${theme}: --${fg} on --${bg} ≥ 4.5:1`, () => {
          expect(contrast(token(sel, fg), token(sel, bg))).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }

  it("the live-site case: muted text on #F1EFE8", () => {
    expect(token(":root", "bg")).toBe("#F1EFE8");
    expect(contrast(token(":root", "ink-4"), "#F1EFE8")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("label size", () => {
  it(".eyebrow and .section-label are at least 11px", () => {
    for (const sel of [".eyebrow", ".section-label"]) {
      const size = Number(/font-size:\s*(\d+(?:\.\d+)?)px/.exec(block(sel))?.[1]);
      expect(size, sel).toBeGreaterThanOrEqual(11);
    }
  });

  it("no UI text is set below 11px", () => {
    const files = execSync("git ls-files src", { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .filter((f) => /\.(tsx|css)$/.test(f) && !f.includes("__tests__"));
    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(path.join(ROOT, f), "utf8");
      for (const m of src.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)\b|text-\[(\d+(?:\.\d+)?)px\]|font-size:\s*(\d+(?:\.\d+)?)px/g)) {
        const px = Number(m[1] ?? m[2] ?? m[3]);
        if (px < 11) offenders.push(`${f}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("focus visibility", () => {
  it("never removes the outline for keyboard focus", () => {
    expect(css).not.toMatch(/button:focus\s*[,{][^}]*outline:\s*none/);
    expect(css).toMatch(/:focus-visible\s*\{\s*outline:\s*2px solid var\(--accent\) !important/);
  });

  it("the focus ring colour has ≥ 3:1 contrast on the page in both themes", () => {
    expect(contrast(token(":root", "accent"), token(":root", "bg"))).toBeGreaterThanOrEqual(3);
    const dark = ':root[data-theme="dark"]';
    expect(contrast(token(dark, "accent"), token(dark, "bg"))).toBeGreaterThanOrEqual(3);
  });

  it("text fields keep a solid ring instead", () => {
    expect(block(".input-warm:focus")).toMatch(/box-shadow:\s*0 0 0 2px var\(--accent\)/);
  });
});
