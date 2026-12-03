// Where an automation's runs work and report: the bot's starred (main) chat, or the room a routine was made in while that
// is open. On a Cloud home a chat the owner writes in never gets words they did not choose, so it stays theirs: a routine
// someone else wrote, and every outside event, report into a chat of their own.
import { CLOUD_OUTSIDE_KEY } from "./cloud-sharing.ts";
import { runWorksInChat } from "./routine-run-definition.ts";
import type { Routine, RoutineRun } from "./routines.ts";
import { threadTitleFrom, type Message, type Store, type TaskRecord } from "./store.ts";

export interface AutomationDestinationDeps {
  store: Pick<Store, "bot" | "createTask" | "groupByThread" | "groupTaskByThread" | "messagesFor" | "roomThreadOf" | "taskByThread">;
  mainThread(botId: string): string | undefined;
  runs(): readonly Pick<RoutineRun, "webhookId" | "botId" | "resultsThreadId">[];
  /** A Team Cloud: a routine reports to the bot's shared chat, never into one person's chat a teammate could write it for. */
  team?: boolean;
  /** Off a Cloud: nobody but the owner uses this workspace, so every routine and chat here is theirs. */
  onePerson?(): boolean;
  /** Only on a Cloud home. */
  cloud: {
    owner: string;
    /** Who a routine's chat counts as opened by. */
    opener(routineId: string): string;
    reportFromOthers(line: Message): boolean;
    /** No guest ever wrote in this chat. */
    ownersChat(threadId: string): boolean;
    opened(threadId: string, person: string): void;
    /** This chat holds what an outside event's run reported. */
    outside(threadId: string): void;
  } | null;
}

function legacyResultsThread(routineName: string, task: TaskRecord): boolean {
  return task.title.endsWith(" · Results") || task.title === threadTitleFrom(`${routineName} · Results`);
}

export function createAutomationDestinations(deps: AutomationDestinationDeps) {
  const { store, cloud } = deps;
  const chatOfItsOwn = (botId: string, name: string, person: string) => {
    const threadId = store.createTask(botId, `${name} · Results`, false)?.threadId;
    if (threadId) cloud?.opened(threadId, person);
    return threadId;
  };
  /** The room conversation `threadId` belongs to, while `botId` is still a member and it is not archived. */
  const openRoom = (botId: string, threadId: string): string | undefined => {
    const room = store.groupByThread(threadId);
    if (!room || room.dm || !room.memberIds.includes(botId)) return undefined;
    const roomThread = store.roomThreadOf(threadId);
    if (roomThread === room.threadId) return roomThread;
    const conversation = store.groupTaskByThread(room.id, roomThread);
    return conversation && conversation.archivedAt === undefined ? roomThread : undefined;
  };
  /** The open room conversation a routine was made in: its runs report there, as the bot promised in that room. */
  const sourceRoom = (routine: Pick<Routine, "id" | "botId" | "sourceThreadId">): string | undefined => {
    const bot = store.bot(routine.botId);
    if (deps.team || !routine.sourceThreadId || !bot || bot.hidden || store.taskByThread(bot.id, routine.sourceThreadId)) return undefined;
    if (cloud && cloud.opener(routine.id) !== cloud.owner) return undefined;
    return openRoom(bot.id, routine.sourceThreadId);
  };
  return {
    sourceRoom,
    openRoom,
    /** The chat of its own an outside event's run reports into on a Cloud: never the person's, and never a wait's, which reports to the chat that set it. */
    eventChat(run: Pick<RoutineRun, "botId" | "routineName" | "resultsThreadId" | "eventSource">): string | undefined {
      const task = cloud && run.eventSource !== "wait" && run.resultsThreadId ? store.taskByThread(run.botId, run.resultsThreadId) : undefined;
      return task && legacyResultsThread(run.routineName, task) ? task.threadId : undefined;
    },
    routine(routine: Routine, forceNew: boolean): { threadId: string; main?: true } | undefined {
      const bot = store.bot(routine.botId);
      const opener = cloud?.opener(routine.id);
      const room = forceNew ? undefined : sourceRoom(routine);
      if (room) return { threadId: room };
      const main = bot && !bot.hidden ? deps.mainThread(bot.id) : undefined;
      // A routine outside work wrote reports nowhere a person already works, whatever chat it names.
      const chosen = !forceNew && opener !== CLOUD_OUTSIDE_KEY && routine.resultsThreadId && bot && !bot.hidden ? store.taskByThread(bot.id, routine.resultsThreadId) : undefined;
      // where several people use one workspace, a routine keeps the chat it was given
      if (chosen && !chosen.routineRunId && !cloud && deps.onePerson && !deps.onePerson()) return { threadId: chosen.threadId };
      if (main && (!cloud || opener === cloud.owner)) return { threadId: main, main: true };
      if (chosen && !chosen.routineRunId) return { threadId: chosen.threadId };
      const threadId = cloud ? chatOfItsOwn(routine.botId, routine.name, opener!) : undefined;
      return threadId ? { threadId } : undefined;
    },
    /** The starred chat a bot's run works in, as any turn there would, or undefined when it works apart and reports there.
     * Security invariant: a chat's lineage and level belong to its person, so a run joins it only where it is the owner's:
     * off a Cloud only while nobody else uses the workspace, on a Cloud for a routine the owner wrote and a chat no guest
     * wrote in, never on a Team Cloud, and never for a run whose words came from outside (runWorksInChat). */
    runChat(run: Pick<RoutineRun, "target" | "botId" | "routineId" | "triggerSource" | "eventSource" | "deliver" | "access" | "resultsThreadId">): string | undefined {
      if (!runWorksInChat(run) || deps.team) return undefined;
      const bot = store.bot(run.botId);
      if (!bot || bot.hidden) return undefined;
      if (run.resultsThreadId && !store.taskByThread(bot.id, run.resultsThreadId) && openRoom(bot.id, run.resultsThreadId)) return undefined;
      if (cloud ? run.triggerSource === "webhook" || cloud.opener(run.routineId) !== cloud.owner : !deps.onePerson?.()) return undefined;
      const main = deps.mainThread(bot.id);
      return main && (!cloud || cloud.ownersChat(main)) ? main : undefined;
    },
    event({ webhookId, webhookName, botId }: { webhookId: string; webhookName: string; botId: string }): string | undefined {
      const bot = store.bot(botId);
      if (!bot || bot.hidden) return undefined;
      if (!cloud) return deps.mainThread(botId);
      const earlier = deps.runs().find((run) => run.webhookId === webhookId && run.botId === botId && run.resultsThreadId)?.resultsThreadId;
      const kept = earlier ? store.taskByThread(botId, earlier) : undefined;
      const lines = kept && !kept.routineRunId ? store.messagesFor(kept.threadId) : undefined;
      const threadId = kept && lines && (lines.length === 0 || lines.some(cloud.reportFromOthers)) ? kept.threadId : chatOfItsOwn(botId, webhookName, cloud.owner);
      if (threadId) cloud.outside(threadId);
      return threadId;
    },
  };
}
