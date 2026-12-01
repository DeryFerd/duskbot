import { describe, expect, it, vi } from "vitest";
import { parseOwnClouds } from "../account/account-client";
import { lapsedOf } from "./LapsedPlace";

vi.mock("@/lib/release-notes", () => ({ PHONE_AREAS: ["phone", "server"], useReleases: () => [] }));

const ORIGIN = "https://dusk-u-1a2b3c4d5e6f.dusk.cloud";
const record = { origin: ORIGIN };
const entry = (over: Record<string, unknown>) => ({ id: "c-home", name: "My Cloud", role: "owner", teamId: null, status: "ready", origin: ORIGIN, primary: true, ...over });

describe("a saved place that is a paused cloud of the account in use", () => {
  it("reads an ended cloud's kept day and its stop, and a failed payment's or unpaid trial's", () => {
    const ended = parseOwnClouds([entry({ status: "ended", deleteAfter: 1_900_000_000_000, stoppedAt: 1_800_000_000_000 })]);
    expect(lapsedOf(record, ended)).toEqual({ kind: "ended", deleteAt: 1_900_000_000_000, stoppedAt: 1_800_000_000_000 });
    const unpaid = parseOwnClouds([entry({ status: "payment_problem", payment: { fixBy: 1_900_000_000_000 }, stoppedAt: 1_800_000_000_000 })]);
    expect(lapsedOf(record, unpaid)).toEqual({ kind: "payment", deleteAt: 1_900_000_000_000, stoppedAt: 1_800_000_000_000 });
    const trial = parseOwnClouds([entry({ status: "payment_problem", payment: { fixBy: 1_900_000_000_000, trial: true } })]);
    expect(lapsedOf(record, trial)?.kind).toBe("trial");
  });

  it("is none for a cloud that runs, sleeps or is another place's", () => {
    for (const status of ["ready", "stopped", "setting_up"]) expect(lapsedOf(record, parseOwnClouds([entry({ status })])), status).toBeNull();
    expect(lapsedOf({ origin: "https://other.dusk.cloud" }, parseOwnClouds([entry({ status: "ended" })]))).toBeNull();
  });
});
