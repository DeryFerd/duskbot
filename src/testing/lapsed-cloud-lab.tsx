// The paused cloud's screen, three directions side by side behind a picker, on the real release notes. Query:
// ?v=a|b|c&kind=ended|payment|trial&offer=0|1|auto&theme=light|dark&layout=desktop|phone
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import changelog from "../../apps/site/public/landing/releases/changelog.json";
import { HomeScreen } from "../components/HomeScreen";
import { LapsedCloud, type LapsedAction } from "../components/LapsedCloud";
import { activeLocale, t } from "../lib/i18n";
import { releasesSince, useComebackOffer, type ComebackOffer, type LapsedKind } from "../lib/lapsed-cloud";
import { applyMotionSpeed } from "../lib/motion-speed";
import { applySkin, THEME_SKINS } from "../lib/skins";
import { parseChangelog } from "../../shared/release-notes";
import "../font-faces.css";
import "../styles.css";
import "../styles/motion.css";

const query = new URLSearchParams(location.search);
const NOW = Date.UTC(2026, 11, 1, 15, 0);
const STOPPED = Date.UTC(2026, 10, 24, 9, 0);
const DELETE_AT: Record<LapsedKind, number> = { ended: Date.UTC(2026, 11, 8, 9, 0), payment: Date.UTC(2026, 11, 24, 9, 0), trial: Date.UTC(2026, 11, 1, 9, 0) + 7 * 86_400_000 };
const RELEASES = parseChangelog(changelog);
const OFFER: ComebackOffer = { percent: 15, claimUntil: NOW + 48 * 3_600_000 };
const day = (at: number) => new Intl.DateTimeFormat(activeLocale(), { month: "long", day: "numeric" }).format(new Date(at));

type Direction = { id: "a" | "b" | "c"; name: string; bet: string };
const DIRECTIONS: Direction[] = [
  { id: "a", name: "Ledger", bet: "The release log read up from the day you left; the offer arrives as today's line." },
  { id: "b", name: "Two ways on", bet: "A choice, not a wall: the cloud and this computer side by side, the offer pinned to the cloud." },
  { id: "c", name: "Letter", bet: "Words only: one short note in sentences, the offer as its P.S." },
];

type Props = { kind: LapsedKind; offer: ComebackOffer | null; layout: "desktop" | "phone"; action: LapsedAction; onComeBack(): void };

function Primary({ kind, offer, full, onClick }: { kind: LapsedKind; offer: ComebackOffer | null; full?: boolean; onClick(): void }) {
  const label = kind === "payment" ? t("cloudAccount.updateCard") : kind === "trial" ? t("cloudHome.upgrade") : offer ? t("lapsed.comeBackOffer", { percent: offer.percent }) : t("lapsed.comeBack");
  return <button type="button" onClick={onClick} className={`ui-button ui-button-primary ${full ? "ui-button-lg w-full" : "ui-button-md px-4"}`}>{label}</button>;
}

function kept(kind: LapsedKind) {
  const date = day(DELETE_AT[kind]);
  return t(kind === "payment" ? "lapsed.keptPayment" : kind === "trial" ? "lapsed.keptTrial" : "lapsed.kept", { date });
}

function TwoWays({ kind, offer, layout, onComeBack }: Props) {
  const { shown } = releasesSince(RELEASES, STOPPED, 3);
  const phone = layout === "phone";
  return (
    <div className={`flex w-full max-w-[860px] flex-col gap-8 ${phone ? "" : "px-2"}`}>
      <div className="flex flex-col gap-2">
        <h1 className="text-[24px] font-medium leading-[1.15] tracking-[-0.02em]">{t("lapsed.title")}</h1>
        <p className="max-w-[520px] text-[14px] leading-relaxed text-ink-secondary">{kept(kind)}</p>
      </div>
      <div className={`grid gap-3 ${phone ? "grid-cols-1" : "grid-cols-[1.4fr_1fr]"}`}>
        <section className="flex flex-col gap-4 rounded-[16px] bg-ink/[0.045] p-5">
          {offer && <p className="rounded-[10px] bg-accent/15 px-3 py-2 text-[13px] leading-5 text-ink"><span className="font-medium">{t("lapsed.offerTitle")}.</span> {t("lapsed.offerBody", { percent: offer.percent, date: day(offer.claimUntil) })}</p>}
          <p className="text-[13px] font-medium text-ink-secondary">{t("lapsed.since")}</p>
          <ul className="flex flex-col gap-2 text-[14px] leading-5">{shown.map((r) => <li key={r.version}>{r.title}</li>)}</ul>
          <div className="mt-auto pt-2"><Primary kind={kind} offer={offer} full={phone} onClick={onComeBack} /></div>
        </section>
        <section className="flex flex-col gap-3 rounded-[16px] bg-ink/[0.025] p-5">
          <p className="text-[15px] font-medium">This computer</p>
          <p className="text-[14px] leading-relaxed text-ink-secondary">Keep working here while your cloud is paused.</p>
          <div className="mt-auto pt-2"><button type="button" className={`ui-button ${phone ? "ui-button-lg w-full" : "ui-button-md px-4"}`}>{t("lapsed.here")}</button></div>
        </section>
      </div>
    </div>
  );
}

function Letter({ kind, offer, layout, onComeBack }: Props) {
  const { shown, more } = releasesSince(RELEASES, STOPPED, 3);
  const phone = layout === "phone";
  const titles = shown.map((r) => r.title.charAt(0).toLowerCase() + r.title.slice(1));
  return (
    <article className={`flex w-full flex-col gap-4 ${phone ? "" : "max-w-[480px]"}`}>
      <h1 className="text-[24px] font-medium leading-[1.15] tracking-[-0.02em]">{t("lapsed.title")}</h1>
      <p className="text-[15px] leading-[1.65] text-ink-secondary">{kept(kind)}</p>
      <p className="text-[15px] leading-[1.65] text-ink">Since it paused on {day(STOPPED)} we shipped {shown.length + more} updates: {titles.join("; ")}.</p>
      <p className={`text-[15px] leading-[1.65] ${offer ? "opacity-100" : "opacity-0"}`} aria-hidden={!offer}>
        <span className="text-ink-secondary">P.S. </span>{offer ? t("lapsed.offerBody", { percent: offer.percent, date: day(offer.claimUntil) }) : " "}
      </p>
      <div className={`mt-2 flex gap-2 ${phone ? "flex-col" : ""}`}>
        <Primary kind={kind} offer={offer} full={phone} onClick={onComeBack} />
        <button type="button" className={`ui-button ${phone ? "ui-button-lg w-full" : "ui-button-md px-4"}`}>{t("lapsed.here")}</button>
      </div>
    </article>
  );
}

/** what ships today with the switch off, for the before shot */
function Today({ kind }: { kind: LapsedKind }) {
  const view = kind === "ended" ? { screen: "ended" as const, name: "My Cloud", deleteAt: DELETE_AT.ended, removable: true as const }
    : { screen: "payment" as const, name: "My Cloud", deleteAt: DELETE_AT[kind], ...(kind === "trial" ? { trial: true as const } : {}) };
  const bridge = { state: async () => view, onState: () => () => {}, retry: async () => view, signIn: async () => {}, repair: async () => {}, remove: async () => "failed" as const };
  return <HomeScreen bridge={bridge} manage={async () => {}} />;
}

function Stage() {
  const [v, setV] = useState<Direction["id"]>((query.get("v") as Direction["id"]) || "a");
  const [kind, setKind] = useState<LapsedKind>((query.get("kind") as LapsedKind) || "ended");
  const offerMode = query.get("offer") ?? "auto";
  const layout = query.get("layout") === "phone" ? "phone" : "desktop";
  const [action, setAction] = useState<LapsedAction>("idle");
  const root = useRef<HTMLDivElement | null>(null);
  const { offer: revealed, claim } = useComebackOffer({ available: kind === "ended" && offerMode === "auto", ask: async () => OFFER, root });
  const offer = kind !== "ended" ? null : offerMode === "1" ? OFFER : offerMode === "0" ? null : revealed;
  const onComeBack = () => { setAction("opening"); void claim().then(() => setTimeout(() => setAction("opened"), 700)); };
  const props: Props = { kind, offer, layout, action, onComeBack };
  const picker = query.get("chrome") !== "0";
  if (query.get("v") === "now") return <Today kind={kind} />;
  return (
    <div ref={root} className="min-h-screen bg-app text-ink">
      {picker && (
        <nav aria-label="Directions" className="flex flex-wrap items-center gap-2 px-6 pt-5 text-[13px]">
          {DIRECTIONS.map((d) => <button key={d.id} type="button" onClick={() => setV(d.id)} className={`ui-button ${v === d.id ? "ui-button-primary" : ""}`}>{d.id.toUpperCase()} {d.name}</button>)}
          <span className="mx-2 text-ink-tertiary">|</span>
          {(["ended", "payment", "trial"] as const).map((k) => <button key={k} type="button" onClick={() => setKind(k)} className={`ui-button ${kind === k ? "bg-ink/10" : ""}`}>{k}</button>)}
          <p className="basis-full pt-1 text-ink-secondary">{DIRECTIONS.find((d) => d.id === v)!.bet}</p>
        </nav>
      )}
      <main className={`flex ${layout === "phone" ? "px-5 pb-10 pt-14" : "justify-center px-10 pb-16 pt-[12vh]"}`}>
        {v === "a" && <LapsedCloud kind={kind} deleteAt={DELETE_AT[kind]} stoppedAt={STOPPED} releases={RELEASES} offer={offer} action={action} layout={layout} now={NOW}
          onComeBack={onComeBack} here={{ label: layout === "phone" ? t("mobile.unreachable.otherPlace") : t("lapsed.here"), onOpen: () => {} }} />}
        {v === "b" && <TwoWays {...props} />}
        {v === "c" && <Letter {...props} />}
      </main>
    </div>
  );
}

applySkin(query.get("theme") === "dark" ? THEME_SKINS.dark : THEME_SKINS.light);
applyMotionSpeed(document.documentElement);
createRoot(document.getElementById("root")!).render(<Stage />);
