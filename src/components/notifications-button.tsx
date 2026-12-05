"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { I } from "@/components/ui/icons";

export type NotificationItem = { id: string; text: string; href: string; action: string };

// The Overview bell. Today the only notifications are pending invitations
// to other tenants; with none, the panel says so. Escape or a click outside
// closes it and returns focus to the bell.
export function NotificationsButton({ items }: { items: NotificationItem[] }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (refocus: boolean) => {
      setOpen(false);
      if (refocus) buttonRef.current?.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const count = items.length;
  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button
        ref={buttonRef}
        type="button"
        className="btn btn-ghost"
        style={{ width: 40, padding: 0, position: "relative" }}
        aria-label={count ? `Notifications (${count} new)` : "Notifications"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <I.bell size={16} />
        {count > 0 && (
          <span
            aria-hidden
            style={{
              position: "absolute",
              top: 6,
              right: 7,
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: "var(--accent)",
            }}
          />
        )}
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Notifications"
          className="card"
          style={{
            position: "absolute",
            right: 0,
            top: "calc(100% + 8px)",
            width: 300,
            padding: 14,
            zIndex: 40,
            boxShadow: "var(--shadow-md)",
          }}
        >
          <div className="eyebrow" style={{ marginBottom: 10 }}>
            Notifications
          </div>
          {count === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--ink-3)" }}>You&rsquo;re all caught up.</p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
              {items.map((n) => (
                <li key={n.id} style={{ fontSize: 13, color: "var(--ink-2)" }}>
                  <div style={{ marginBottom: 6 }}>{n.text}</div>
                  <Link href={n.href} className="btn btn-accent" style={{ height: 30, fontSize: 12 }}>
                    {n.action}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
