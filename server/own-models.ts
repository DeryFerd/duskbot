import type { ModelSelection } from "../shared/wire.ts";

export type Backup = Pick<ModelSelection, "instanceId" | "model">;

/** As many backups as one bot, conversation or routine keeps. */
export const MAX_BACKUPS = 5;

const LIST_ERROR = "fallback must be a list of up to five { instanceId, model } entries";

/** One AI as asked for: an engine id and a model, trimmed; null when it is not one. */
export function cleanPick(value: unknown): Backup | null {
  const row = value && typeof value === "object" ? (value as { instanceId?: unknown; model?: unknown }) : null;
  if (!row || typeof row.instanceId !== "string" || !/^[\w.-]+$/.test(row.instanceId) || typeof row.model !== "string"
    || !row.model.trim() || row.model.length > 500) return null;
  return { instanceId: row.instanceId, model: row.model.trim() };
}

/** A backup list as asked for, in order and without repeats; `available` refuses an engine that is not here. */
export function parseBackups(value: unknown, available: (instanceId: string) => boolean = () => true):
  { ok: true; backups: Backup[] } | { ok: false; error: string } {
  if (!Array.isArray(value) || value.length > MAX_BACKUPS) return { ok: false, error: LIST_ERROR };
  const backups: Backup[] = [];
  for (const entry of value) {
    const pick = cleanPick(entry);
    if (!pick) return { ok: false, error: LIST_ERROR };
    if (!available(pick.instanceId)) return { ok: false, error: `fallback engine "${pick.instanceId}" is not available` };
    if (!backups.some((seen) => seen.instanceId === pick.instanceId && seen.model === pick.model)) backups.push(pick);
  }
  return { ok: true, backups };
}

/** What a conversation or a routine set for itself; absent fields follow whoever it belongs to. */
export interface OwnModels {
  modelSelection?: Backup;
  fallback?: Backup[];
}

/** `bot` as one conversation or routine run sees it: its own model while that engine is here (`available`), and its own
 * backups, an empty list included. */
export function withOwnModels<T extends { modelSelection: ModelSelection; fallback?: Backup[] }>(
  bot: T, own: OwnModels | null | undefined, available: (instanceId: string) => boolean,
): T {
  if (!own) return bot;
  const model = own.modelSelection && available(own.modelSelection.instanceId)
    && !(own.modelSelection.instanceId === bot.modelSelection.instanceId && own.modelSelection.model === bot.modelSelection.model)
    ? own.modelSelection : undefined;
  return {
    ...bot,
    ...(model ? { modelSelection: { instanceId: model.instanceId, model: model.model } } : {}),
    ...(own.fallback !== undefined ? { fallback: own.fallback.map((entry) => ({ ...entry })) } : {}),
  };
}
