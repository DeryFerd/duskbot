import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import type { BotWaitView } from "../../shared/waits";
import type { RoutineRun } from "./routines";
import { api } from "@/state/store";

/** Something a bot set to happen later on its own, beside its routines: a wait it set (wait_until), or one more run of a
 * routine it asked for (trigger action=again). */
export type FollowUp =
  | { kind: "wait"; id: string; name: string; at?: number; until: number }
  | { kind: "again"; id: string; name: string; at: number };

let version = 0;
const listeners = new Set<() => void>();

/** The server said a bot's waits changed. */
export function waitsChanged(): void {
  version += 1;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const currentVersion = () => version;

function useWaits(): { waits: BotWaitView[]; reload: () => void } {
  const changed = useSyncExternalStore(subscribe, currentVersion, currentVersion);
  const [waits, setWaits] = useState<BotWaitView[]>([]);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    let live = true;
    api<{ waits: BotWaitView[] }>("/api/waits")
      .then(({ waits: listed }) => { if (live && Array.isArray(listed)) setWaits(listed); })
      .catch(() => {});
    return () => { live = false; };
  }, [changed, asked]);
  return { waits, reload: useCallback(() => setAsked((n) => n + 1), []) };
}

/** A bot's follow-ups still to come, soonest first. */
export function followUpsFor(botId: string, waits: readonly BotWaitView[], runs: readonly RoutineRun[]): FollowUp[] {
  const items: FollowUp[] = [
    ...waits.filter((wait) => wait.botId === botId)
      .map((wait): FollowUp => ({ kind: "wait", id: wait.id, name: wait.label, ...(wait.at !== undefined ? { at: wait.at } : {}), until: wait.until })),
    ...runs.filter((run) => run.botId === botId && run.status === "queued" && run.againOf)
      .map((run): FollowUp => ({ kind: "again", id: run.id, name: run.routineName, at: run.scheduledFor })),
  ];
  const when = (item: FollowUp) => item.at ?? (item.kind === "wait" ? item.until : 0);
  return items.sort((a, b) => when(a) - when(b));
}

export function useBotFollowUps(botId: string, runs: readonly RoutineRun[]): { followUps: FollowUp[]; cancel: (item: FollowUp) => Promise<void> } {
  const { waits, reload } = useWaits();
  const cancel = useCallback(async (item: FollowUp) => {
    await api(item.kind === "wait" ? `/api/waits/${item.id}/cancel` : `/api/routine-runs/${item.id}/cancel`, { method: "POST" });
    if (item.kind === "wait") reload();
  }, [reload]);
  return { followUps: followUpsFor(botId, waits, runs), cancel };
}
