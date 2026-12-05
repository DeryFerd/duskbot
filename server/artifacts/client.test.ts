import { describe, expect, it } from "vitest";
import { createArtifactsClient } from "./client.ts";

const access = () => ({ kind: "desktop" as const, url: "http://127.0.0.1:5410", token: "t", expiresAt: Date.now() + 3_600_000 });
const answering = (status: number, body: unknown): typeof fetch => async () => Response.json(body, { status });

describe("artifacts client failures", () => {
  it("reports an artifact quota as a limit the model should tell the person about", async () => {
    const artifacts = createArtifactsClient({ access, fetch: answering(403, { error: "quota_exceeded", message: "You have reached the free plan's 100 artifacts. Move some to the trash or upgrade." }) });
    const out = await artifacts.create({ title: "x", kind: "doc", format: "pm", content: "x", botName: "Nova" });
    expect(out).toEqual({ ok: false, reason: "limit", message: "You have reached the free plan's 100 artifacts. Move some to the trash or upgrade. Nothing was saved. Tell the person; trying again won't help until they make room." });
  });

  it("still reports other refusals as refused", async () => {
    const artifacts = createArtifactsClient({ access, fetch: answering(403, { error: "not_owner", message: "A bot can change only this account's own artifacts." }) });
    expect(await artifacts.update("a".padEnd(22, "b"), { content: "x", botName: "Nova" })).toMatchObject({ ok: false, reason: "refused" });
  });
});
