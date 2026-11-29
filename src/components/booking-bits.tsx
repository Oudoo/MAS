import Link from "next/link";
import { Icon } from "@/components/icons";
import { Money, Ref, StatusChip } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/i18n";
import { addMinutes, formatDateKey, formatTime, cairoDateKey, type Lang } from "@/lib/time";

interface LineBooking {
  id: string;
  reference: string;
  status: string;
  startsAt: Date;
  endsAt: Date;
  prepMin: number;
  travelMin: number;
  locationType: "STUDIO" | "MOBILE";
  partySize: number;
  client: { fullName: string };
  service: { nameEn: string; nameAr: string };
  travelZone: { nameEn: string; nameAr: string } | null;
}

export function locationText(b: Pick<LineBooking, "locationType" | "travelZone">, lang: Lang, t: Dictionary): string {
  if (b.locationType === "STUDIO") return t.common.studio;
  return b.travelZone ? (lang === "ar" ? b.travelZone.nameAr : b.travelZone.nameEn) : t.common.onLocation;
}

export function leaveBy(b: Pick<LineBooking, "startsAt" | "prepMin" | "travelMin">): Date {
  return addMinutes(b.startsAt, -(b.prepMin + b.travelMin));
}

/** One booking as a scannable row: time · client · service · place · status. */
export function BookingLine({
  b,
  lang,
  t,
  href,
  showDate = false,
  trailing,
}: {
  b: LineBooking;
  lang: Lang;
  t: Dictionary;
  href: string;
  showDate?: boolean;
  trailing?: React.ReactNode;
}) {
  const ar = lang === "ar";
  return (
    <Link href={href} className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-paper-2 sm:px-5">
      <div className="w-[4.6rem] shrink-0 pt-0.5">
        {showDate ? <p className="text-[0.7rem] font-semibold text-muted">{formatDateKey(cairoDateKey(b.startsAt), lang)}</p> : null}
        <p className="tabular text-sm font-semibold text-ink"><bdi>{formatTime(b.startsAt, lang)}</bdi></p>
        <p className="tabular text-[0.7rem] text-muted"><bdi>{formatTime(b.endsAt, lang)}</bdi></p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-ink group-hover:text-plum">{b.client.fullName}</span>
          <StatusChip status={b.status} t={t} />
        </p>
        <p className="mt-0.5 text-sm text-ink-2">
          {ar ? b.service.nameAr : b.service.nameEn}
          {b.partySize > 1 ? ` · ${t.common.people(b.partySize)}` : ""}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <span className={cn("inline-flex items-center gap-1", b.locationType === "MOBILE" && "text-brass-ink")}>
            {b.locationType === "MOBILE" ? <Icon name="travel" width={14} height={14} /> : null}
            {locationText(b, lang, t)}
          </span>
          <span aria-hidden>·</span>
          <Ref value={b.reference} />
        </p>
      </div>
      {trailing ? <div className="shrink-0 text-end">{trailing}</div> : null}
    </Link>
  );
}

export function BalanceTag({ minor, lang, t }: { minor: number; lang: Lang; t: Dictionary }) {
  if (minor <= 0) return null;
  return (
    <span className="block text-xs">
      <span className="text-muted">{t.today.balance} </span>
      <Money minor={minor} lang={lang} className="font-semibold text-ink" />
    </span>
  );
}
