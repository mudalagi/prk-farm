import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DownloadReportPdf } from "../download-report-pdf";

afterEach(cleanup);

describe("DownloadReportPdf", () => {
  it("prints the period's report from a hidden frame instead of navigating", async () => {
    render(<DownloadReportPdf reportHref="/reports?preset=last-month">Download PDF</DownloadReportPdf>);
    const link = screen.getByText("Download PDF").closest("a")!;
    // Without JS (or in a new tab) it still works: the report prints on load.
    expect(link.getAttribute("href")).toBe("/reports?preset=last-month&print=1");

    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);

    const frame = document.querySelector("iframe")!;
    expect(frame.getAttribute("src")).toBe("/reports?preset=last-month");
    const print = vi.fn();
    Object.defineProperty(frame, "contentWindow", {
      value: { print, focus: vi.fn(), addEventListener: vi.fn(), document: { fonts: { ready: Promise.resolve() } } },
    });
    fireEvent.load(frame);
    await vi.waitFor(() => expect(print).toHaveBeenCalled());
  });

  it("lets modified clicks open the report normally", () => {
    render(<DownloadReportPdf reportHref="/reports?preset=last-month">Download PDF</DownloadReportPdf>);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true });
    screen.getByText("Download PDF").closest("a")!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
  });
});
