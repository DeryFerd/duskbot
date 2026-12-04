import { describe, expect, it } from "vitest";

import { createApi, type Transport } from "./api";
import type { ArtifactListItem, PendingInvite } from "./contract";
import { joinAccepted, withoutInvite } from "./invites";

const invite = (id: string): PendingInvite => ({ id, artifact: { id: `a_${id}`, title: id, kind: "doc", format: "pm" }, from: { name: "Maya" }, role: "viewer", createdAt: 1 });
const item = (id: string) => ({ id, title: id }) as ArtifactListItem;

describe("pending invites", () => {
  it("drops the one answered and keeps the order of the rest", () => {
    expect(withoutInvite([invite("a"), invite("b"), invite("c")], "b").map((i) => i.id)).toEqual(["a", "c"]);
    expect(withoutInvite([invite("a")], "zzz").map((i) => i.id)).toEqual(["a"]);
  });

  it("puts an accepted artifact first, without a duplicate", () => {
    expect(joinAccepted([item("x"), item("y")], item("y")).map((a) => a.id)).toEqual(["y", "x"]);
    expect(joinAccepted(null, item("z")).map((a) => a.id)).toEqual(["z"]);
  });

  it("asks the service nothing until the invites route exists", async () => {
    const calls: string[] = [];
    const transport: Transport = async (method, path) => { calls.push(`${method} ${path}`); return { status: 404, data: { error: "not_found" } }; };
    const api = createApi(transport);
    expect(await api.pending()).toEqual({ invites: [] });
    expect(calls).toEqual([]);
  });

  it("goes through the transport when invites are switched on", async () => {
    const calls: string[] = [];
    const transport: Transport = async (method, path) => { calls.push(`${method} ${path}`); return { status: 200, data: { invites: [invite("a")] } }; };
    const api = createApi(transport, { invites: true });
    expect((await api.pending()).invites.map((i) => i.id)).toEqual(["a"]);
    expect(calls).toEqual(["GET /v1/invites"]);
  });
});
