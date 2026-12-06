import { describe, expect, it } from "vitest";
import { recoverDesktopOwner } from "./desktop-owner";
import type { SessionState } from "./session";

const refused: SessionState = { kind: "unauthenticated", error: "unauthorized: this browser is not signed in" };
const owner = { kind: "loopback" } as SessionState;
const noWait = () => Promise.resolve();

describe("recoverDesktopOwner", () => {
  it("pairs as before when the page is not the desktop app's own server", async () => {
    expect(await recoverDesktopOwner(undefined, async () => owner, noWait)).toBe("pair");
    expect(await recoverDesktopOwner({ ownerResync: async () => null }, async () => owner, noWait)).toBe("pair");
  });

  it("hands the key over again and opens once the server lets the window in", async () => {
    let sent = 0;
    const reads = [refused, owner];
    const result = await recoverDesktopOwner({ ownerResync: async () => { sent++; return true; } }, async () => reads.shift() ?? owner, noWait);
    expect(result).toBe(owner);
    expect(sent).toBe(2);
  });

  it("gives up after a few tries, so the window offers a restart instead of a pairing form", async () => {
    let sent = 0;
    const result = await recoverDesktopOwner({ ownerResync: async () => { sent++; return false; } }, async () => refused, noWait);
    expect(result).toBe("refused");
    expect(sent).toBe(4);
  });

  it("keeps trying when main's channel fails", async () => {
    const reads = [refused, owner];
    const result = await recoverDesktopOwner({ ownerResync: () => Promise.reject(new Error("gone")) }, async () => reads.shift() ?? owner, noWait);
    expect(result).toBe(owner);
  });
});
