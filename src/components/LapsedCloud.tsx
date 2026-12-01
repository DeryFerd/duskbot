import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { activeLocale, t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { releasesSince, type ComebackOffer, type LapsedKind } from "@/lib/lapsed-cloud";
import type { Release } from "@/lib/release-notes";
import "./lapsed-cloud.css";

export type LapsedAction = "idle" | "opening" | "opened" | "failed";

export type LapsedCloudProps = {
  kind: LapsedKind;
  deleteAt: number | null;
  stoppedAt: number | null;
  /** null while the release notes are read */
  releases: Release[] | null;
  offer: ComebackOffer | null;
  action: LapsedAction;
  layout: "desktop" | "phone";
  now?: number;
  onComeBack: (() => void) | null;
  /** the person's other way on: this computer on the desktop, another place on the phone */
  here: { label: string; onOpen(): void } | null;
  /** Remove from list, when the owner may */
  extra?: ReactNode;
};

const shortDay = (date: string | number) => new Intl.DateTimeFormat(activeLocale(), { month: "short", day: "numeric", timeZone: typeof date === "string" ? "UTC" : undefined })
  .format(typeof date === "string" ? new Date(`${date}T12:00:00Z`) : new Date(date));
const longDay = (at: number, now: number) => new Intl.DateTimeFormat(activeLocale(), { month: "long", day: "numeric", ...(new Date(at).getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}) }).format(new Date(at));

function keptLine(kind: LapsedKind, deleteAt: number | null, now: number): string {
  const date = deleteAt ? longDay(deleteAt, now) : null;
  if (kind === "payment") return date ? t("lapsed.keptPayment", { date }) : t("cloudHome.paymentStoppedBody");
  if (kind === "trial") return date ? t("lapsed.keptTrial", { date }) : t("lapsed.keptNoDate");
  return date ? t("lapsed.kept", { date }) : t("lapsed.keptNoDate");
}

function primaryLabel(kind: LapsedKind, offer: ComebackOffer | null): string {
  if (kind === "payment") return t("cloudAccount.updateCard");
  if (kind === "trial") return t("cloudHome.upgrade");
  return offer ? t("lapsed.comeBackOffer", { percent: offer.percent }) : t("lapsed.comeBack");
}

/** A button whose width follows its label, so a longer label grows it instead of jumping. */
function GrowingButton({ label, busy, onClick, className }: { label: string; busy: boolean; onClick: () => void; className: string }) {
  const measure = useRef<HTMLSpanElement | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => { if (measure.current) setWidth(measure.current.offsetWidth); }, [label]);
  return (
    <button type="button" data-lapsed-primary disabled={busy} aria-busy={busy} onClick={onClick} className={cn("lapsed-grow", className)}>
      <span aria-hidden className="lapsed-grow-measure" ref={measure}>{label}</span>
      <span className="lapsed-grow-label" style={width === null ? undefined : { width }}>
        <span key={label} className="lapsed-grow-text">{label}</span>
      </span>
    </button>
  );
}

/**
 * A paused dusk cloud, on this computer's screen or the phone: paused, how long its data is kept, the releases shipped
 * since it stopped read up from the day it stopped, the other way on, and one Come back. The come-back offer, once
 * revealed, arrives as the newest line of that list.
 */
export function LapsedCloud({ kind, deleteAt, stoppedAt, releases, offer, action, layout, now = Date.now(), onComeBack, here, extra }: LapsedCloudProps) {
  const { shown, more } = releasesSince(releases ?? [], stoppedAt, layout === "phone" ? 3 : 4);
  const busy = action === "opening";
  const phone = layout === "phone";
  const status = action === "opened" ? t("lapsed.opened") : action === "failed" ? t("cloudAccount.actionFailed") : null;
  return (
    <div data-lapsed={kind} data-lapsed-layout={layout} className={cn("lapsed grid w-full gap-x-16", phone ? "grid-cols-1 gap-y-6" : "max-w-[880px] grid-cols-1 gap-y-10 min-[760px]:grid-cols-[minmax(0,340px)_minmax(0,1fr)]")}>
      <section className="lapsed-in flex flex-col items-start gap-3" style={{ "--i": 0 } as React.CSSProperties}>
        <h1 role="status" className={cn("font-medium tracking-[-0.02em] text-ink", phone ? "text-[26px] leading-[1.15]" : "text-[24px] leading-[1.15]")}>{t("lapsed.title")}</h1>
        <p className={cn("text-pretty leading-relaxed text-ink-secondary", phone ? "text-[16px]" : "text-[14px]")}>{keptLine(kind, deleteAt, now)}</p>
        <div className={cn("flex flex-col items-start gap-2", phone ? "mt-2 w-full" : "mt-4")}>
          {onComeBack && <GrowingButton label={primaryLabel(kind, offer)} busy={busy} onClick={onComeBack}
            className={cn("ui-button ui-button-primary", phone ? "ui-button-lg w-full justify-center" : "ui-button-md px-4")} />}
          {here && <button type="button" data-lapsed-here onClick={here.onOpen} className={cn("ui-button", phone ? "ui-button-lg w-full justify-center" : "ui-button-md px-4")}>{here.label}</button>}
          <p role="status" aria-live="polite" className="min-h-5 text-[13px] text-ink-secondary">{status}</p>
          {extra}
        </div>
      </section>
      {(shown.length > 0 || offer) && (
        <section aria-labelledby="lapsed-since" className="lapsed-in min-w-0" style={{ "--i": 1 } as React.CSSProperties}>
          <h2 id="lapsed-since" className="mb-4 text-[13px] font-medium text-ink-secondary">{t("lapsed.since")}</h2>
          <ol className="lapsed-ledger">
            <li data-lapsed-offer={offer ? "" : undefined} className={cn("lapsed-offer", offer && "lapsed-offer-open")} aria-hidden={!offer}>
              <div className="lapsed-offer-body">
                <div className="lapsed-row lapsed-row-today">
                  <span className="lapsed-mark lapsed-mark-today" aria-hidden />
                  <span className="lapsed-when">{t("lapsed.today")}</span>
                  <span className="lapsed-what">
                    <span className="block font-medium text-ink">{t("lapsed.offerTitle")}</span>
                    <span className="block text-ink-secondary">{offer ? t("lapsed.offerBody", { percent: offer.percent, date: longDay(offer.claimUntil, now) }) : ""}</span>
                  </span>
                </div>
              </div>
            </li>
            {shown.map((release, index) => (
              <li key={release.version} className="lapsed-row lapsed-in" style={{ "--i": index + 2 } as React.CSSProperties}>
                <span className="lapsed-mark" aria-hidden />
                <span className="lapsed-when"><time dateTime={release.date}>{shortDay(release.date)}</time></span>
                <span className="lapsed-what text-ink">{release.title}</span>
              </li>
            ))}
            {more > 0 && (
              <li className="lapsed-row lapsed-in" style={{ "--i": shown.length + 2 } as React.CSSProperties}>
                <span className="lapsed-mark lapsed-mark-quiet" aria-hidden />
                <span className="lapsed-when" />
                <span className="lapsed-what text-ink-secondary">{t("lapsed.more", { count: more })}</span>
              </li>
            )}
            {stoppedAt ? (
              <li className="lapsed-row lapsed-row-left lapsed-in" style={{ "--i": shown.length + 3 } as React.CSSProperties}>
                <span className="lapsed-mark lapsed-mark-left" aria-hidden />
                <span className="lapsed-when"><time dateTime={new Date(stoppedAt).toISOString()}>{shortDay(stoppedAt)}</time></span>
                <span className="lapsed-what text-ink-secondary">{t("lapsed.left")}</span>
              </li>
            ) : null}
          </ol>
        </section>
      )}
    </div>
  );
}
