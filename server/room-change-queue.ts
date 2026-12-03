import type { GroupDefaultResponder } from "../shared/wire.ts";

/** The room-shaping part of a change (who is in it, who answers, its bulletin) that waits for the room's turns to end. */
export interface QueuedRoomChange {
  memberIds?: string[];
  defaultResponder?: GroupDefaultResponder;
  bulletin?: string;
  at: number;
  byBotId?: string;
}

export const ROOM_SHAPING_KEYS = ["memberIds", "defaultResponder", "bulletin"] as const;
export type RoomShapingPatch = Partial<Pick<QueuedRoomChange, (typeof ROOM_SHAPING_KEYS)[number]>>;

/** A later ask overrides the same field of an earlier one; fields it does not name stay queued. A Chief's change is checked
 * again when it applies; once the person has asked for one too, the whole change is theirs. */
export function mergeRoomChange(previous: QueuedRoomChange | undefined, next: RoomShapingPatch, at: number, byBotId?: string): QueuedRoomChange {
  const merged: QueuedRoomChange = { ...previous, at: previous?.at ?? at };
  for (const key of ROOM_SHAPING_KEYS) if (next[key] !== undefined) Object.assign(merged, { [key]: next[key] });
  if (byBotId && (!previous || previous.byBotId)) merged.byBotId = byBotId;
  else delete merged.byBotId;
  return merged;
}

export function shapingPart(patch: Record<string, unknown>): RoomShapingPatch {
  const part: Record<string, unknown> = {};
  for (const key of ROOM_SHAPING_KEYS) if (patch[key] !== undefined) part[key] = patch[key];
  return part as RoomShapingPatch;
}

export interface RoomChangeQueueDeps {
  rooms(): Array<{ id: string; queuedChange?: QueuedRoomChange }>;
  /** Null when nothing in the room is running, lined up or waiting on a card. */
  busy(groupId: string): string | null;
  /** Applies a change the room is now free for, validating it again against the room as it is now; throws when it no longer fits. */
  apply(groupId: string, change: QueuedRoomChange): void;
  store(groupId: string, change: QueuedRoomChange | undefined): void;
  failed(groupId: string, change: QueuedRoomChange, error: unknown): void;
}

export function createRoomChangeQueue(deps: RoomChangeQueueDeps) {
  const drain = (): number => {
    let applied = 0;
    for (const room of deps.rooms()) {
      const change = room.queuedChange;
      if (!change || deps.busy(room.id)) continue;
      deps.store(room.id, undefined);
      try {
        deps.apply(room.id, change);
        applied += 1;
      } catch (error) {
        deps.failed(room.id, change, error);
      }
    }
    return applied;
  };
  return {
    queue(groupId: string, current: QueuedRoomChange | undefined, change: RoomShapingPatch, at: number, byBotId?: string): QueuedRoomChange {
      const merged = mergeRoomChange(current, change, at, byBotId);
      deps.store(groupId, merged);
      return merged;
    },
    pending: (): boolean => deps.rooms().some((room) => room.queuedChange !== undefined),
    drain,
  };
}
