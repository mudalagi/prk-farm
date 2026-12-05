import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NotificationsButton } from "../notifications-button";

afterEach(cleanup);

describe("NotificationsButton", () => {
  it("opens a panel with an empty state", () => {
    render(<NotificationsButton items={[]} />);
    const bell = screen.getByRole("button", { name: "Notifications" });
    expect(bell.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(bell);
    expect(screen.getByRole("dialog", { name: "Notifications" }).textContent).toMatch(/all caught up/);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(bell);
  });

  it("lists pending invitations with their action", () => {
    render(
      <NotificationsButton
        items={[{ id: "i1", text: "You've been invited to join Hill Farm.", href: "/auth/accept-invite?token=t", action: "Accept Hill Farm" }]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Notifications (1 new)" }));
    expect(screen.getByRole("link", { name: "Accept Hill Farm" }).getAttribute("href")).toBe("/auth/accept-invite?token=t");
  });
});
