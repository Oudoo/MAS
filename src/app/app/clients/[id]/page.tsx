import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { Card, CardHeader, EmptyState, Money, PaymentStateText, Phone, Ref, StatusChip } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getI18n } from "@/lib/i18n/server";
import { cairoDateKey, formatDateKey } from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { getClientDetail } from "@/server/queries";
import { type LookValues, LookEditor, ProfileEditor } from "./client-forms";

export async function generateMetadata(props: PageProps<"/app/clients/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const c = await db.client.findUnique({ where: { id }, select: { fullName: true } });
  return { title: c?.fullName ?? "Client" };
}

export default async function ClientPage(props: PageProps<"/app/clients/[id]">) {
  const { id } = await props.params;
  await requireOwnerPage(`/app/clients/${id}`);
  const { lang, t } = await getI18n();
  const detail = await getClientDetail(id);
  if (!detail) notFound();
  const { client: c, bookings, balanceDue } = detail;
  const ar = lang === "ar";
  const visits = bookings.filter((b) => b.booking.status === "COMPLETED").length;
  const bookingOptions = bookings.map((b) => ({
    id: b.booking.id,
    label: `${b.booking.reference} · ${formatDateKey(cairoDateKey(b.booking.startsAt), lang)} · ${ar ? b.booking.service.nameAr : b.booking.service.nameEn}`,
  }));

  const blankLook: LookValues = {
    lookId: null,
    clientId: c.id,
    bookingId: null,
    title: "",
    occasion: "",
    lookDate: cairoDateKey(new Date()),
    isTrial: false,
    approved: false,
    finish: "",
    coverage: "",
    skinPrep: "",
    lipShade: "",
    trialFeedback: "",
    adjustments: "",
    privateNotes: "",
    products: [{ area: "BASE", product: "", shade: "", note: "" }],
  };

  return (
    <>
      <Link href="/app/clients" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-plum">
        <Icon name="arrow" width={16} height={16} className="rotate-180 rtl:rotate-0" />
        {t.client.back}
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{t.clients.visits(visits)}{visits > 1 ? ` · ${t.clients.returning}` : ""}</p>
          <h1 className="font-display mt-1 text-[2.3rem] leading-tight text-ink sm:text-5xl">{c.fullName}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-ink-2">
            <Phone e164={c.phone} />
            {c.email ? <bdi dir="ltr">{c.email}</bdi> : null}
            <span>{c.preferredLanguage === "ar" ? "العربية" : "English"}</span>
            {c.source ? <span className="text-muted">{t.client.source}: {c.source}</span> : null}
          </p>
        </div>
        {balanceDue > 0 ? (
          <p className="rounded-xl border border-danger/25 bg-danger-soft px-4 py-2 text-sm">
            <span className="text-danger">{t.client.balanceDue}</span>{" "}
            <Money minor={balanceDue} lang={lang} className="font-semibold text-ink" />
          </p>
        ) : null}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card aria-labelledby="looks-title">
          <CardHeader
            id="looks-title"
            title={t.client.looks}
            hint={t.client.looksIntro}
            action={<LookEditor initial={blankLook} mode="create" trigger={t.looks.newLook} bookings={bookingOptions} />}
          />
          {c.looks.length ? (
            <ol className="divide-y divide-line">
              {c.looks.map((look) => {
                const values: LookValues = {
                  lookId: look.id,
                  clientId: c.id,
                  bookingId: look.bookingId,
                  title: look.title,
                  occasion: look.occasion ?? "",
                  lookDate: cairoDateKey(look.lookDate),
                  isTrial: look.isTrial,
                  approved: look.approved,
                  finish: look.finish ?? "",
                  coverage: look.coverage ?? "",
                  skinPrep: look.skinPrep ?? "",
                  lipShade: look.lipShade ?? "",
                  trialFeedback: look.trialFeedback ?? "",
                  adjustments: look.adjustments ?? "",
                  privateNotes: look.privateNotes ?? "",
                  products: look.products.map((p) => ({ area: p.area, product: p.product, shade: p.shade ?? "", note: p.note ?? "" })),
                };
                return (
                  <li key={look.id} className="p-4 sm:p-5" data-testid="look-card">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-2xl text-ink"><bdi>{look.title}</bdi></h3>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                          {formatDateKey(cairoDateKey(look.lookDate), lang, "long")}
                          {look.occasion ? <span>· <bdi>{look.occasion}</bdi></span> : null}
                          <span>· {t.looks.version(look.version)}</span>
                          {look.booking ? <Link href={`/app/bookings/${look.booking.id}`} className="font-semibold text-plum hover:underline">· <Ref value={look.booking.reference} /></Link> : null}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        {look.isTrial ? <span className="rounded-full bg-info-soft px-2 py-0.5 text-xs font-semibold text-info">{t.looks.trialBadge}</span> : null}
                        {look.approved ? <span className="rounded-full bg-ok-soft px-2 py-0.5 text-xs font-semibold text-ok">✓ {t.looks.approvedBadge}</span> : null}
                      </div>
                    </div>

                    {look.lipShade ? (
                      <p className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-lg border border-plum/25 bg-plum-soft/50 px-3 py-1.5 text-sm">
                        <span className="text-xs font-semibold text-plum">{t.looks.lipShade}</span>
                        <span className="font-semibold text-ink" data-testid="lip-shade"><bdi>{look.lipShade}</bdi></span>
                      </p>
                    ) : null}

                    <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
                      {look.finish ? <div><dt className="text-xs text-muted">{t.looks.finish}</dt><dd className="text-ink"><bdi>{look.finish}</bdi></dd></div> : null}
                      {look.coverage ? <div><dt className="text-xs text-muted">{t.looks.coverage}</dt><dd className="text-ink"><bdi>{look.coverage}</bdi></dd></div> : null}
                      {look.skinPrep ? <div className="sm:col-span-3"><dt className="text-xs text-muted">{t.looks.skinPrep}</dt><dd className="text-ink"><bdi>{look.skinPrep}</bdi></dd></div> : null}
                    </dl>

                    {look.products.length ? (
                      <table className="mt-3 w-full text-sm">
                        <caption className="sr-only">{t.looks.products}</caption>
                        <thead>
                          <tr className="border-b border-line text-xs text-muted">
                            <th scope="col" className="py-1.5 text-start font-semibold">{t.looks.area}</th>
                            <th scope="col" className="py-1.5 text-start font-semibold">{t.looks.product}</th>
                            <th scope="col" className="py-1.5 text-start font-semibold">{t.looks.shade}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line/70">
                          {look.products.map((p) => (
                            <tr key={p.id}>
                              <td className="py-1.5 pe-2 align-top text-xs font-semibold text-brass-ink">{t.lookAreas[p.area as keyof typeof t.lookAreas] ?? p.area}</td>
                              <td className="py-1.5 pe-2 align-top text-ink">
                                <bdi>{p.product}</bdi>
                                {p.note ? <span className="block text-xs text-muted"><bdi>{p.note}</bdi></span> : null}
                              </td>
                              <td className="py-1.5 align-top font-medium text-ink"><bdi>{p.shade ?? "—"}</bdi></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : null}

                    {look.trialFeedback || look.adjustments ? (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {look.trialFeedback ? (
                          <div className="rounded-lg bg-info-soft/70 p-3 text-sm">
                            <p className="text-xs font-semibold text-info">{t.looks.trialFeedback}</p>
                            <p className="mt-0.5 text-ink" data-testid="trial-feedback"><bdi>{look.trialFeedback}</bdi></p>
                          </div>
                        ) : null}
                        {look.adjustments ? (
                          <div className="rounded-lg bg-warn-soft/70 p-3 text-sm">
                            <p className="text-xs font-semibold text-warn">{t.looks.adjustments}</p>
                            <p className="mt-0.5 text-ink"><bdi>{look.adjustments}</bdi></p>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    {look.privateNotes ? (
                      <p className="mt-2 text-xs text-ink-2"><span className="font-semibold">{t.looks.privateNotes}:</span> <bdi>{look.privateNotes}</bdi></p>
                    ) : null}

                    <div className="mt-3 flex flex-wrap gap-2">
                      <LookEditor initial={values} mode="update" trigger={t.looks.edit} bookings={bookingOptions} />
                      <LookEditor
                        initial={{ ...values, lookDate: cairoDateKey(new Date()), approved: false, trialFeedback: "", adjustments: "" }}
                        mode="new-version"
                        trigger={t.looks.newVersion}
                        bookings={bookingOptions}
                      />
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyState>{t.client.noLooks}</EmptyState>
          )}
        </Card>

        <div className="flex flex-col gap-5">
          <Card aria-labelledby="profile-title">
            <CardHeader id="profile-title" title={t.client.profile} />
            <div className="p-4 sm:p-5">
              <dl className="space-y-3 text-sm">
                {[
                  [t.client.skinType, c.skinType],
                  [t.client.skinNotes, c.skinNotes],
                  [t.client.preferences, c.preferences],
                ].map(([term, value]) => (
                  <div key={term}>
                    <dt className="text-xs font-semibold text-muted">{term}</dt>
                    <dd className="text-ink">{value || "—"}</dd>
                  </div>
                ))}
                <div className="rounded-lg border border-dashed border-line-strong bg-paper-2 p-3">
                  <dt className="text-xs font-semibold text-muted">{t.client.privateNotes} · {t.client.privateHint}</dt>
                  <dd className="mt-0.5 text-ink"><bdi>{c.privateNotes || "—"}</bdi></dd>
                </div>
              </dl>
              <div className="mt-4">
                <ProfileEditor
                  initial={{
                    clientId: c.id,
                    fullName: c.fullName,
                    phone: c.phone,
                    email: c.email ?? "",
                    preferredLanguage: c.preferredLanguage === "ar" ? "ar" : "en",
                    skinType: c.skinType ?? "",
                    skinNotes: c.skinNotes ?? "",
                    preferences: c.preferences ?? "",
                    privateNotes: c.privateNotes ?? "",
                  }}
                />
              </div>
            </div>
          </Card>

          <Card aria-labelledby="cbookings-title">
            <CardHeader id="cbookings-title" title={t.client.bookings} />
            {bookings.length ? (
              <ul className="divide-y divide-line">
                {bookings.map(({ booking: b, finance }) => (
                  <li key={b.id}>
                    <Link href={`/app/bookings/${b.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-paper-2 sm:px-5">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ink">{ar ? b.service.nameAr : b.service.nameEn}</span>
                        <span className="block text-xs text-muted">{formatDateKey(cairoDateKey(b.startsAt), lang)} · <Ref value={b.reference} /></span>
                      </span>
                      <span className={cn("flex flex-col items-end gap-1")}>
                        <StatusChip status={b.status} t={t} />
                        {b.status !== "PENDING" ? <PaymentStateText state={finance.state} t={t} /> : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>{t.client.noBookings}</EmptyState>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
