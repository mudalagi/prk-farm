"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { BALANCE_BASIS_COOKIE, BASIS_LABEL, type BalanceBasis } from "@/lib/balance-summary";

/** Remember the basis for the sidebar, Overview and Balances, then re-render. */
export function useSetBalanceBasis() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const set = (basis: BalanceBasis) => {
    document.cookie = `${BALANCE_BASIS_COOKIE}=${basis}; path=/; max-age=31536000; samesite=lax`;
    startTransition(() => router.refresh());
  };
  return { set, pending };
}

// The "Simplified" / "Actual" label next to owe / owed totals. Clicking it
// switches basis everywhere (same preference as the Balances page toggle).
export function BalanceBasisToggle({
  basis,
  className,
  style,
}: {
  basis: BalanceBasis;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { set, pending } = useSetBalanceBasis();
  const other: BalanceBasis = basis === "simplified" ? "actual" : "simplified";
  return (
    <button
      type="button"
      className={className}
      aria-label={`Showing ${BASIS_LABEL[basis]} balances. Switch to ${BASIS_LABEL[other]}`}
      title={
        basis === "simplified"
          ? "Simplified: after minimising transfers within each group. Click for Actual (raw pairwise balances)."
          : "Actual: raw pairwise balances. Click for Simplified (after minimising transfers)."
      }
      aria-busy={pending}
      onClick={() => set(other)}
      style={{
        background: "none",
        border: "none",
        padding: 0,
        cursor: "pointer",
        color: "inherit",
        // Without a class, look like the surrounding label; with one (e.g.
        // "eyebrow"), let the class set the type.
        ...(className ? null : { font: "inherit", letterSpacing: "inherit", textTransform: "inherit" as const }),
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        opacity: pending ? 0.6 : 1,
        ...style,
      }}
    >
      {BASIS_LABEL[basis]}
      <span aria-hidden>⇄</span>
    </button>
  );
}
