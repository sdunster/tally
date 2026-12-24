import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import MediaImage from "./MediaImage";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const asked = () =>
  screen.getAllByRole("img").filter((i) => i.hasAttribute("src"));

test("loads four at a time, the next as each finishes", () => {
  render(
    [1, 2, 3, 4, 5, 6].map((n) => (
      <MediaImage key={n} src={`/media/${n}`} alt={`${n}`} />
    )),
  );
  expect(asked()).toHaveLength(4);
  fireEvent.load(screen.getByAltText("1"));
  expect(asked()).toHaveLength(5);
  fireEvent.error(screen.getByAltText("2"));
  expect(asked()).toHaveLength(6);
});

test("tries one that fails again, then gives up", () => {
  render(<MediaImage src="/media/a" alt="a" />);
  for (let i = 0; i < 4; i++) {
    const before = screen.getByAltText("a");
    expect(before).toHaveAttribute("src");
    fireEvent.error(before);
    act(() => void vi.advanceTimersByTime(12_000));
    expect(screen.getByAltText("a")).not.toBe(before);
  }
  const last = screen.getByAltText("a");
  expect(last).toHaveAttribute("src");
  fireEvent.error(last);
  act(() => void vi.advanceTimersByTime(60_000));
  expect(screen.getByAltText("a")).toBe(last);
});

test("ones taken away make room, and urgent ones don't wait", () => {
  const four = [1, 2, 3, 4].map((n) => (
    <MediaImage key={n} src={`/media/${n}`} alt={`${n}`} />
  ));
  const fifth = <MediaImage key="5" src="/media/5" alt="5" />;
  const { rerender } = render([
    ...four,
    fifth,
    <MediaImage key="u" urgent src="/media/u" alt="u" />,
  ]);
  expect(screen.getByAltText("5")).not.toHaveAttribute("src");
  expect(screen.getByAltText("u")).toHaveAttribute("src");
  rerender([fifth]);
  expect(screen.getByAltText("5")).toHaveAttribute("src");
});
