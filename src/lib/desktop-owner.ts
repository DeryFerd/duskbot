import { readSessionState, type SessionState } from "./session";

type OwnerBridge = { ownerResync?: () => Promise<boolean | null> } | undefined;

const RETRY_DELAYS_MS = [0, 600, 1500, 3000];

/** The desktop window's own server refused it: hand the server the desktop key again and read the session until it
 * lets the window in. `pair` when this page is not the desktop app's own server, so pairing is the right answer. */
export async function recoverDesktopOwner(
  bridge: OwnerBridge,
  read: () => Promise<SessionState> = () => readSessionState(),
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<SessionState | "pair" | "refused"> {
  if (!bridge?.ownerResync) return "pair";
  for (const delay of RETRY_DELAYS_MS) {
    await wait(delay);
    const sent = await bridge.ownerResync().catch(() => false);
    if (sent === null) return "pair";
    const session = await read();
    if (session.kind !== "unauthenticated") return session;
  }
  return "refused";
}
