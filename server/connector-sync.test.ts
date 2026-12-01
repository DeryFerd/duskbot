import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createConnectorSync } from "./connector-sync.ts";

const URL = "https://connect.composio.example/mcp";
let dir: string;
let clock: number;

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "connector-sync-")); clock = 1_000; });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function holderSync() {
  return createConnectorSync({
    dataDir: dir,
    config: () => ({ mcpServers: { notion: { type: "http", url: URL, headers: {}, enabled: true } } }) as never,
    mcpConfig: {} as never,
    mcpOAuth: { syncRole: () => ({ role: "holder", access: "a1" }) } as never,
    place: { id: "here", label: "Here" },
    now: () => clock,
  });
}

describe("connector sync sign-in times", () => {
  it("stamps a sign-in made here when it is made, not when sync first sees the connector", () => {
    const sync = holderSync();
    expect(sync.list().servers[0]!.signIn.signedInAt).toBe(1_000);
    clock = 5_000;
    sync.signedIn(URL);
    expect(sync.list().servers[0]!.signIn.signedInAt).toBe(5_000);
  });
});
