"use client";

import { useState } from "react";

type Props = {
  /** The report for the period, e.g. "/reports?preset=last-month". */
  reportHref: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
};

// "Download PDF" for a report period without leaving the current page: it
// loads the report (which has print styles hiding the app chrome) in a
// hidden frame and opens the print dialog from the click, which is the same
// output as the Reports page's "Save as PDF". If the frame can't print
// (blocked, or it fails), it falls back to opening the report with ?print=1,
// which prints on load.
export function DownloadReportPdf({ reportHref, className, style, children }: Props) {
  const [busy, setBusy] = useState(false);
  const sep = reportHref.includes("?") ? "&" : "?";
  const fallbackHref = `${reportHref}${sep}print=1`;

  function onClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // new tab: normal link
    e.preventDefault();
    if (busy) return;
    setBusy(true);

    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
    const cleanup = () => {
      frame.remove();
      setBusy(false);
    };
    frame.onload = async () => {
      const win = frame.contentWindow;
      try {
        if (!win) throw new Error("no frame window");
        await win.document.fonts?.ready;
        win.addEventListener("afterprint", () => setTimeout(cleanup, 0), { once: true });
        win.focus();
        win.print();
        // Browsers without afterprint (or that return immediately).
        setTimeout(cleanup, 60_000);
      } catch {
        cleanup();
        window.location.assign(fallbackHref);
      }
    };
    frame.src = reportHref;
    document.body.appendChild(frame);
  }

  return (
    <a href={fallbackHref} onClick={onClick} className={className} style={style} aria-busy={busy}>
      {busy ? "Preparing PDF…" : children}
    </a>
  );
}
