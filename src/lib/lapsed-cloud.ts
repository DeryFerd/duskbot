// A paused dusk cloud's own screen: what shipped since it stopped, and the one come-back offer, revealed once the person
// stayed on the screen a while or touched it.
import { useCallback, useEffect, useRef, useState } from "react";

import type { Release } from "../../shared/release-notes";

/** how long the person stays on the screen before the come-back offer is revealed by itself */
export const COMEBACK_DELAY_MS = 7_000;

export type LapsedKind = "ended" | "payment" | "trial";
export type ComebackOffer = { percent: number; claimUntil: number };
export type SinceRelease = { version: string; date: string; title: string };

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The releases shipped after the day the cloud stopped, newest first, each as one line (its title, else its first new
 * item); `more` counts the ones left out. Unknown stop or nothing since: empty. */
export function releasesSince(releases: readonly Release[], stoppedAt: number | null | undefined, limit = 4): { shown: SinceRelease[]; more: number } {
  if (!stoppedAt || !Number.isFinite(stoppedAt)) return { shown: [], more: 0 };
  const after = dayOf(stoppedAt);
  const since = releases
    .filter((release) => release.date && release.date > after)
    .map((release) => ({ version: release.version, date: release.date!, title: release.title ?? release.items.find((item) => item.kind === "new")?.text ?? release.items[0]?.text ?? "" }))
    .filter((release) => release.title)
    .sort((a, b) => (a.date === b.date ? b.version.localeCompare(a.version, undefined, { numeric: true }) : b.date.localeCompare(a.date)));
  return { shown: since.slice(0, limit), more: Math.max(0, since.length - limit) };
}

/** Only a plan that ended may carry the offer: a failed payment's way back is its card, an unpaid trial never paid. */
export const offerAllowed = (kind: LapsedKind) => kind === "ended";

type Timers = { set(work: () => void, ms: number): unknown; clear(timer: unknown): void };
const TIMERS: Timers = { set: (work, ms) => setTimeout(work, ms), clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>) };

/** Fires `reveal` once: after `delayMs` on the screen, or at the first `touch()` (the person scrolled, clicked or typed),
 * whichever comes first. `stop()` cancels a reveal that hasn't happened. */
export function createComebackTrigger({ delayMs = COMEBACK_DELAY_MS, reveal, timers = TIMERS }: { delayMs?: number; reveal(): void; timers?: Timers }) {
  let done = false;
  const fire = () => { if (done) return; done = true; timers.clear(timer); reveal(); };
  const timer = timers.set(fire, delayMs);
  return { touch: fire, stop() { done = true; timers.clear(timer); }, get fired() { return done; } };
}

const ENGAGED = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

/**
 * The come-back offer on a paused cloud's screen: asks `ask` once the trigger fires (only when `available`), and holds
 * what came back for as long as the screen is up. `claim()` is for the Come back press: it reveals now if nothing was
 * shown yet and waits for the answer, so a press never loses the offer. Listens for the person engaging on `root`.
 */
export function useComebackOffer({ available, ask, root, delayMs = COMEBACK_DELAY_MS }: {
  available: boolean;
  ask: (() => Promise<ComebackOffer | null>) | null;
  root: React.RefObject<HTMLElement | null>;
  delayMs?: number;
}) {
  const [offer, setOffer] = useState<ComebackOffer | null>(null);
  const asked = useRef<Promise<ComebackOffer | null> | null>(null);
  const askRef = useRef(ask);
  askRef.current = ask;
  const revealNow = useCallback(() => {
    if (!askRef.current) return Promise.resolve(null);
    asked.current ??= askRef.current().catch(() => null).then((answer) => { if (answer) setOffer(answer); return answer; });
    return asked.current;
  }, []);
  const trigger = useRef<ReturnType<typeof createComebackTrigger> | null>(null);
  const asks = Boolean(ask);
  useEffect(() => {
    if (!available || !asks) return;
    const started = createComebackTrigger({ delayMs, reveal: () => void revealNow() });
    trigger.current = started;
    const node = root.current;
    const touch = () => started.touch();
    for (const type of ENGAGED) node?.addEventListener(type, touch, { passive: true });
    return () => { started.stop(); trigger.current = null; for (const type of ENGAGED) node?.removeEventListener(type, touch); };
  }, [available, asks, delayMs, root, revealNow]);
  const claim = useCallback(async (): Promise<ComebackOffer | null> => {
    if (!available) return null;
    trigger.current?.stop();
    return revealNow();
  }, [available, revealNow]);
  return { offer: available ? offer : null, claim };
}
