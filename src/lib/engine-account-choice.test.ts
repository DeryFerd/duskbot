import { describe, expect, it } from "vitest";

import type { InstanceInfo } from "@/state/instance-info";
import { accountChoice, onAccount, REMOVED_ACCOUNT } from "./engine-account-choice";

const engine = (instanceId: string, driverKind: string, displayName: string, extra: Partial<InstanceInfo> = {}): InstanceInfo => ({
  instanceId, driverKind, displayName,
  snapshot: { state: "available", authenticated: true },
  models: { default: "sonnet", options: [{ id: "sonnet", label: "Sonnet" }, { id: "opus", label: "Opus" }] },
  ...extra,
});

const instances = [
  engine("claude-1f2e", "claudeAgent", "Work"),
  engine("claude", "claudeAgent", "Claude"),
  engine("codex", "codex", "Codex"),
  engine("opencode", "opencodeGo", "OpenCode"),
];

describe("the bot's Account row", () => {
  it("lists the provider's signed-in accounts, the app's own account first", () => {
    expect(accountChoice(instances, "claude")).toEqual({
      value: "claude", removed: false,
      options: [{ value: "claude", label: "Claude" }, { value: "claude-1f2e", label: "Work" }],
    });
  });

  it("shows nothing for one account or an AI without accounts", () => {
    expect(accountChoice(instances, "codex")).toBeNull();
    expect(accountChoice(instances, "opencode")).toBeNull();
    expect(accountChoice([engine("claude", "claudeAgent", "Claude")], "claude")).toBeNull();
  });

  it("says plainly when the bot's account was removed, and offers the ones left", () => {
    expect(accountChoice(instances, "claude-gone")).toEqual({
      value: REMOVED_ACCOUNT, removed: true,
      options: [{ value: "claude", label: "Claude" }, { value: "claude-1f2e", label: "Work" }],
    });
  });

  it("names two accounts with the same name by their email", () => {
    const twins = [engine("claude", "claudeAgent", "Claude", { snapshot: { state: "available", account: { email: "me@home.test" } } }),
      engine("claude-9", "claudeAgent", "Claude", { snapshot: { state: "available", account: { email: "me@work.test" } } })];
    expect(accountChoice(twins, "claude")?.options.map((option) => option.label)).toEqual(["Claude · me@home.test", "Claude · me@work.test"]);
  });

  it("puts two bots on two accounts while each keeps its model and effort", () => {
    const first = { instanceId: "claude", model: "opus", effort: "high" as const, variant: "1m" };
    const second = onAccount(first, instances[0]!);
    expect(second).toEqual({ instanceId: "claude-1f2e", model: "opus", effort: "high", variant: "1m" });
    expect(first.instanceId).not.toBe(second.instanceId);
    expect(onAccount({ instanceId: "claude", model: "haiku" }, instances[0]!)).toEqual({ instanceId: "claude-1f2e", model: "sonnet" });
  });
});
