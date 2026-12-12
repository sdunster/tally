import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import HeaderMenu, { MenuItem } from "./HeaderMenu";

function open(onClick = () => {}) {
  render(
    <>
      <HeaderMenu>
        <MenuItem onClick={onClick}>Copy minutes</MenuItem>
      </HeaderMenu>
      <button type="button">Outside</button>
    </>,
  );
  const menu = screen.getByText("⋯").closest("details")!;
  menu.open = true;
  return menu;
}

describe("HeaderMenu", () => {
  it("stays open for a click in it that takes the focus nowhere, as in Safari", () => {
    const onClick = vi.fn();
    const menu = open(onClick);
    const item = screen.getByText("Copy minutes");
    fireEvent.pointerDown(item);
    fireEvent.blur(screen.getByText("⋯"), { relatedTarget: null });
    expect(menu.open).toBe(true);
    fireEvent.click(item);
    expect(onClick).toHaveBeenCalledOnce();
    expect(menu.open).toBe(false);
  });

  it("closes for a press outside, the focus leaving and Escape", () => {
    const menu = open();
    const outside = screen.getByText("Outside");
    fireEvent.pointerDown(outside);
    expect(menu.open).toBe(false);
    menu.open = true;
    fireEvent.blur(screen.getByText("⋯"), { relatedTarget: outside });
    expect(menu.open).toBe(false);
    menu.open = true;
    fireEvent.keyDown(screen.getByText("Copy minutes"), { key: "Escape" });
    expect(menu.open).toBe(false);
  });
});
