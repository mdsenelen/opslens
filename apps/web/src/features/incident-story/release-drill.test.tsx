import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReleaseDrill } from "./release-drill";

const minutes = (n: number) => {
  for (let i = 0; i < n; i++) act(() => vi.advanceTimersByTime(1000));
};

describe("ReleaseDrill", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("lets the visitor ship, see the alert, roll back and recover, without calling the server", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<ReleaseDrill />);
    const button = screen.getByRole("button", { name: "Ship a bad release" });
    button.focus();
    fireEvent.click(button);
    minutes(5);

    expect(screen.getByRole("status")).toHaveTextContent("Alert: Checkout API started failing 2 minutes after v2.15.0 shipped. Roll it back?");
    expect(button).toHaveTextContent("Roll back to v2.14.3");
    fireEvent.click(button);
    minutes(6);

    expect(screen.getByRole("status")).toHaveTextContent("Checkout failed for 5 minutes.");
    // One button throughout, so keyboard focus is never lost.
    expect(button).toHaveTextContent("Try it again");
    expect(button).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores clicks while there is nothing to decide", () => {
    render(<ReleaseDrill />);
    const button = screen.getByRole("button");
    fireEvent.click(button);
    minutes(1);
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveTextContent("Watching the numbers…");
  });

  it("finishes by itself when the visitor walks away", () => {
    render(<ReleaseDrill />);
    fireEvent.click(screen.getByRole("button"));
    minutes(25);
    expect(screen.getByRole("status")).toHaveTextContent("A colleague rolled it back in the end.");
  });
});
