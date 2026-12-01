import { useEffect, useRef, useState } from "react";
import { LapsedCloud } from "@/components/LapsedCloud";
import { accountDashboardUrl } from "@/lib/account-dashboard";
import { lapsedScreenEnabled } from "@/lib/feature-flags";
import { t } from "@/lib/i18n";
import type { LapsedKind } from "@/lib/lapsed-cloud";
import { PHONE_AREAS, useReleases } from "@/lib/release-notes";
import type { MobileConnectionRecord } from "../../../shared/mobile-link";
import { useMobileAccount } from "../account/AccountGate";
import type { MobileCloud } from "../account/account-client";
import { usePlatform } from "../platform";
import { recordOrigins } from "./places";

export type LapsedPlaceCloud = { kind: LapsedKind; deleteAt: number | null; stoppedAt: number | null };

/** What a saved place's own account says of it when it is a paused cloud of theirs: ended, unpaid or its trial over. */
export function lapsedOf(record: Pick<MobileConnectionRecord, "origin" | "via">, clouds: readonly MobileCloud[]): LapsedPlaceCloud | null {
  const origins = recordOrigins(record);
  const cloud = clouds.find((entry) => entry.origin && origins.includes(entry.origin) && (entry.status === "ended" || entry.status === "payment_problem"));
  if (!cloud) return null;
  if (cloud.status === "ended") return { kind: "ended", deleteAt: cloud.deleteAfter ?? null, stoppedAt: cloud.stoppedAt ?? null };
  return { kind: cloud.payment?.trial ? "trial" : "payment", deleteAt: cloud.payment?.fixBy ?? null, stoppedAt: cloud.stoppedAt ?? null };
}

/** The place that didn't answer, when it is a paused cloud of the account in use; null otherwise, or while the switch is off. */
export function useLapsedPlace(record: MobileConnectionRecord | null): LapsedPlaceCloud | null {
  const account = useMobileAccount();
  const accountId = account?.account?.id ?? null;
  const [found, setFound] = useState<LapsedPlaceCloud | null>(null);
  const latest = useRef({ record, account });
  latest.current = { record, account };
  const key = record && accountId ? `${record.id}:${accountId}` : null;
  useEffect(() => {
    setFound(null);
    const { record: place, account: client } = latest.current;
    if (!key || !place || !client || !lapsedScreenEnabled()) return;
    let live = true;
    void client.places().then((places) => { if (live) setFound(places ? lapsedOf(place, places.clouds) : null); }, () => {});
    return () => { live = false; };
  }, [key]);
  return found;
}

/**
 * A saved dusk cloud that is paused, on the phone, in place of "can't reach": paused, how long its data is kept, what
 * shipped since. The store apps never link to where plans are paid (App Store 3.1.1, Play payments policy), so Come back
 * is there only where the dashboard may be linked, and the come-back offer never shows here.
 */
export function LapsedPlace({ lapsed, others, onSwitch, onRetry, onAddPlace, extra }: {
  lapsed: LapsedPlaceCloud;
  others: MobileConnectionRecord[];
  onSwitch(id: string): void;
  /** looks again: the phone coming back to the front may find the cloud paid for and running */
  onRetry(): void;
  onAddPlace?(): void;
  extra?: React.ReactNode;
}) {
  const platform = usePlatform();
  useEffect(() => platform.onResume?.(onRetry), [platform, onRetry]);
  const releases = useReleases(PHONE_AREAS, { native: platform.native });
  const other = others[0] ?? null;
  const here = other ? { label: t("lapsed.openPlace", { name: other.label }), onOpen: () => onSwitch(other.id) }
    : onAddPlace ? { label: t("mobile.unreachable.otherPlace"), onOpen: onAddPlace } : null;
  const comeBack = platform.native ? null : () => void accountDashboardUrl().then((url) => platform.openExternal(url));
  return (
    <main data-lapsed-place={lapsed.kind} className="dusk-mobile relative flex size-full flex-col overflow-y-auto bg-app px-5 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+56px)] text-ink">
      <LapsedCloud kind={lapsed.kind} deleteAt={lapsed.deleteAt} stoppedAt={lapsed.stoppedAt} releases={releases} offer={null} action="idle" layout="phone"
        onComeBack={comeBack} here={here} extra={extra} />
    </main>
  );
}
