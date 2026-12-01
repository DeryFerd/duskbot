import { expect, it } from "vitest";
import { comebackPeriod, stoppedAt } from "./comeback.ts";
import { comebackConfig } from "./plans.ts";
import type { StoredInvoice, StoredSubscription } from "./store.ts";

const day = 86_400_000;
function sub(id: string, fields: Partial<StoredSubscription> = {}): StoredSubscription {
  return { id, accountId: "acct", providerSubscriptionId: `d_${id}`, checkoutId: `chk_${id}`, cart: { interval: "month", license: { kind: "none" }, desktop: { kind: "shared_s", region: "fsn1" } },
    totalCents: 2000, lines: [], status: "ended", licenseId: null, cloudId: `cloud_${id}`, currentPeriodStart: 0, currentPeriodEnd: 10 * day, cancelAtPeriodEnd: true,
    createdAt: 0, updatedAt: 11 * day, version: 1, ...fields };
}
function paid(subscriptionId: string, amountCents = 2000, status: StoredInvoice["status"] = "paid"): StoredInvoice {
  return { id: `inv_${subscriptionId}_${amountCents}`, accountId: "acct", providerPaymentId: `pay_${subscriptionId}_${amountCents}`, subscriptionId, checkoutId: `chk_${subscriptionId}`,
    amountCents, currency: "USD", status, description: "Plus", createdAt: 0 };
}
const on = { configured: true, checkoutOpen: true };

it("offers the come-back on the latest ended plan of an account that paid", () => {
  expect(comebackPeriod("acct", [sub("a")], [paid("a")], on)).toBe("a");
  expect(comebackPeriod("acct", [sub("a"), sub("b", { currentPeriodEnd: 40 * day, updatedAt: 41 * day })], [paid("a")], on)).toBe("b");
  expect(comebackPeriod("other", [sub("a")], [paid("a")], on)).toBeNull();
});

it("offers nothing without the code, with checkout closed, or while any plan of the account runs, waits on a card or starts", () => {
  expect(comebackPeriod("acct", [sub("a")], [paid("a")], { configured: false, checkoutOpen: true })).toBeNull();
  expect(comebackPeriod("acct", [sub("a")], [paid("a")], { configured: true, checkoutOpen: false })).toBeNull();
  for (const status of ["active", "cancelled", "pending", "payment_problem"] as const) {
    expect(comebackPeriod("acct", [sub("a", { status })], [paid("a")], on), status).toBeNull();
    expect(comebackPeriod("acct", [sub("a"), sub("b", { status })], [paid("a")], on), status).toBeNull();
  }
});

it("offers nothing to an account that never paid real money for a plan it bought", () => {
  expect(comebackPeriod("acct", [sub("a", { trialEndsAt: 3 * day })], [paid("a", 0)], on)).toBeNull();
  expect(comebackPeriod("acct", [sub("a")], [paid("a", 2000, "failed")], on)).toBeNull();
  expect(comebackPeriod("acct", [sub("a")], [paid("a", 2000, "refunded")], on)).toBeNull();
  expect(comebackPeriod("acct", [sub("a")], [], on)).toBeNull();
  expect(comebackPeriod("acct", [sub("a", { source: "ops_grant" })], [paid("a")], on)).toBeNull();
  expect(comebackPeriod("acct", [sub("a", { source: "admin_comp" })], [paid("a")], on)).toBeNull();
  expect(comebackPeriod("acct", [sub("a", { review: true })], [paid("a")], on)).toBeNull();
});

it("offers nothing when the latest lapse was a given plan, even after a paid one", () => {
  expect(comebackPeriod("acct", [sub("a"), sub("b", { source: "admin_comp", currentPeriodEnd: 40 * day, updatedAt: 41 * day })], [paid("a")], on)).toBeNull();
});

it("dates a stop by what stopped it", () => {
  expect(stoppedAt(sub("a"))).toBe(10 * day);
  expect(stoppedAt(sub("a", { currentPeriodEnd: 30 * day, updatedAt: 12 * day }))).toBe(12 * day);
  expect(stoppedAt(sub("a", { status: "payment_problem", paymentProblem: { since: 5 * day, fixBy: 35 * day, sent: [] } }))).toBe(5 * day);
  expect(stoppedAt(sub("a", { trialEndsAt: 3 * day, paymentProblem: { since: 3 * day + 60_000, fixBy: 10 * day, sent: [], trial: true } }))).toBe(3 * day);
});

it("reads the offer's env: no code is no offer, the percent defaults to 15 and must be 1 to 90", () => {
  expect(comebackConfig(undefined, "20")).toBeNull();
  expect(comebackConfig("  ", undefined)).toBeNull();
  expect(comebackConfig(" BACK15 ", undefined)).toEqual({ code: "BACK15", percent: 15 });
  expect(comebackConfig("BACK", "")).toEqual({ code: "BACK", percent: 15 });
  expect(comebackConfig("BACK", "90")).toEqual({ code: "BACK", percent: 90 });
  for (const bad of ["0", "91", "12.5", "ten"]) expect(() => comebackConfig("BACK", bad), bad).toThrow("Invalid DUSK_WINBACK_DISCOUNT_PERCENT.");
});
