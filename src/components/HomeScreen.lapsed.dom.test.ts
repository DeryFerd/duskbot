// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeBridge, HomeView } from "../../electron/home-window.mjs";
import { setLocale } from "@/lib/i18n";
import { COMEBACK_DELAY_MS } from "@/lib/lapsed-cloud";
import { HomeScreen } from "./HomeScreen";

vi.mock("@/lib/release-notes", () => ({
  DESKTOP_AREAS: ["desktop", "server", "cli"],
  useReleases: () => [
    { version: "0.2.38", date: "2026-11-30", title: "Delete side chats, and sign-in and update fixes", items: [] },
    { version: "0.2.32", date: "2026-11-27", title: "Fresh chats, and a cloud that wakes itself", items: [] },
    { version: "0.2.20", date: "2026-11-10", title: "Before it paused", items: [] },
  ],
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root | null = null;
const settle = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });
const OFFER = { percent: 15, claimUntil: Date.now() + 48 * 3_600_000 };
const ENDED: HomeView = { screen: "ended", name: "My Cloud", deleteAt: Date.now() + 7 * 86_400_000, stoppedAt: Date.UTC(2026, 10, 24), tier: "pro", comeback: { percent: 15, period: "sub_1" } };

function bridgeOf(view: HomeView, extra: Partial<HomeBridge> = {}) {
  return { state: vi.fn(async () => view), onState: vi.fn(() => () => {}), retry: vi.fn(async () => view), signIn: vi.fn(async () => {}), repair: vi.fn(async () => {}),
    comeback: vi.fn(async () => OFFER), comeBack: vi.fn(async (_offer: boolean) => "opened"), ...extra } satisfies HomeBridge;
}
async function mount(bridge: HomeBridge, manage?: () => Promise<void>) {
  root = createRoot(host);
  await act(async () => { root!.render(createElement(HomeScreen, { bridge, ...(manage ? { manage } : {}) })); });
  for (let i = 0; i < 20 && !host.querySelector("main"); i++) await settle();
  await settle();
}
beforeAll(async () => { await import("./LapsedHome"); });
const text = (selector: string) => host.querySelector(selector)?.textContent ?? null;
const offerShown = () => host.querySelector("[data-lapsed-offer]") !== null;

beforeEach(() => { setLocale("en"); host = document.createElement("div"); document.body.append(host); Object.assign(window, { duskDesktop: {} }); });
afterEach(async () => { await act(async () => root?.unmount()); root = null; host.remove(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("with the switch off", () => {
  it("an ended, unpaid or trial-ended cloud shows today's one-line screen, and nothing asks for an offer", async () => {
    vi.stubEnv("VITE_DUSK_LAPSED_SCREEN", "");
    const bridge = bridgeOf(ENDED);
    await mount(bridge, async () => {});
    expect(host.querySelector("[data-lapsed]")).toBeNull();
    expect(host.querySelector("[data-home-action='buy']")?.textContent).toBe("Buy again");
    await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
    expect(bridge.comeback).not.toHaveBeenCalled();
  });
});

describe("with the switch on", () => {
  beforeEach(() => { vi.stubEnv("VITE_DUSK_LAPSED_SCREEN", "1"); });

  it("says it is paused, how long its data is kept and only what shipped since it stopped", async () => {
    await mount(bridgeOf(ENDED), async () => {});
    expect(text("[data-lapsed] h1")).toBe("Your cloud is paused");
    expect(host.querySelector("[data-lapsed] p")?.textContent).toMatch(/^Your bots and their chats are kept until /);
    const rows = [...host.querySelectorAll(".lapsed-ledger > li.lapsed-row .lapsed-what")].map((node) => node.textContent);
    expect(rows).toEqual(["Delete side chats, and sign-in and update fixes", "Fresh chats, and a cloud that wakes itself", "Your cloud paused"]);
    expect(text("[data-lapsed-primary] .lapsed-grow-text")).toBe("Bring back my cloud");
  });

  it("reveals the offer after about 7 seconds, once, and Come back then takes it at checkout", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const bridge = bridgeOf(ENDED);
    await mount(bridge, async () => {});
    await act(async () => { vi.advanceTimersByTime(COMEBACK_DELAY_MS - 100); });
    expect(bridge.comeback).not.toHaveBeenCalled();
    expect(offerShown()).toBe(false);
    await act(async () => { vi.advanceTimersByTime(100); });
    await settle();
    expect(bridge.comeback).toHaveBeenCalledTimes(1);
    expect(offerShown()).toBe(true);
    expect(text("[data-lapsed-offer]")).toContain("Here's 15% off your next month if you come back now.");
    expect(text("[data-lapsed-primary] .lapsed-grow-text")).toBe("Bring back my cloud for 15% off");
    await act(async () => { vi.advanceTimersByTime(COMEBACK_DELAY_MS * 3); });
    expect(bridge.comeback, "asked once per screen").toHaveBeenCalledTimes(1);
    await act(async () => { host.querySelector<HTMLElement>("[data-lapsed-primary]")!.click(); });
    await settle();
    expect(bridge.comeBack).toHaveBeenCalledWith(true);
    expect(host.querySelector("[aria-live='polite']")?.textContent).toBe("Finish checking out in your browser. Your cloud comes back as soon as it's paid.");
  });

  it("reveals at once when the person touches the screen", async () => {
    const bridge = bridgeOf(ENDED);
    await mount(bridge, async () => {});
    expect(bridge.comeback).not.toHaveBeenCalled();
    await act(async () => { host.querySelector("main")!.dispatchEvent(new Event("pointerdown")); });
    await settle();
    expect(bridge.comeback).toHaveBeenCalledTimes(1);
    expect(offerShown()).toBe(true);
  });

  it("shows nothing when the account has no offer for this lapse, or the Admin says it was shown already", async () => {
    const none = bridgeOf({ ...ENDED, comeback: undefined });
    await mount(none, async () => {});
    await act(async () => { host.querySelector("main")!.dispatchEvent(new Event("pointerdown")); });
    await settle();
    expect(none.comeback).not.toHaveBeenCalled();
    expect(offerShown()).toBe(false);
    await act(async () => root?.unmount());
    const used = bridgeOf(ENDED, { comeback: vi.fn(async () => null) });
    await mount(used, async () => {});
    await act(async () => { host.querySelector("main")!.dispatchEvent(new Event("pointerdown")); });
    await settle();
    expect(used.comeback).toHaveBeenCalledTimes(1);
    expect(offerShown()).toBe(false);
    await act(async () => { host.querySelector<HTMLElement>("[data-lapsed-primary]")!.click(); });
    await settle();
    expect(used.comeBack).toHaveBeenCalledWith(false);
  });

  it("never offers anything to a failed payment or a trial that ended unpaid: their way back is the card or the upgrade", async () => {
    for (const view of [{ screen: "payment", name: "My Cloud", deleteAt: Date.now() + 86_400_000, comeback: { percent: 15, period: "x" } },
      { screen: "payment", name: "My Cloud", trial: true, deleteAt: Date.now() + 86_400_000 }] as HomeView[]) {
      const bridge = bridgeOf(view), manage = vi.fn(async () => {});
      await mount(bridge, manage);
      await act(async () => { host.querySelector("main")!.dispatchEvent(new Event("pointerdown")); });
      await settle();
      expect(bridge.comeback).not.toHaveBeenCalled();
      expect(offerShown()).toBe(false);
      expect(text("[data-lapsed-primary] .lapsed-grow-text")).toBe("trial" in view ? "Upgrade" : "Update card");
      await act(async () => { host.querySelector<HTMLElement>("[data-lapsed-primary]")!.click(); });
      await settle();
      expect(manage).toHaveBeenCalledTimes(1);
      expect(bridge.comeBack).not.toHaveBeenCalled();
      await act(async () => root?.unmount());
    }
  });

  it("Use dusk bot on this computer picks This computer from the place menu's own list", async () => {
    const menuRows = vi.fn(async () => [{ id: "workspace-local", label: "This Mac" }, { id: "workspace-x", label: "Other" }]), menuPick = vi.fn(async () => {});
    Object.assign(window, { duskDesktop: { workspaces: { menuRows, menuPick } } });
    await mount(bridgeOf(ENDED), async () => {});
    await act(async () => { host.querySelector<HTMLElement>("[data-lapsed-here]")!.click(); });
    await settle();
    expect(menuPick).toHaveBeenCalledWith("workspace-local");
  });
});
