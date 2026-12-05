/* eslint-disable @next/next/no-html-link-for-pages -- plain anchors stand in for <Link> here; the guard handles both */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

let pathname = "/groups/g1/expenses/new";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { DISCARD_PROMPT, UnsavedChangesProvider } from "../unsaved-changes";

function Page() {
  return (
    <>
      <form data-guard="expense">
        <input aria-label="Description" />
        <input aria-label="Search" data-guard-ignore />
      </form>
      <a href="/groups">Groups</a>
      <a href="/timeline">Timeline</a>
    </>
  );
}

function setup() {
  pathname = "/groups/g1/expenses/new";
  window.history.replaceState({}, "", pathname);
  return render(
    <UnsavedChangesProvider>
      <Page />
    </UnsavedChangesProvider>,
  );
}

const click = (name: string) => {
  const link = screen.getByText(name);
  const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  link.dispatchEvent(ev);
  return ev;
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("unsaved changes guard", () => {
  it("doesn't prompt when nothing was typed", () => {
    const confirm = vi.spyOn(window, "confirm");
    setup();
    click("Groups");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("asks 'Discard changes?' on in-app navigation and stays if cancelled", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    setup();
    fireEvent.input(screen.getByLabelText("Description"), { target: { value: "Diesel" } });
    const ev = click("Groups");
    expect(confirm).toHaveBeenCalledWith(DISCARD_PROMPT);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("lets the user leave after confirming", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    setup();
    fireEvent.input(screen.getByLabelText("Description"), { target: { value: "Diesel" } });
    expect(click("Timeline").defaultPrevented).toBe(false);
  });

  it("guards tab close / reload with beforeunload", () => {
    setup();
    fireEvent.input(screen.getByLabelText("Description"), { target: { value: "x" } });
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("guards the Back button with a sentinel history entry", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const push = vi.spyOn(window.history, "pushState");
    setup();
    fireEvent.input(screen.getByLabelText("Description"), { target: { value: "x" } });
    expect(push).toHaveBeenCalledTimes(1); // sentinel
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
    });
    expect(confirm).toHaveBeenCalledWith(DISCARD_PROMPT);
    expect(push).toHaveBeenCalledTimes(2); // re-armed after "Cancel"
  });

  it("ignores inputs marked data-guard-ignore (e.g. search boxes)", () => {
    const confirm = vi.spyOn(window, "confirm");
    setup();
    fireEvent.input(screen.getByLabelText("Search"), { target: { value: "kir" } });
    click("Groups");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("clears after the URL changes (e.g. a successful save)", () => {
    const confirm = vi.spyOn(window, "confirm");
    const view = setup();
    fireEvent.input(screen.getByLabelText("Description"), { target: { value: "x" } });
    pathname = "/groups/g1";
    view.rerender(
      <UnsavedChangesProvider>
        <Page />
      </UnsavedChangesProvider>,
    );
    window.history.replaceState({}, "", pathname);
    click("Timeline");
    expect(confirm).not.toHaveBeenCalled();
  });
});
