import { useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { offerAllowed, useComebackOffer, type LapsedKind } from "@/lib/lapsed-cloud";
import { DESKTOP_AREAS, useReleases } from "@/lib/release-notes";
import type { HomeBridge, HomeView } from "../../electron/home-window.mjs";
import { LapsedCloud, type LapsedAction } from "./LapsedCloud";

type LapsedView = Extract<HomeView, { screen: "ended" | "checkout" | "payment" }>;

/** The checkout outcomes that mean the page opened or the sign-in it waits on did. */
const CHECKOUT_OPENED = new Set(["opened", "signing-in"]);

/** This computer, picked from the same list as the place menu: the window goes there as it does from that menu. */
async function openThisComputer(): Promise<boolean> {
  const places = window.duskDesktop?.workspaces;
  if (!places?.menuRows || !places.menuPick) return false;
  const rows = await places.menuRows();
  if (!rows.some((row) => row.id === "workspace-local")) return false;
  await places.menuPick("workspace-local");
  return true;
}

/** A paused My Cloud (ended, unpaid, or its trial over), on this computer's screen: the lapsed screen in place of the
 * one-line one, with this computer as the way on and Come back into the app's checkout (the Cloud page when it can't). */
export default function LapsedHome({ bridge, view, manage, remove }: { bridge: HomeBridge; view: LapsedView; manage?: () => Promise<void>; remove: React.ReactNode }) {
  const root = useRef<HTMLElement | null>(null);
  const kind: LapsedKind = view.screen === "payment" ? (view.trial ? "trial" : "payment") : "ended";
  const releases = useReleases(DESKTOP_AREAS);
  const [action, setAction] = useState<LapsedAction>("idle");
  const ask = view.comeback && bridge.comeback ? () => bridge.comeback!() : null;
  const { offer, claim } = useComebackOffer({ available: offerAllowed(kind) && Boolean(view.comeback), ask, root });
  const comeBack = async () => {
    setAction("opening");
    try {
      if (kind === "ended" && bridge.comeBack) {
        const taken = await claim();
        const outcome = await bridge.comeBack(Boolean(taken));
        if (outcome !== "unsupported") { setAction(outcome === "opened" ? "opened" : CHECKOUT_OPENED.has(outcome) ? "idle" : "failed"); return; }
      }
      if (!manage) { setAction("failed"); return; }
      await manage();
      setAction("idle");
    } catch {
      setAction("failed");
    }
  };
  const here = window.duskDesktop?.workspaces?.menuRows
    ? { label: t("lapsed.here"), onOpen: () => { void openThisComputer().then((opened) => { if (!opened) setAction("failed"); }, () => setAction("failed")); } } : null;
  return (
    <main ref={root} data-home-screen={view.screen} className="flex min-h-screen items-center justify-center overflow-y-auto bg-app px-8 py-16 text-ink" style={{ WebkitAppRegion: "drag" } as React.CSSProperties}>
      <div className="flex w-full justify-center" style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}>
        <LapsedCloud kind={kind} deleteAt={view.deleteAt ?? null} stoppedAt={view.stoppedAt ?? null} releases={releases} offer={offer} action={action} layout="desktop"
          onComeBack={kind === "ended" ? (bridge.comeBack || manage ? () => void comeBack() : null) : manage ? () => void comeBack() : null} here={here} extra={remove} />
      </div>
    </main>
  );
}
