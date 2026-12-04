// manage_bot_skills: one of the person's bots lists, installs, switches on or off the skills of ANOTHER bot they own.
// Security: a skill loads into every turn of the bot it is on, so only a turn the owner started in their own one-to-one
// chat may change one. A Team Cloud, a guest, a room, a routine or webhook run, an API thread and work handed in by
// another bot never do, and the target must be a bot the sender may manage (same owner, within its reach).
import { createHash } from "node:crypto";
import type { ServerResponse } from "node:http";
import { z } from "zod";

import { BOT_SKILLS_PATH } from "../drivers/agents-skill-tools.ts";
import type { json as sendJson } from "../harness/http.ts";
import { canManage, reachRefusal, resolveTeammate, type RosterMember } from "../peer-roster.ts";
import { PASS } from "../routes/table.ts";
import { skillCurator } from "../skill-curator.ts";
import { installSkill, listSkills, parseSkillMd, readSkillFile, setSkillEnabled, type SkillListing } from "../skills.ts";

/** What the harness knows about the turn asking, from its own records. */
export interface SkillManageTurn {
  team: boolean;
  /** A guest, an API caller or anyone but the owner wrote in this conversation, or a Cloud home cannot prove the owner did. */
  notOwner: boolean;
  room: boolean;
  /** A routine, webhook or other unattended run. */
  automation: boolean;
  /** Work another bot handed in, or a run from outside the app. */
  handedIn: boolean;
  /** The person's own message started this turn. */
  personStarted: boolean;
}

export const SKILL_MANAGE_REFUSALS = {
  team: "On a team, each bot's skills are set by its owner in that bot's Skills settings. Tell the person.",
  notOwner: "Only the owner, in their own chat with you, can change another bot's skills, and this conversation is not that.",
  room: "Another bot's skills can't be changed from a room. Ask the person to ask you in your own chat.",
  automation: "A routine, webhook or handed-in run cannot change another bot's skills; only the person's own message can.",
} as const;

export function skillManageRefusal(turn: SkillManageTurn): string | null {
  if (turn.team) return SKILL_MANAGE_REFUSALS.team;
  if (turn.notOwner) return SKILL_MANAGE_REFUSALS.notOwner;
  if (turn.room) return SKILL_MANAGE_REFUSALS.room;
  if (turn.automation || turn.handedIn) return SKILL_MANAGE_REFUSALS.automation;
  if (!turn.personStarted) return SKILL_MANAGE_REFUSALS.notOwner;
  return null;
}

export type SkillTarget<T> = { ok: true; target: T } | { ok: false; status: number; error: string };

export function skillTarget<T extends RosterMember>(bots: readonly T[], sender: T, raw: string): SkillTarget<T> {
  const resolved = resolveTeammate(bots, sender, raw);
  if ("error" in resolved) return { ok: false, status: 404, error: resolved.error };
  const target = bots.find((bot) => bot.id === resolved.id);
  if (!target) return { ok: false, status: 404, error: "No such bot: call list_bots and copy its id." };
  if (target.id === sender.id) return { ok: false, status: 400, error: "for_bot_id is another bot. Your own skills change through skill_manage, or the person does it in your Skills settings." };
  const unreachable = reachRefusal(sender, target);
  if (unreachable) return { ok: false, status: 403, error: unreachable.replace("nothing was sent", "nothing was changed") };
  if (!canManage(sender, target)) return { ok: false, status: 403, error: `${target.name} belongs to someone else, so its skills are theirs to change. Nothing was changed.` };
  return { ok: true, target };
}

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list"), forBotId: z.string().min(1).max(200) }).strict(),
  z.object({
    action: z.literal("install"),
    forBotId: z.string().min(1).max(200),
    skillMd: z.string().min(1).optional(),
    ownSkill: z.string().min(1).max(64).optional(),
  }).strict().refine((body) => (body.skillMd === undefined) !== (body.ownSkill === undefined)),
  z.object({ action: z.enum(["enable", "disable"]), forBotId: z.string().min(1).max(200), name: z.string().min(1).max(64) }).strict(),
]);

const line = (skill: SkillListing) => `${skill.name} (${skill.enabled ? "on" : "off"}): ${skill.description}`;

export function createBotSkillManage<T extends RosterMember>(deps: { bots(): readonly T[] }) {
  return {
    async internal(ctx: {
      method: string; path: string; res: ServerResponse; json: typeof sendJson; sender: T; turn: () => SkillManageTurn; readBody: () => Promise<unknown>;
    }): Promise<typeof PASS | void> {
      if (ctx.path !== BOT_SKILLS_PATH) return PASS;
      if (ctx.method !== "POST") return ctx.json(ctx.res, 405, { error: "method not allowed" });
      const parsed = bodySchema.safeParse(await ctx.readBody());
      if (!parsed.success) return ctx.json(ctx.res, 400, { error: "manage_bot_skills needs action and for_bot_id; install takes skill_md or own_skill, enable and disable take name." });
      const refused = skillManageRefusal(ctx.turn());
      if (refused) return ctx.json(ctx.res, 403, { error: refused });
      const found = skillTarget(deps.bots(), ctx.sender, parsed.data.forBotId);
      if (!found.ok) return ctx.json(ctx.res, found.status, { error: found.error });
      const { target } = found;
      const body = parsed.data;

      if (body.action === "list") {
        const skills = listSkills(target.id);
        return ctx.json(ctx.res, 200, { text: skills.length ? `${target.name}'s skills:\n${skills.map(line).join("\n")}` : `${target.name} has no skills of its own yet.` });
      }
      if (body.action !== "install") {
        if (!listSkills(target.id).some((skill) => skill.name === body.name)) return ctx.json(ctx.res, 404, { error: `${target.name} has no skill named "${body.name}". List them first.` });
        const result = setSkillEnabled(target.id, body.name, body.action === "enable");
        if ("error" in result) return ctx.json(ctx.res, 409, { error: result.error });
        if (body.action === "enable") skillCurator.restore(target.id, body.name);
        return ctx.json(ctx.res, 200, { text: `${body.name} is now ${result.enabled ? "on" : "off"} for ${target.name}. Tell the person in one line.` });
      }

      const text = body.skillMd ?? readSkillFile(ctx.sender.id, body.ownSkill!);
      if (text === null) return ctx.json(ctx.res, 404, { error: `You have no skill named "${body.ownSkill}" to copy.` });
      const skill = parseSkillMd(text);
      if ("error" in skill) return ctx.json(ctx.res, 400, { error: `That SKILL.md is not valid: ${skill.error}` });
      // A copy already in the bot's folder was picked up there: the same bytes only need switching on.
      const existing = listSkills(target.id).find((one) => one.name === skill.name);
      const installed = existing
        ? existing.sha256 === createHash("sha256").update(text).digest("hex") ? existing : { error: `${target.name} already has a different skill named "${skill.name}". Choose another name, or ask the person to remove the old one.` }
        : installSkill(target.id, `bot:${ctx.sender.id}`, [{ path: "SKILL.md", content: text }]);
      if ("error" in installed) return ctx.json(ctx.res, 409, { error: installed.error });
      // The scan's flags are for a person to read first, as with every import.
      if (installed.warnings.some((warning) => !warning.startsWith("skipped supporting file"))) {
        return ctx.json(ctx.res, 200, { text: `Added ${skill.name} to ${target.name}, but left it off: its text was flagged (${installed.warnings.join("; ")}). The person can read it and switch it on in ${target.name}'s Skills settings. Tell them.` });
      }
      const enabled = installed.enabled ? installed : setSkillEnabled(target.id, skill.name, true);
      if ("error" in enabled) return ctx.json(ctx.res, 409, { error: enabled.error });
      skillCurator.restore(target.id, skill.name);
      return ctx.json(ctx.res, 200, { text: `Added ${skill.name} to ${target.name} and switched it on; it loads from ${target.name}'s next turn. Tell the person in one line.` });
    },
  };
}
