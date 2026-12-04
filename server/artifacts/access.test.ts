import { afterEach, describe, expect, it } from "vitest";
import { createArtifacts } from "./service.ts";
import { applyIncludedArtifactsMessage, artifactsAvailable, artifactsEnabled, HOME_NOT_OFFERED_MS, noteHomeOffered } from "./access.ts";

const HOME = { adminOrigin: "https://admin.test", machineId: "cloud-1", bootstrapSecret: "s".repeat(43) };
afterEach(() => {
  applyIncludedArtifactsMessage({ type: "duskbot:included-artifacts", access: null });
  noteHomeOffered(true);
});

describe("the Artifacts switch", () => {
  it("is on by default, and DUSK_ARTIFACTS=0 is the off switch", () => {
    expect(artifactsEnabled({})).toBe(true);
    expect(artifactsEnabled({ DUSK_ARTIFACTS: "1" })).toBe(true);
    expect(artifactsEnabled({ DUSK_ARTIFACTS: "0" })).toBe(false);
    expect(artifactsAvailable(null, {})).toBe(true);
    expect(artifactsAvailable(null, { DUSK_ARTIFACTS: "0" })).toBe(false);
  });

  it("hides Artifacts on a desktop whose account service offers none, and shows them again when one is handed over", () => {
    applyIncludedArtifactsMessage({ type: "duskbot:included-artifacts", access: null, offered: false });
    expect(artifactsAvailable(null, {})).toBe(false);
    // signed out is not "not offered": the tool still tells the person to sign in
    applyIncludedArtifactsMessage({ type: "duskbot:included-artifacts", access: null });
    expect(artifactsAvailable(null, {})).toBe(true);
  });

  it("hides Artifacts on a Cloud home after the account service says none, until it is time to ask again", () => {
    const now = Date.now();
    noteHomeOffered(false, now);
    expect(artifactsAvailable(HOME, {})).toBe(false);
    noteHomeOffered(false, now - HOME_NOT_OFFERED_MS - 1);
    expect(artifactsAvailable(HOME, {})).toBe(true);
    noteHomeOffered(false, now);
    noteHomeOffered(true);
    expect(artifactsAvailable(HOME, {})).toBe(true);
  });

  it("a Cloud home asks the account service once at start, and hides Artifacts when it offers none", async () => {
    let asked = 0;
    const fetch = async () => { asked++; return Response.json({ error: "not_found" }, { status: 404 }); };
    createArtifacts({ cloudHome: HOME, fetch: fetch as typeof globalThis.fetch, botName: () => "Nova", post: () => null });
    await expect.poll(() => artifactsAvailable(HOME, {})).toBe(false);
    expect(asked).toBe(1);
  });
});
