import { afterEach, describe, expect, it } from "vitest";
import { ARTIFACT_LIMITS } from "../../../../shared/artifacts.ts";
import { LIVE_MAX_MESSAGE_BYTES } from "../live/hocuspocus.ts";
import { client, startFixture, type Fixture } from "../test-harness.ts";
import { OBJECT_MAX_BYTES } from "./service.ts";

const DAY = 86_400_000;
const HTML = "<!doctype html><h1>One</h1>";

let f: Fixture;
afterEach(async () => { await f?.close(); });

async function owner() {
  const person = client(f);
  await person.signIn("acct_owner", { email: "acct_owner@qa.dusk.test", name: "acct_owner", createdAt: Date.now() - 2 * DAY });
  return person;
}

describe("artifact versions", () => {
  it("keeps the store's per-object limit above the largest blob a version writes", () => {
    expect(OBJECT_MAX_BYTES).toBeGreaterThanOrEqual(ARTIFACT_LIMITS.docStateBytes + LIVE_MAX_MESSAGE_BYTES);
    expect(OBJECT_MAX_BYTES).toBeGreaterThanOrEqual(ARTIFACT_LIMITS.appSourceBytes);
  });

  it("never prunes the version a link is pinned to", async () => {
    f = await startFixture();
    const person = await owner();
    const id = (await person.call("POST", "/v1/artifacts", { body: { title: "Site", kind: "app", format: "html", content: HTML } })).body.artifact.id as string;
    expect((await person.call("PUT", `/v1/artifacts/${id}/share`, { body: { level: "link", pinnedVersion: 1 } })).status).toBe(200);
    for (let i = 0; i < ARTIFACT_LIMITS.versionsKept + 5; i++) {
      expect((await person.call("POST", `/v1/artifacts/${id}/versions`, { body: { content: `<p>${i}</p>` } })).status).toBe(201);
    }
    const viewer = await client(f).call("GET", `/v1/artifacts/${id}`);
    expect(viewer.status).toBe(200);
    expect(viewer.body).toMatchObject({ version: { n: 1 }, content: HTML });
    const kept = (await f.repo.versionsOf(id)).map(version => version.n);
    expect(kept).toContain(1);
    expect(kept).not.toContain(2);
  });
});
