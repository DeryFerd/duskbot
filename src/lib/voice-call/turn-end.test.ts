import { describe, expect, it } from "vitest";
import { TURN_QUIET_MS, turnQuietMs } from "./turn-end";

describe("turnQuietMs", () => {
  it("lets a question go at once", () => {
    expect(turnQuietMs("What's the weather tomorrow?")).toBe(TURN_QUIET_MS.asked);
    expect(turnQuietMs("Stop!")).toBe(TURN_QUIET_MS.asked);
    expect(turnQuietMs("¿Qué hora es?")).toBe(TURN_QUIET_MS.asked);
  });

  it("gives a finished sentence a short beat", () => {
    expect(turnQuietMs("Book a table for two.")).toBe(TURN_QUIET_MS.sentence);
    expect(turnQuietMs('He said "fine."')).toBe(TURN_QUIET_MS.sentence);
  });

  it("waits out a breath when the words have no ending", () => {
    expect(turnQuietMs("remind me to call mom tomorrow")).toBe(TURN_QUIET_MS.open);
    expect(turnQuietMs("I was thinking...")).toBe(TURN_QUIET_MS.open);
  });

  it("waits longest after a trailing and or um, punctuated or not", () => {
    expect(turnQuietMs("book a table for two and")).toBe(TURN_QUIET_MS.unfinished);
    expect(turnQuietMs("So, um.")).toBe(TURN_QUIET_MS.unfinished);  });
});
