import { soundsUnfinished } from "./vad";

/** Quiet after the last word before a turn goes, by how finished the words sound: a question goes as soon as the
 * person stops, a full sentence after a short beat, words with no ending wait out a breath, a trailing "and" or "um"
 * waits longest. */
export const TURN_QUIET_MS = { asked: 0, sentence: 850, open: 1_200, unfinished: 2_200 } as const;

const CLOSERS = `["'”’)\\]]*`;
const ASKED = new RegExp(`[?!？！]${CLOSERS}$`, "u");
const SENTENCE = new RegExp(`(?<!\\.)[.。]${CLOSERS}$`, "u");

export function turnQuietMs(said: string): number {
  const text = said.trim();
  if (!text || soundsUnfinished(text)) return TURN_QUIET_MS.unfinished;
  if (ASKED.test(text)) return TURN_QUIET_MS.asked;
  if (SENTENCE.test(text)) return TURN_QUIET_MS.sentence;
  return TURN_QUIET_MS.open;
}
