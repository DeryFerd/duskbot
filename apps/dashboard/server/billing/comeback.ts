import type { StoredInvoice, StoredSubscription } from "./store.ts";

/** how long a revealed come-back offer can still be taken at checkout */
export const COMEBACK_CLAIM_MS = 48 * 3_600_000;

const sold = (sub: StoredSubscription) => !sub.review && sub.source !== "admin_comp" && sub.source !== "ops_grant";

/** when a stopped plan's cloud stopped: an unpaid trial at its end, a failed charge at the failure, else at the period's end */
export function stoppedAt(sub: StoredSubscription): number {
  if (sub.paymentProblem?.trial && sub.trialEndsAt !== undefined) return sub.trialEndsAt;
  if (sub.paymentProblem) return sub.paymentProblem.since;
  return Math.min(sub.currentPeriodEnd ?? sub.updatedAt, sub.updatedAt);
}

/** the lapse a come-back offer is for: the id of the account's latest ended cloud plan, while the code is set, checkout is
 *  open, nothing of the account runs or is starting, and the account paid real money for a plan it bought; null otherwise */
export function comebackPeriod(accountId: string, subscriptions: readonly StoredSubscription[], invoices: readonly StoredInvoice[],
  input: { configured: boolean; checkoutOpen: boolean }): string | null {
  if (!input.configured || !input.checkoutOpen) return null;
  const own = subscriptions.filter(sub => sub.accountId === accountId);
  if (own.some(sub => sub.status !== "ended")) return null;
  const paid = invoices.some(invoice => invoice.accountId === accountId && invoice.status === "paid" && invoice.amountCents > 0
    && own.some(sub => (sub.id === invoice.subscriptionId || sub.checkoutId === invoice.checkoutId) && sold(sub)));
  if (!paid) return null;
  const latest = own.filter(sub => sub.cart.desktop.kind !== "none").sort((a, b) => stoppedAt(b) - stoppedAt(a))[0];
  return latest && sold(latest) ? latest.id : null;
}
