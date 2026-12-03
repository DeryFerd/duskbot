import { describe, expect, it } from "vitest";

import { createRoomChangeQueue, mergeRoomChange, type QueuedRoomChange } from "./room-change-queue.ts";

function fixture() {
  const rooms: Array<{ id: string; queuedChange?: QueuedRoomChange; bulletin: string; memberIds: string[] }> = [
    { id: "r1", bulletin: "old", memberIds: ["a", "b"] },
    { id: "r2", bulletin: "old", memberIds: ["a"] },
  ];
  const busy = new Map<string, string>();
  const failures: string[] = [];
  const queue = createRoomChangeQueue({
    rooms: () => rooms,
    busy: (id) => busy.get(id) ?? null,
    apply: (id, change) => {
      const room = rooms.find((one) => one.id === id)!;
      if (change.memberIds?.length === 0) throw new Error("a room needs a member");
      if (change.bulletin !== undefined) room.bulletin = change.bulletin;
      if (change.memberIds) room.memberIds = change.memberIds;
    },
    store: (id, change) => {
      const room = rooms.find((one) => one.id === id)!;
      if (change) room.queuedChange = change;
      else delete room.queuedChange;
    },
    failed: (id, _change, error) => { failures.push(`${id}: ${(error as Error).message}`); },
  });
  return { rooms, busy, failures, queue };
}

describe("room changes asked while a room works", () => {
  it("waits while the room is busy and applies once it is free", () => {
    const { rooms, busy, queue } = fixture();
    busy.set("r1", "Ada is answering in this room right now");
    queue.queue("r1", undefined, { bulletin: "new" }, 1);
    expect(queue.drain()).toBe(0);
    expect(rooms[0]).toMatchObject({ bulletin: "old", queuedChange: { bulletin: "new", at: 1 } });
    busy.delete("r1");
    expect(queue.drain()).toBe(1);
    expect(rooms[0]!.bulletin).toBe("new");
    expect(rooms[0]!.queuedChange).toBeUndefined();
    expect(queue.pending()).toBe(false);
  });

  it("merges later asks field by field, keeping when it was first asked", () => {
    const first = mergeRoomChange(undefined, { bulletin: "one", memberIds: ["a"] }, 5, "chief");
    const second = mergeRoomChange(first, { bulletin: "two" }, 9);
    expect(second).toEqual({ bulletin: "two", memberIds: ["a"], at: 5 });
    expect(mergeRoomChange(first, { bulletin: "three" }, 9, "deputy")).toMatchObject({ byBotId: "deputy" });
    expect(mergeRoomChange(second, { bulletin: "four" }, 9, "chief")).not.toHaveProperty("byBotId");
  });

  it("drops a change that no longer fits, says so once, and leaves other rooms going", () => {
    const { rooms, failures, queue } = fixture();
    queue.queue("r1", undefined, { memberIds: [] }, 1);
    queue.queue("r2", undefined, { bulletin: "fine" }, 1);
    expect(queue.drain()).toBe(1);
    expect(failures).toEqual(["r1: a room needs a member"]);
    expect(rooms[0]).toMatchObject({ memberIds: ["a", "b"] });
    expect(rooms[0]!.queuedChange).toBeUndefined();
    expect(rooms[1]!.bulletin).toBe("fine");
    expect(queue.drain()).toBe(0);
    expect(failures).toHaveLength(1);
  });
});
