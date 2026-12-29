import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MutationFieldError } from "../../lib/relayErrors";
import { MeetingSession } from "./session";
import { useTopicText } from "./useTopicText";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const wait = async (seconds: number) => {
  // A second at a time, so what each render schedules is run.
  for (let i = 0; i < seconds; i++)
    await act(() => vi.advanceTimersByTimeAsync(1000));
};

function open(saveText: MeetingSession["saveText"]) {
  const session = new MeetingSession({} as never, "m1", "u1");
  session.saveText = saveText;
  const say = vi.fn();
  const show = (remote: string) =>
    renderHook(() => useTopicText(session, "t1", remote, say));
  return { session, say, show };
}

describe("text that can't be saved", () => {
  it("isn't sent again after a refusal, until it is changed", async () => {
    const save = vi.fn(async () => {
      throw new MutationFieldError([
        { message: "Gone", extensions: { code: "NOT_FOUND" } } as never,
      ]);
    });
    const { say, show } = open(save);
    const { result } = show("a");
    act(() => result.current.dispatch({ type: "edit", text: "ab" }));
    await wait(60);
    expect(save).toHaveBeenCalledTimes(1);
    expect(say).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("Not saved yet");

    act(() => result.current.dispatch({ type: "edit", text: "abc" }));
    await wait(5);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("is sent again when the network failed", async () => {
    const save = vi
      .fn<MeetingSession["saveText"]>()
      .mockRejectedValueOnce(
        new Error("Failed to fetch", { cause: new TypeError("offline") }),
      )
      .mockResolvedValue();
    const { result } = open(save).show("a");
    act(() => result.current.dispatch({ type: "edit", text: "ab" }));
    await wait(30);
    expect(save).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("Saved");
  });
});

describe("a topic that goes and comes back with text unsaved", () => {
  const typed = async () => {
    const save = vi.fn<MeetingSession["saveText"]>(() => new Promise(() => {}));
    const opened = open(save);
    const first = opened.show("a");
    act(() => first.result.current.dispatch({ type: "edit", text: "mine" }));
    first.unmount();
    save.mockClear();
    return { ...opened, save };
  };

  it("asks before replacing what someone else wrote meanwhile", async () => {
    const { save, show } = await typed();
    const again = show("theirs");
    await wait(5);
    expect(again.result.current.state).toMatchObject({
      text: "mine",
      conflict: true,
    });
    expect(save).not.toHaveBeenCalled();

    // Still so if it goes again before that is decided.
    again.unmount();
    const { result } = show("theirs");
    expect(result.current.state.conflict).toBe(true);
    act(() => result.current.dispatch({ type: "keepMine" }));
    await wait(5);
    expect(save).toHaveBeenCalledWith("t1", "theirs", "mine");
  });

  it("goes on saving if nobody has", async () => {
    const { save, show } = await typed();
    show("a");
    await wait(5);
    expect(save).toHaveBeenCalledWith("t1", "a", "mine");
  });
});
