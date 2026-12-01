import { describe, expect, it, vi } from "vitest";
import { COMEBACK_DELAY_MS, createComebackTrigger, offerAllowed, releasesSince } from "./lapsed-cloud";
import type { Release } from "../../shared/release-notes";

const release = (version: string, date: string | undefined, title?: string, items: Release["items"] = []): Release => ({ version, ...(date ? { date } : {}), ...(title ? { title } : {}), items });
const RELEASES = [
  release("0.2.38", "2026-11-30", "Delete side chats"),
  release("0.2.37", "2026-11-29", "Side chats"),
  release("0.2.34", "2026-11-29", undefined, [{ text: "A fix", area: "all", kind: "fixed" }, { text: "Photos arrive as pictures", area: "all", kind: "new" }]),
  release("0.2.33", "2026-11-27", undefined, []),
  release("0.2.32", "2026-11-24", "Fresh chats"),
  release("0.2.31", "2026-11-20", "Bots that sound like a person"),
  release("0.2.30", undefined, "No date"),
];

describe("what shipped since the cloud stopped", () => {
  it("lists only releases after the day it stopped, newest first, each as one line", () => {
    const { shown, more } = releasesSince(RELEASES, Date.UTC(2026, 10, 24, 18), 10);
    expect(shown.map((entry) => entry.version)).toEqual(["0.2.38", "0.2.37", "0.2.34"]);
    expect(shown[2]!.title, "no title: its first new item").toBe("Photos arrive as pictures");
    expect(more).toBe(0);
  });

  it("keeps to the limit and counts the rest", () => {
    const { shown, more } = releasesSince(RELEASES, Date.UTC(2026, 10, 1), 2);
    expect(shown.map((entry) => entry.version)).toEqual(["0.2.38", "0.2.37"]);
    expect(more).toBe(3);
  });

  it("says nothing when the stop is unknown or nothing shipped since", () => {
    expect(releasesSince(RELEASES, null)).toEqual({ shown: [], more: 0 });
    expect(releasesSince(RELEASES, Date.UTC(2026, 11, 1))).toEqual({ shown: [], more: 0 });
  });
});

describe("the come-back offer", () => {
  it("is only for a plan that ended: never a failed payment or a trial that ended unpaid", () => {
    expect(offerAllowed("ended")).toBe(true);
    expect(offerAllowed("payment")).toBe(false);
    expect(offerAllowed("trial")).toBe(false);
  });

  it("reveals by itself after about 7 seconds on the screen, once", () => {
    vi.useFakeTimers();
    const reveal = vi.fn();
    const trigger = createComebackTrigger({ reveal });
    vi.advanceTimersByTime(COMEBACK_DELAY_MS - 1);
    expect(reveal).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(reveal).toHaveBeenCalledTimes(1);
    trigger.touch();
    vi.advanceTimersByTime(COMEBACK_DELAY_MS);
    expect(reveal, "once per screen").toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("reveals at once when the person engages, and never after it was stopped", () => {
    vi.useFakeTimers();
    const reveal = vi.fn();
    const trigger = createComebackTrigger({ reveal });
    vi.advanceTimersByTime(1_000);
    trigger.touch();
    expect(reveal).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(COMEBACK_DELAY_MS);
    expect(reveal).toHaveBeenCalledTimes(1);
    const stopped = vi.fn();
    createComebackTrigger({ reveal: stopped }).stop();
    vi.advanceTimersByTime(COMEBACK_DELAY_MS * 2);
    expect(stopped).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
