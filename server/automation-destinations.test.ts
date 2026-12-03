import { describe, expect, it } from "vitest";

import { createAutomationDestinations, type AutomationDestinationDeps } from "./automation-destinations.ts";
import { CLOUD_OUTSIDE_KEY } from "./cloud-sharing.ts";
import type { Routine } from "./routines.ts";

function world(writer: string) {
  const tasks = new Map<string, { threadId: string; title: string }>([["person-chat", { threadId: "person-chat", title: "Person" }], ["hook-chat", { threadId: "hook-chat", title: "Hook · Results" }],
    ["guest-chat", { threadId: "guest-chat", title: "Guest" }]]);
  const opened: Array<[string, string]> = [];
  const outside: string[] = [];
  let made = 0;
  const store = {
    bot: () => ({ id: "bot" }),
    createTask: (_botId: string, title: string) => { const task = { threadId: `made-${++made}`, title }; tasks.set(task.threadId, task); return task; },
    messagesFor: () => [],
    taskByThread: (_botId: string, threadId: string) => tasks.get(threadId),
  } as unknown as AutomationDestinationDeps["store"];
  const destinations = createAutomationDestinations({ store, mainThread: () => "main", runs: () => [],
    cloud: { owner: "owner", opener: () => writer, reportFromOthers: () => false, ownersChat: (threadId) => threadId !== "guest-chat", opened: (threadId, person) => { opened.push([threadId, person]); }, outside: (threadId) => { outside.push(threadId); } } });
  return { destinations, opened, outside };
}
const routine = { id: "r", name: "Daily", botId: "bot", resultsThreadId: "person-chat" } as Routine;

describe("where an automation reports on a Cloud", () => {
  it("keeps the chat a person's routine chose", () => {
    expect(world("p_someone").destinations.routine(routine, false)).toEqual({ threadId: "person-chat" });
  });

  it("gives a routine outside work wrote a chat of its own, whatever chat it names", () => {
    const w = world(CLOUD_OUTSIDE_KEY);
    expect(w.destinations.routine(routine, false)).toEqual({ threadId: "made-1" });
    expect(w.opened).toEqual([["made-1", CLOUD_OUTSIDE_KEY]]);
  });

  it("names an event's own chat, never a person's or the chat a wait reports to", () => {
    const { destinations } = world("owner");
    expect(destinations.eventChat({ botId: "bot", routineName: "Hook", resultsThreadId: "hook-chat" })).toBe("hook-chat");
    expect(destinations.eventChat({ botId: "bot", routineName: "Hook", resultsThreadId: "person-chat" })).toBeUndefined();
    expect(destinations.eventChat({ botId: "bot", routineName: "Hook", resultsThreadId: "hook-chat", eventSource: "wait" })).toBeUndefined();
  });

  it("records an event's own chat as holding outside work", () => {
    const w = world("owner");
    expect(w.destinations.event({ webhookId: "w", webhookName: "Hook", botId: "bot" })).toBe("made-1");
    expect(w.outside).toEqual(["made-1"]);
  });
});

function home(tasks: Array<{ threadId: string; title: string; archivedAt?: number; routineRunId?: string }>, team = false) {
  const byThread = new Map(tasks.map((task) => [task.threadId, task]));
  const store = {
    bot: (id: string) => (id === "bot" ? { id: "bot" } : { id }),
    createTask: () => null,
    messagesFor: () => [],
    taskByThread: (botId: string, threadId: string) => (botId === "bot" ? byThread.get(threadId) : undefined),
    groupByThread: () => undefined,
  } as unknown as AutomationDestinationDeps["store"];
  return createAutomationDestinations({ store, mainThread: () => "last-written", runs: () => [], cloud: null, team });
}

describe("where a bot's routine works and reports", () => {
  const made = { id: "r", name: "Stretch", botId: "bot", sourceThreadId: "set-here" } as Routine;
  const chats = [{ threadId: "set-here", title: "Planning" }, { threadId: "last-written", title: "Later" }];

  it("reports to the starred chat, not the chat it was set in or one chosen before", () => {
    expect(home(chats).routine(made, false)).toEqual({ threadId: "last-written", main: true });
    expect(home(chats).routine({ ...made, resultsThreadId: "set-here" }, false)).toEqual({ threadId: "last-written", main: true });
    expect(home(chats).sourceRoom(made)).toBeUndefined();
  });

  it("on a Team Cloud reports to the shared chat as before", () => {
    expect(home(chats, true).routine(made, false)).toEqual({ threadId: "last-written", main: true });
  });

  it("on a workspace several people use, keeps the chat a routine was given", () => {
    const byThread = new Map(chats.map((task) => [task.threadId, task]));
    const store = { bot: () => ({ id: "bot" }), createTask: () => null, messagesFor: () => [], taskByThread: (_botId: string, threadId: string) => byThread.get(threadId), groupByThread: () => undefined } as unknown as AutomationDestinationDeps["store"];
    const shared = createAutomationDestinations({ store, mainThread: () => "last-written", runs: () => [], cloud: null, onePerson: () => false });
    expect(shared.routine({ ...made, resultsThreadId: "set-here" }, false)).toEqual({ threadId: "set-here" });
    expect(shared.routine(made, false)).toEqual({ threadId: "last-written", main: true });
  });

  it("on a Cloud, reports to the starred chat only for the owner's routine", () => {
    const owners = { ...made, sourceThreadId: "person-chat", resultsThreadId: undefined } as Routine;
    expect(world("owner").destinations.routine(owners, false)).toEqual({ threadId: "main", main: true });
    expect(world("p_someone").destinations.routine(owners, false)).toEqual({ threadId: "made-1" });
  });
});

describe("where a bot's run works", () => {
  const run = { target: "bot", botId: "bot", routineId: "r", triggerSource: "schedule" } as const;
  const owned = (onePerson: boolean, team = false) => {
    const store = { bot: () => ({ id: "bot" }), createTask: () => null, messagesFor: () => [], taskByThread: () => undefined, groupByThread: () => undefined } as unknown as AutomationDestinationDeps["store"];
    return createAutomationDestinations({ store, mainThread: () => "starred", runs: () => [], cloud: null, team, onePerson: () => onePerson });
  };

  it("works in the starred chat for the owner's routine, a Run now, a wait's follow-up and a routine handing on", () => {
    expect(owned(true).runChat(run)).toBe("starred");
    expect(owned(true).runChat({ ...run, triggerSource: "manual" })).toBe("starred");
    expect(owned(true).runChat({ ...run, triggerSource: "webhook", eventSource: "wait" })).toBe("starred");
    expect(owned(true).runChat({ ...run, triggerSource: "webhook", eventSource: "routine" })).toBe("starred");
  });

  it("works apart for words from outside, read-and-draft, the brief, a room goal, a shared workspace and a Team Cloud", () => {
    expect(owned(true).runChat({ ...run, triggerSource: "webhook" })).toBeUndefined();
    expect(owned(true).runChat({ ...run, triggerSource: "webhook", eventSource: "app" })).toBeUndefined();
    expect(owned(true).runChat({ ...run, access: "read-and-draft" })).toBeUndefined();
    expect(owned(true).runChat({ ...run, deliver: "brief" })).toBeUndefined();
    expect(owned(true).runChat({ ...run, target: "room-goal" })).toBeUndefined();
    expect(owned(false).runChat(run)).toBeUndefined();
    expect(owned(true, true).runChat(run)).toBeUndefined();
  });

  it("on a Cloud, works in the starred chat only for the owner's routine and only while no guest wrote there", () => {
    expect(world("owner").destinations.runChat(run)).toBe("main");
    expect(world("p_someone").destinations.runChat(run)).toBeUndefined();
    expect(world("owner").destinations.runChat({ ...run, triggerSource: "webhook", eventSource: "wait" })).toBeUndefined();
  });
});

describe("where a routine made in a room reports", () => {
  const room = { id: "room", threadId: "room-main", memberIds: ["bot", "other"], tasks: [{ threadId: "room-main" }, { threadId: "room-side" }, { threadId: "room-old", archivedAt: 1 }] };
  const inRoom = (rooms: Array<typeof room & { dm?: boolean }>) => {
    const roomOf = (threadId: string) => rooms.find((candidate) => candidate.tasks.some((task) => task.threadId === threadId.replace(/:member:.*$/, "")));
    const store = {
      bot: (id: string) => ({ id }),
      createTask: () => null,
      messagesFor: () => [],
      taskByThread: () => undefined,
      groupByThread: roomOf,
      roomThreadOf: (threadId: string) => threadId.replace(/:member:.*$/, ""),
      groupTaskByThread: (groupId: string, threadId: string) => rooms.find((candidate) => candidate.id === groupId)?.tasks.find((task) => task.threadId === threadId),
    } as unknown as AutomationDestinationDeps["store"];
    return createAutomationDestinations({ store, mainThread: () => "main", runs: () => [], cloud: null });
  };
  const made = (sourceThreadId: string, botId = "bot") => ({ id: "r", name: "Standup", botId, sourceThreadId }) as Routine;

  it("reports to the room conversation it was made in, from a member's own run of it too", () => {
    expect(inRoom([room]).routine(made("room-main"), false)).toEqual({ threadId: "room-main" });
    expect(inRoom([room]).routine(made("room-side:member:bot"), false)).toEqual({ threadId: "room-side" });
  });

  it("falls back to the bot's main chat once the room or its conversation is gone, archived or the bot left", () => {
    expect(inRoom([room]).routine(made("room-old"), false)).toEqual({ threadId: "main", main: true });
    expect(inRoom([]).routine(made("room-main"), false)).toEqual({ threadId: "main", main: true });
    expect(inRoom([room]).routine(made("room-main", "left"), false)).toEqual({ threadId: "main", main: true });
    expect(inRoom([{ ...room, dm: true }]).routine(made("room-main"), false)).toEqual({ threadId: "main", main: true });
  });
});
