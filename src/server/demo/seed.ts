/**
 * Deterministic, idempotent demo seed.
 *
 * - Every fixture has a fixed ID and is upserted, so running the seed twice
 *   produces the same records (no duplicates).
 * - Dates are relative to a baseline (DEMO_BASELINE or "today" in Cairo), so
 *   the walkthrough always has appointments today and in the coming days.
 * - Records created during a demo (new requests, payments) are left alone;
 *   use `npm run demo:reset` to wipe everything and start clean.
 */

import type { PrismaClient } from "@/generated/prisma/client";
import { egp } from "@/lib/money";
import { addDaysToKey, addMinutes, cairoDateKey, cairoToUtc, isValidDateKey } from "@/lib/time";
import { hashPasscode, verifyPasscode } from "@/server/auth/passcode";
import { OWNER_USER_ID_CONST } from "./constants";
import { DEMO_HOURS, DEMO_RESOURCES, DEMO_SAMPLE_INQUIRIES, DEMO_SERVICES, DEMO_SETTINGS, DEMO_ZONES } from "./fixtures";
import { placeService, quoteFor, timingFor } from "@/server/domain/scheduling";

type ServiceFixture = (typeof DEMO_SERVICES)[number];
type ZoneFixture = (typeof DEMO_ZONES)[number];

const LEAD = "demo-res-sheko";
const ASSISTANT = "demo-res-nour";
const ACTOR = "owner:Sheko (demo seed)";

export function resolveBaseline(input?: string | null, now: Date = new Date()): string {
  const value = input?.trim();
  if (value) {
    if (!isValidDateKey(value)) throw new Error(`DEMO_BASELINE must be YYYY-MM-DD, got "${value}"`);
    return value;
  }
  return cairoDateKey(now);
}

const svc = (slug: string): ServiceFixture => {
  const s = DEMO_SERVICES.find((x) => x.slug === slug);
  if (!s) throw new Error(`Unknown service ${slug}`);
  return s;
};
const zone = (slug: string): ZoneFixture => {
  const z = DEMO_ZONES.find((x) => x.slug === slug);
  if (!z) throw new Error(`Unknown zone ${slug}`);
  return z;
};

const CLIENTS = [
  {
    id: "demo-cl-salma",
    fullName: "Salma Adel",
    phone: "+201005550101",
    email: "salma.adel@example.com",
    preferredLanguage: "ar",
    source: "Instagram",
    skinType: "Combination — dry cheeks",
    skinNotes: "Reacts to heavy fragrance; prefers fragrance-free setting spray.",
    preferences: "Soft glam, lifted lashes (no heavy strips), nude-rose lips.",
    privateNotes: "Likes to check the look in daylight by the window before leaving. Usually brings her sister.",
  },
  {
    id: "demo-cl-hana",
    fullName: "Hana Mostafa",
    phone: "+201115550102",
    email: "hana.m@example.com",
    preferredLanguage: "en",
    source: "Referral — Salma Adel",
    skinType: "Normal to oily T-zone",
    skinNotes: "Shine control needed on forehead for flash photography.",
    preferences: "Soft classic bridal; smudged wing; minimal contour.",
    privateNotes: "Wedding photographer prefers matte skin. Mother will pay the balance.",
  },
  {
    id: "demo-cl-mariam",
    fullName: "Mariam Fathy",
    phone: "+201225550103",
    email: null,
    preferredLanguage: "ar",
    source: "WhatsApp",
    skinType: "Dry",
    skinNotes: "Needs a rich moisturiser 20 minutes before base.",
    preferences: "Glowing skin, champagne eyes, rosy lip.",
    privateNotes: "Party of four. Mother prefers a lighter look than the bride.",
  },
  { id: "demo-cl-dina", fullName: "Dina Hassan", phone: "+201005550104", email: null, preferredLanguage: "ar", source: "Instagram", skinType: "Normal", skinNotes: null, preferences: "Bold eye, nude lip.", privateNotes: null },
  { id: "demo-cl-rana", fullName: "Rana Sherif", phone: "+201015550105", email: "rana.sherif@example.com", preferredLanguage: "en", source: "Public booking page", skinType: "Oily", skinNotes: null, preferences: "Natural engagement look.", privateNotes: "Gate code shared by phone on the day." },
  { id: "demo-cl-farida", fullName: "Farida Nabil", phone: "+201125550106", email: null, preferredLanguage: "ar", source: "WhatsApp", skinType: null, skinNotes: null, preferences: null, privateNotes: "Promised to transfer the remaining EGP 500 by InstaPay." },
  { id: "demo-cl-malak", fullName: "Malak Youssef", phone: "+201205550107", email: null, preferredLanguage: "en", source: "Instagram", skinType: null, skinNotes: null, preferences: null, privateNotes: null },
  { id: "demo-cl-jana", fullName: "Jana Mahmoud", phone: "+201005550108", email: "jana.m@example.com", preferredLanguage: "en", source: "Public booking page", skinType: "Sensitive", skinNotes: "Patch-tests new lash glue.", preferences: "Soft smoky eye.", privateNotes: null },
  { id: "demo-cl-aya", fullName: "Aya Ibrahim", phone: "+201015550109", email: "aya.ibrahim@example.com", preferredLanguage: "ar", source: "Public booking page", skinType: null, skinNotes: null, preferences: null, privateNotes: null },
  { id: "demo-cl-nada", fullName: "Nada Waleed", phone: "+201115550110", email: null, preferredLanguage: "ar", source: "WhatsApp", skinType: null, skinNotes: null, preferences: null, privateNotes: null },
  { id: "demo-cl-yara", fullName: "Yara Gamal", phone: "+201225550111", email: null, preferredLanguage: "en", source: "Referral", skinType: "Combination", skinNotes: null, preferences: "Wants an everyday 10-minute routine.", privateNotes: null },
  { id: "demo-cl-habiba", fullName: "Habiba Tarek", phone: "+201205550112", email: "habiba.t@example.com", preferredLanguage: "en", source: "Instagram", skinType: "Normal", skinNotes: null, preferences: "Glowing classic.", privateNotes: null },
  { id: "demo-cl-lina", fullName: "Lina Ashraf", phone: "+201005550113", email: null, preferredLanguage: "ar", source: "Public booking page", skinType: null, skinNotes: null, preferences: null, privateNotes: null },
];

type Status = "PENDING" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

interface BookingFixture {
  id: string;
  ref: string;
  clientId: string;
  service: string;
  status: Status;
  day: number;
  time: [number, number];
  location: "STUDIO" | "MOBILE";
  zone?: string;
  address?: string;
  readyBy?: [number, number];
  partySize?: number;
  serviceMinOverride?: number;
  source: "PUBLIC_FORM" | "WHATSAPP" | "INSTAGRAM" | "PHONE" | "REFERRAL" | "WALK_IN";
  agreed?: number; // EGP
  createdDaysBefore: number;
  notes?: string;
  internalNotes?: string;
  cancelReason?: string;
  cancelledDay?: number;
}

const BOOKINGS: BookingFixture[] = [
  { id: "demo-bk-salma-eng", ref: "SMA-1001", clientId: "demo-cl-salma", service: "engagement", status: "COMPLETED", day: -45, time: [16, 0], location: "STUDIO", source: "INSTAGRAM", agreed: 4500, createdDaysBefore: 10 },
  { id: "demo-bk-habiba", ref: "SMA-1002", clientId: "demo-cl-habiba", service: "bridal", status: "COMPLETED", day: -10, time: [14, 0], location: "MOBILE", zone: "new-cairo", address: "Villa 12, demo compound, Fifth Settlement", readyBy: [16, 30], source: "INSTAGRAM", agreed: 8600, createdDaysBefore: 40 },
  { id: "demo-bk-salma-soiree", ref: "SMA-1003", clientId: "demo-cl-salma", service: "soiree", status: "COMPLETED", day: -14, time: [18, 0], location: "STUDIO", source: "WHATSAPP", agreed: 2500, createdDaysBefore: 6 },
  { id: "demo-bk-hana-trial", ref: "SMA-1004", clientId: "demo-cl-hana", service: "bridal-trial", status: "COMPLETED", day: -20, time: [13, 0], location: "STUDIO", source: "REFERRAL", agreed: 2000, createdDaysBefore: 7 },
  { id: "demo-bk-farida", ref: "SMA-1005", clientId: "demo-cl-farida", service: "soiree", status: "COMPLETED", day: -3, time: [19, 0], location: "MOBILE", zone: "maadi", address: "Apartment 4, Street 77, Maadi (demo)", source: "WHATSAPP", agreed: 2800, createdDaysBefore: 5 },
  { id: "demo-bk-dina", ref: "SMA-1006", clientId: "demo-cl-dina", service: "soiree", status: "CONFIRMED", day: 0, time: [11, 0], location: "STUDIO", source: "INSTAGRAM", agreed: 2500, createdDaysBefore: 6, notes: "Wedding guest — evening ceremony." },
  { id: "demo-bk-rana", ref: "SMA-1007", clientId: "demo-cl-rana", service: "engagement", status: "CONFIRMED", day: 0, time: [17, 0], location: "MOBILE", zone: "heliopolis-nasr", address: "Building 3, demo street, Heliopolis", source: "PUBLIC_FORM", agreed: 5100, createdDaysBefore: 12, notes: "Engagement at home, photographer at 7 pm." },
  { id: "demo-bk-malak", ref: "SMA-1008", clientId: "demo-cl-malak", service: "soiree", status: "CANCELLED", day: 1, time: [11, 0], location: "STUDIO", source: "INSTAGRAM", agreed: 2500, createdDaysBefore: 20, cancelReason: "Family event postponed — cancelled within the refund window", cancelledDay: -2 },
  { id: "demo-bk-jana", ref: "SMA-1009", clientId: "demo-cl-jana", service: "soiree", status: "CONFIRMED", day: 1, time: [18, 0], location: "MOBILE", zone: "downtown-zamalek", address: "Apartment 9, demo street, Zamalek", source: "PUBLIC_FORM", agreed: 3000, createdDaysBefore: 4, internalNotes: "Confirmed by phone — deposit transfer still outstanding." },
  { id: "demo-bk-aya", ref: "SMA-1010", clientId: "demo-cl-aya", service: "bridal-trial", status: "PENDING", day: 2, time: [14, 0], location: "STUDIO", source: "PUBLIC_FORM", createdDaysBefore: 1, notes: "Wedding in two months — would love to try a soft glam look." },
  { id: "demo-bk-salma-next", ref: "SMA-1011", clientId: "demo-cl-salma", service: "soiree", status: "CONFIRMED", day: 3, time: [18, 30], location: "STUDIO", source: "WHATSAPP", agreed: 2500, createdDaysBefore: 5, notes: "Cousin's wedding — same look as last time but a little deeper lip." },
  { id: "demo-bk-mariam", ref: "SMA-1012", clientId: "demo-cl-mariam", service: "bridal", status: "CONFIRMED", day: 4, time: [12, 0], location: "MOBILE", zone: "downtown-zamalek", address: "Nile-view hotel, Garden City (demo venue) — bridal suite", readyBy: [16, 0], partySize: 4, serviceMinOverride: 225, source: "WHATSAPP", agreed: 12100, createdDaysBefore: 35, notes: "Photographer arrives at 4 pm for the first look." },
  { id: "demo-bk-nada", ref: "SMA-1013", clientId: "demo-cl-nada", service: "soiree", status: "PENDING", day: 4, time: [14, 0], location: "STUDIO", source: "WHATSAPP", createdDaysBefore: 0, notes: "Asked on WhatsApp for 2 pm — flexible after 5 pm." },
  { id: "demo-bk-yara", ref: "SMA-1014", clientId: "demo-cl-yara", service: "lesson", status: "CONFIRMED", day: 5, time: [11, 0], location: "STUDIO", source: "REFERRAL", agreed: 3000, createdDaysBefore: 9 },
  { id: "demo-bk-hana-wedding", ref: "SMA-1015", clientId: "demo-cl-hana", service: "bridal", status: "CONFIRMED", day: 6, time: [14, 30], location: "STUDIO", readyBy: [17, 0], source: "REFERRAL", agreed: 8000, createdDaysBefore: 25, notes: "Studio bride — driving to the venue after.", internalNotes: "Use the approved trial look (version 2)." },
  { id: "demo-bk-lina", ref: "SMA-1016", clientId: "demo-cl-lina", service: "engagement", status: "PENDING", day: 12, time: [15, 0], location: "MOBILE", zone: "new-cairo", address: "Demo residence, Fifth Settlement", source: "PUBLIC_FORM", createdDaysBefore: 0 },
];

interface PaymentFixture {
  id: string;
  bookingId: string;
  kind: "DEPOSIT" | "PAYMENT" | "REFUND";
  amount: number;
  method: "CASH" | "INSTAPAY" | "BANK_TRANSFER" | "WALLET" | "CARD";
  day: number;
  reference?: string;
  refundOfId?: string;
  note?: string;
}

const PAYMENTS: PaymentFixture[] = [
  { id: "demo-pay-01", bookingId: "demo-bk-salma-eng", kind: "DEPOSIT", amount: 1125, method: "INSTAPAY", day: -52, reference: "IP-DEMO-1001" },
  { id: "demo-pay-02", bookingId: "demo-bk-salma-eng", kind: "PAYMENT", amount: 3375, method: "CASH", day: -45 },
  { id: "demo-pay-03", bookingId: "demo-bk-habiba", kind: "DEPOSIT", amount: 2150, method: "INSTAPAY", day: -30, reference: "IP-DEMO-1002" },
  { id: "demo-pay-04", bookingId: "demo-bk-habiba", kind: "PAYMENT", amount: 6450, method: "CASH", day: -10 },
  { id: "demo-pay-05", bookingId: "demo-bk-salma-soiree", kind: "PAYMENT", amount: 2500, method: "CASH", day: -14 },
  { id: "demo-pay-06", bookingId: "demo-bk-hana-trial", kind: "PAYMENT", amount: 2000, method: "INSTAPAY", day: -20, reference: "IP-DEMO-1004" },
  { id: "demo-pay-07", bookingId: "demo-bk-farida", kind: "PAYMENT", amount: 2300, method: "CASH", day: -3, note: "EGP 500 still to be transferred." },
  { id: "demo-pay-08", bookingId: "demo-bk-dina", kind: "DEPOSIT", amount: 625, method: "INSTAPAY", day: -5, reference: "IP-DEMO-1006" },
  { id: "demo-pay-09", bookingId: "demo-bk-rana", kind: "DEPOSIT", amount: 1275, method: "BANK_TRANSFER", day: -11, reference: "BT-DEMO-1007" },
  { id: "demo-pay-10", bookingId: "demo-bk-malak", kind: "DEPOSIT", amount: 625, method: "INSTAPAY", day: -19, reference: "IP-DEMO-1008" },
  { id: "demo-pay-11", bookingId: "demo-bk-malak", kind: "REFUND", amount: 625, method: "INSTAPAY", day: -2, refundOfId: "demo-pay-10", note: "Cancelled more than 14 days ahead — full deposit refund." },
  { id: "demo-pay-12", bookingId: "demo-bk-salma-next", kind: "DEPOSIT", amount: 625, method: "WALLET", day: -5, reference: "VC-DEMO-1011" },
  { id: "demo-pay-13", bookingId: "demo-bk-mariam", kind: "DEPOSIT", amount: 3025, method: "INSTAPAY", day: -34, reference: "IP-DEMO-1012" },
  { id: "demo-pay-14", bookingId: "demo-bk-yara", kind: "DEPOSIT", amount: 750, method: "CASH", day: -9 },
  { id: "demo-pay-15", bookingId: "demo-bk-hana-wedding", kind: "DEPOSIT", amount: 2000, method: "INSTAPAY", day: -25, reference: "IP-DEMO-4471" },
];

const EXPENSES = [
  { id: "demo-exp-01", bookingId: "demo-bk-habiba", category: "TRAVEL" as const, amount: 300, description: "Ride to Fifth Settlement and back", day: -10 },
  { id: "demo-exp-02", bookingId: "demo-bk-habiba", category: "LASHES" as const, amount: 250, description: "Bridal lashes and glue", day: -10 },
  { id: "demo-exp-03", bookingId: "demo-bk-hana-wedding", category: "ASSISTANT" as const, amount: 700, description: "Nour — assistant support (half day)", day: -2 },
  { id: "demo-exp-04", bookingId: "demo-bk-hana-wedding", category: "LASHES" as const, amount: 300, description: "Lashes and consumables", day: -2 },
  { id: "demo-exp-05", bookingId: "demo-bk-hana-wedding", category: "PRODUCTS" as const, amount: 200, description: "Touch-up kit for the bride", day: -2 },
  { id: "demo-exp-06", bookingId: "demo-bk-mariam", category: "ASSISTANT" as const, amount: 900, description: "Nour — assistant for the party", day: -1 },
  { id: "demo-exp-07", bookingId: "demo-bk-mariam", category: "TRAVEL" as const, amount: 250, description: "Ride to Garden City and back", day: -1 },
];

const LOOKS = [
  {
    id: "demo-look-salma-1",
    clientId: "demo-cl-salma",
    bookingId: "demo-bk-salma-eng",
    title: "Engagement — soft glam",
    occasion: "Engagement",
    day: -45,
    version: 1,
    isTrial: false,
    approved: true,
    finish: "Satin",
    coverage: "Medium",
    skinPrep: "Hydrating primer; a drop of facial oil on the cheekbones.",
    lipShade: "Velvet Rose 05 (satin) over Rose liner 03",
    trialFeedback: null,
    adjustments: null,
    privateNotes: "Wanted the lip a touch lighter in daylight.",
    products: [
      ["BASE", "Soft-matte foundation", "240 W mixed 2:1 with 230 N", null],
      ["CONCEALER", "Long-wear concealer", "Light-Medium 22", "Under-eye only"],
      ["CHEEKS", "Cream blush", "Dusty Peach", null],
      ["EYES", "Neutral eyeshadow palette", "Taupe crease, champagne lid", null],
      ["LASHES", "Wispy half lashes", "Style 07", "Outer corners only"],
      ["BROWS", "Tinted brow gel", "Soft Brown", null],
      ["LIPS", "Satin lipstick", "Velvet Rose 05", null],
      ["LIPS", "Lip liner", "Rose 03", null],
      ["SETTING", "Fragrance-free setting spray", null, "Client is sensitive to fragrance"],
    ],
  },
  {
    id: "demo-look-salma-2",
    clientId: "demo-cl-salma",
    bookingId: "demo-bk-salma-soiree",
    title: "Soirée — rosy bronze",
    occasion: "Wedding guest",
    day: -14,
    version: 1,
    isTrial: false,
    approved: true,
    finish: "Soft radiant",
    coverage: "Medium",
    skinPrep: "Hydrating primer; mattifying primer on the T-zone.",
    lipShade: "Mauve Dusk 12 (satin) + Rose liner 03",
    trialFeedback: null,
    adjustments: "Softer brow than the engagement look, slightly deeper lip, no shimmer on the lid.",
    privateNotes: null,
    products: [
      ["BASE", "Soft-matte foundation", "240 W (summer tan, no mix)", null],
      ["CHEEKS", "Warm bronzer", "Medium 02", "Light sweep, no contour"],
      ["EYES", "Bronze shimmer", "Copper Glow", "Outer V only"],
      ["LASHES", "Wispy half lashes", "Style 07", null],
      ["BROWS", "Tinted brow gel", "Soft Brown", "Brushed up, softer than before"],
      ["LIPS", "Satin lipstick", "Mauve Dusk 12", null],
      ["LIPS", "Lip liner", "Rose 03", null],
    ],
  },
  {
    id: "demo-look-hana-1",
    clientId: "demo-cl-hana",
    bookingId: "demo-bk-hana-trial",
    title: "Bridal trial — classic glam (v1)",
    occasion: "Wedding trial",
    day: -20,
    version: 1,
    isTrial: true,
    approved: false,
    finish: "Matte",
    coverage: "Full",
    skinPrep: "Oil-control primer on the T-zone; hydrating primer on the cheeks.",
    lipShade: "Nude Petal 02 (cream)",
    trialFeedback: "Loved the skin finish. Felt the wing was too sharp and the contour too strong in flash photos.",
    adjustments: "Softer, smudged wing; reduce contour by half; keep the lip.",
    privateNotes: null,
    products: [
      ["BASE", "Long-wear matte foundation", "220 N", null],
      ["CONCEALER", "Long-wear concealer", "Light 18", null],
      ["CHEEKS", "Contour stick", "Cool Taupe", "Too strong — reduce"],
      ["EYES", "Gel liner", "Black", "Sharp wing — soften"],
      ["LASHES", "Full strip lashes", "Style 12", null],
      ["LIPS", "Cream lipstick", "Nude Petal 02", null],
    ],
  },
  {
    id: "demo-look-hana-2",
    clientId: "demo-cl-hana",
    bookingId: "demo-bk-hana-trial",
    title: "Bridal trial — soft classic (approved)",
    occasion: "Wedding trial",
    day: -20,
    version: 2,
    isTrial: true,
    approved: true,
    finish: "Soft matte",
    coverage: "Medium-full",
    skinPrep: "Oil-control primer on the T-zone; hydrating primer on the cheeks; blot before photos.",
    lipShade: "Nude Petal 02 + clear gloss on the centre",
    trialFeedback: "Approved for the wedding — happy with daylight and flash photos.",
    adjustments: "Pinned as the wedding look.",
    privateNotes: "Bring blotting papers for the photographer's first look.",
    products: [
      ["BASE", "Long-wear matte foundation", "220 N", null],
      ["CONCEALER", "Long-wear concealer", "Light 18", null],
      ["CHEEKS", "Contour stick", "Cool Taupe", "Half the previous amount"],
      ["CHEEKS", "Powder blush", "Soft Coral", null],
      ["EYES", "Brown pencil liner", "Espresso", "Smudged wing"],
      ["LASHES", "Wispy strip lashes", "Style 09", null],
      ["LIPS", "Cream lipstick", "Nude Petal 02", null],
      ["LIPS", "Clear gloss", null, "Centre of the lip only"],
      ["SETTING", "Long-wear setting spray", null, null],
    ],
  },
  {
    id: "demo-look-habiba-1",
    clientId: "demo-cl-habiba",
    bookingId: "demo-bk-habiba",
    title: "Bridal — glowing classic",
    occasion: "Wedding",
    day: -10,
    version: 1,
    isTrial: false,
    approved: true,
    finish: "Radiant",
    coverage: "Medium",
    skinPrep: "Rich moisturiser, illuminating primer.",
    lipShade: "Rosewood 08 (satin)",
    trialFeedback: null,
    adjustments: null,
    privateNotes: null,
    products: [
      ["BASE", "Luminous foundation", "250 W", null],
      ["CHEEKS", "Cream highlighter", "Pearl", null],
      ["EYES", "Champagne shimmer", "Gold Dust", null],
      ["LASHES", "Wispy strip lashes", "Style 09", null],
      ["LIPS", "Satin lipstick", "Rosewood 08", null],
    ],
  },
] as const;

const PARTICIPANTS = [
  { id: "demo-pt-bride", name: "Mariam Fathy", role: "BRIDE" as const, service: "bridal", durationMin: 120, resourceId: LEAD, time: [13, 30], prepStatus: "NOT_STARTED" as const, sortOrder: 1, notes: "First look with the photographer at 4 pm." },
  { id: "demo-pt-mother", name: "Hoda Fathy", role: "MOTHER_OF_BRIDE" as const, service: "bridesmaid", durationMin: 60, resourceId: ASSISTANT, time: [12, 0], prepStatus: "NOT_STARTED" as const, sortOrder: 2, notes: "Lighter look; wears glasses." },
  { id: "demo-pt-laila", name: "Laila Samir", role: "BRIDESMAID" as const, service: "bridesmaid", durationMin: 45, resourceId: ASSISTANT, time: [13, 10], prepStatus: "NOT_STARTED" as const, sortOrder: 3, notes: null },
  // Deliberate clash: Yasmin is on Sheko while he is with the bride.
  { id: "demo-pt-yasmin", name: "Yasmin Khaled", role: "BRIDESMAID" as const, service: "bridesmaid", durationMin: 45, resourceId: LEAD, time: [15, 0], prepStatus: "NOT_STARTED" as const, sortOrder: 4, notes: "Arrives at 2:30 pm." },
];

export interface SeedSummary {
  baseline: string;
  clients: number;
  bookings: number;
  payments: number;
}

export async function seedDemo(
  db: PrismaClient,
  opts: { baseline?: string | null; passcode?: string; now?: Date } = {},
): Promise<SeedSummary> {
  const now = opts.now ?? new Date();
  const B = resolveBaseline(opts.baseline, now);
  const at = (day: number, h: number, m = 0) => cairoToUtc(addDaysToKey(B, day), h * 60 + m);
  const passcode = opts.passcode ?? process.env.DEMO_OWNER_PASSCODE ?? "sheko-demo";

  // Hash outside the transaction (scrypt is deliberately slow).
  const owner = await db.user.findUnique({ where: { id: OWNER_USER_ID_CONST } });
  const needsHash = !owner || !(await verifyPasscode(passcode, owner.passcodeHash));
  const passcodeHash = needsHash ? await hashPasscode(passcode) : owner!.passcodeHash;

  await db.$transaction(
    async (tx) => {
      // ── Settings & catalogue
      const existing = await tx.businessSettings.findUnique({ where: { id: "default" } });
      await tx.businessSettings.upsert({
        where: { id: "default" },
        create: { id: "default", ...DEMO_SETTINGS, demoBaseline: B, nextBookingNumber: 1100, isDemo: true },
        update: { ...DEMO_SETTINGS, demoBaseline: B, isDemo: true, nextBookingNumber: Math.max(existing?.nextBookingNumber ?? 1100, 1100) },
      });
      for (const h of DEMO_HOURS) {
        await tx.workingHours.upsert({ where: { weekday: h.weekday }, create: h, update: h });
      }
      for (const s of DEMO_SERVICES) {
        const { id, ...data } = s;
        await tx.service.upsert({ where: { id }, create: { id, ...data, isPublic: true, isActive: true }, update: { ...data, isPublic: true, isActive: true } });
      }
      for (const z of DEMO_ZONES) {
        const { id, ...data } = z;
        await tx.travelZone.upsert({ where: { id }, create: { id, ...data, isActive: true }, update: { ...data, isActive: true } });
      }
      for (const r of DEMO_RESOURCES) {
        const { id, ...data } = r;
        await tx.resource.upsert({ where: { id }, create: { id, ...data, isActive: true }, update: { ...data, isActive: true } });
      }
      for (const q of DEMO_SAMPLE_INQUIRIES) {
        const { id, ...data } = q;
        await tx.sampleInquiry.upsert({ where: { id }, create: { id, ...data }, update: data });
      }
      await tx.user.upsert({
        where: { id: OWNER_USER_ID_CONST },
        create: { id: OWNER_USER_ID_CONST, name: "Sheko", role: "OWNER", passcodeHash },
        update: { name: "Sheko", role: "OWNER", passcodeHash },
      });

      // ── Clients
      for (const c of CLIENTS) {
        const { id, ...data } = c;
        await tx.client.upsert({ where: { id }, create: { id, ...data, isDemo: true }, update: { ...data, isDemo: true } });
      }

      // ── Bookings (phase 1: park seeded bookings as pending while their times change)
      await tx.booking.updateMany({ where: { id: { in: BOOKINGS.map((b) => b.id) } }, data: { status: "PENDING" } });

      for (const b of BOOKINGS) {
        const service = svc(b.service);
        const z = b.zone ? zone(b.zone) : undefined;
        const partySize = b.partySize ?? 1;
        const timing = timingFor(service, { travelMin: z?.travelMin ?? 0, partySize, assistantAvailable: true });
        const serviceMin = b.serviceMinOverride ?? timing.serviceMin;
        const placement = placeService(at(b.day, b.time[0], b.time[1]), { ...timing, serviceMin });
        const quote = quoteFor(service, {
          partySize,
          travelFeeMinor: z?.feeMinor ?? 0,
          zoneRequiresQuote: z?.requiresQuote ?? false,
          depositPercent: DEMO_SETTINGS.depositPercent,
        });
        // Requests are always received in the past (at the latest, the day before the baseline).
        const createdAt = addMinutes(at(Math.min(b.day - b.createdDaysBefore, -1), 10, 0), (Number(b.ref.slice(-2)) % 7) * 13);
        const confirmed = b.status !== "PENDING";
        const wasConfirmed = confirmed && !(b.status === "CANCELLED" && b.agreed === undefined);
        const data = {
          reference: b.ref,
          publicToken: `demo-${b.id}`,
          status: b.status,
          clientId: b.clientId,
          serviceId: service.id,
          resourceId: LEAD,
          startsAt: placement.serviceStart,
          endsAt: placement.serviceEnd,
          blockStartsAt: placement.blockStart,
          blockEndsAt: placement.blockEnd,
          prepMin: timing.prepMin,
          cleanupMin: timing.cleanupMin,
          travelMin: timing.travelMin,
          serviceMin,
          locationType: b.location,
          travelZoneId: z?.id ?? null,
          address: b.address ?? null,
          readyBy: b.readyBy ? at(b.day, b.readyBy[0], b.readyBy[1]) : null,
          partySize,
          notes: b.notes ?? null,
          internalNotes: b.internalNotes ?? null,
          source: b.source,
          servicePriceMinor: quote.servicePriceMinor,
          guestsPriceMinor: quote.guestsPriceMinor,
          travelFeeMinor: quote.travelFeeMinor,
          quotedTotalMinor: quote.totalMinor,
          agreedPriceMinor: b.agreed !== undefined ? egp(b.agreed) : null,
          depositRequiredMinor: quote.depositMinor,
          priceNeedsQuote: quote.needsQuote,
          confirmedAt: wasConfirmed ? addMinutes(createdAt, 180) : null,
          startedAt: b.status === "COMPLETED" ? placement.serviceStart : null,
          completedAt: b.status === "COMPLETED" ? placement.serviceEnd : null,
          cancelledAt: b.status === "CANCELLED" && b.cancelledDay !== undefined ? at(b.cancelledDay, 12, 15) : null,
          cancelReason: b.cancelReason ?? null,
          createdAt,
        };
        await tx.booking.upsert({ where: { id: b.id }, create: { id: b.id, ...data }, update: data });

        // History
        const events: Array<{ id: string; type: string; from?: string; to?: string; message: string; when: Date; data?: unknown }> = [
          {
            id: `${b.id}-ev-created`,
            type: "CREATED",
            to: "PENDING",
            message: b.source === "PUBLIC_FORM" ? `Booking request ${b.ref} submitted from the public booking page.` : `Booking ${b.ref} captured from ${b.source.toLowerCase().replace("_", " ")}.`,
            when: createdAt,
          },
        ];
        if (wasConfirmed) {
          events.push({ id: `${b.id}-ev-confirmed`, type: "CONFIRMED", from: "PENDING", to: "CONFIRMED", message: "Confirmed at the agreed price.", when: addMinutes(createdAt, 180), data: { agreedPriceMinor: data.agreedPriceMinor } });
        }
        if (b.status === "COMPLETED") {
          events.push({ id: `${b.id}-ev-completed`, type: "COMPLETED", from: "IN_PROGRESS", to: "COMPLETED", message: "Status changed to COMPLETED.", when: placement.serviceEnd });
        }
        if (b.status === "CANCELLED") {
          events.push({ id: `${b.id}-ev-cancelled`, type: "CANCELLED", from: "CONFIRMED", to: "CANCELLED", message: `Cancelled: ${b.cancelReason}`, when: data.cancelledAt ?? createdAt, data: { reason: b.cancelReason } });
        }
        for (const e of events) {
          const row = {
            bookingId: b.id,
            type: e.type,
            fromStatus: e.from ?? null,
            toStatus: e.to ?? null,
            message: e.message,
            dataJson: e.data ? JSON.stringify(e.data) : null,
            actor: e.type === "CREATED" && b.source === "PUBLIC_FORM" ? "public" : ACTOR,
            createdAt: e.when,
          };
          await tx.bookingEvent.upsert({ where: { id: e.id }, create: { id: e.id, ...row }, update: row });
        }
      }

      // ── Ledger
      for (const p of PAYMENTS) {
        const row = {
          bookingId: p.bookingId,
          kind: p.kind,
          amountMinor: egp(p.amount),
          method: p.method,
          reference: p.reference ?? null,
          note: p.note ?? null,
          receivedAt: at(p.day, 12, 0),
          refundOfId: p.refundOfId ?? null,
          createdBy: ACTOR,
          createdAt: at(p.day, 12, 0),
        };
        await tx.payment.upsert({ where: { id: p.id }, create: { id: p.id, ...row }, update: row });
        const evId = `${p.id}-ev`;
        const ev = {
          bookingId: p.bookingId,
          type: p.kind === "REFUND" ? "REFUND" : "PAYMENT",
          message: p.kind === "REFUND" ? `Refund recorded: ${p.note ?? ""}` : `${p.kind === "DEPOSIT" ? "Deposit" : "Payment"} recorded.`,
          dataJson: JSON.stringify({ kind: p.kind, amountMinor: egp(p.amount), method: p.method }),
          actor: ACTOR,
          createdAt: at(p.day, 12, 0),
        };
        await tx.bookingEvent.upsert({ where: { id: evId }, create: { id: evId, ...ev }, update: ev });
      }
      for (const e of EXPENSES) {
        const row = { bookingId: e.bookingId, category: e.category, amountMinor: egp(e.amount), description: e.description, incurredAt: at(e.day, 13, 0), createdAt: at(e.day, 13, 0) };
        await tx.expense.upsert({ where: { id: e.id }, create: { id: e.id, ...row }, update: row });
      }

      // ── Looks
      for (const l of LOOKS) {
        const row = {
          clientId: l.clientId,
          bookingId: l.bookingId,
          title: l.title,
          occasion: l.occasion,
          lookDate: at(l.day, 15, 0),
          version: l.version,
          isTrial: l.isTrial,
          approved: l.approved,
          finish: l.finish,
          coverage: l.coverage,
          skinPrep: l.skinPrep,
          lipShade: l.lipShade,
          trialFeedback: l.trialFeedback,
          adjustments: l.adjustments,
          privateNotes: l.privateNotes,
        };
        await tx.look.upsert({ where: { id: l.id }, create: { id: l.id, ...row }, update: row });
        await tx.lookProduct.deleteMany({ where: { lookId: l.id } });
        await tx.lookProduct.createMany({
          data: l.products.map(([area, product, shade, note], i) => ({
            id: `${l.id}-p${i + 1}`,
            lookId: l.id,
            area,
            product,
            shade,
            note,
            sortOrder: i,
          })),
        });
      }

      // ── Bridal party (with a deliberate clash to resolve during the demo)
      const eventRow = {
        bookingId: "demo-bk-mariam",
        title: "Mariam Fathy",
        venue: "Nile-view hotel, Garden City (demo venue) — bridal suite",
        readyBy: at(4, 16, 0),
        changeoverMin: DEMO_SETTINGS.partyChangeoverMin,
        finalBufferMin: DEMO_SETTINGS.partyFinalBufferMin,
        notes: "Photographer's first look at 4:00 pm. Hotel suite available from 11:30 am.",
      };
      await tx.bridalEvent.upsert({ where: { id: "demo-ev-mariam" }, create: { id: "demo-ev-mariam", ...eventRow }, update: eventRow });
      for (const p of PARTICIPANTS) {
        const row = {
          eventId: "demo-ev-mariam",
          name: p.name,
          role: p.role,
          serviceId: svc(p.service).id,
          durationMin: p.durationMin,
          resourceId: p.resourceId,
          startsAt: at(4, p.time[0]!, p.time[1]!),
          prepStatus: p.prepStatus,
          notes: p.notes,
          sortOrder: p.sortOrder,
        };
        await tx.participant.upsert({ where: { id: p.id }, create: { id: p.id, ...row }, update: row });
      }

      // ── Blocked periods
      const blocks = [
        { id: "demo-blk-personal", resourceId: LEAD, startsAt: at(1, 13, 0), endsAt: at(1, 15, 0), kind: "PERSONAL" as const, reason: "Personal appointment" },
        { id: "demo-blk-dayoff", resourceId: null, startsAt: at(8, 9, 0), endsAt: at(8, 22, 0), kind: "TIME_OFF" as const, reason: "Family event — studio closed" },
      ];
      for (const blk of blocks) {
        const { id, ...row } = blk;
        await tx.availabilityBlock.upsert({ where: { id }, create: { id, ...row }, update: row });
      }
    },
    { maxWait: 20_000, timeout: 120_000 },
  );

  await assertNoOverlaps(db);
  return { baseline: B, clients: CLIENTS.length, bookings: BOOKINGS.length, payments: PAYMENTS.length };
}

/** Removes every row (all demo and demo-session data). Local demo use only. */
export async function wipeAll(db: PrismaClient): Promise<void> {
  // Children before parents, so no foreign key needs to be switched off.
  await db.$transaction(
    async (tx) => {
      await tx.session.deleteMany();
      await tx.user.deleteMany();
      await tx.communicationDraft.deleteMany();
      await tx.sampleInquiry.deleteMany();
      await tx.participant.deleteMany();
      await tx.bridalEvent.deleteMany();
      await tx.expense.deleteMany();
      await tx.payment.updateMany({ data: { refundOfId: null } });
      await tx.payment.deleteMany();
      await tx.bookingEvent.deleteMany();
      await tx.lookProduct.deleteMany();
      await tx.look.deleteMany();
      await tx.booking.deleteMany();
      await tx.client.deleteMany();
      await tx.availabilityBlock.deleteMany();
      await tx.resource.deleteMany();
      await tx.travelZone.deleteMany();
      await tx.service.deleteMany();
      await tx.workingHours.deleteMany();
      await tx.businessSettings.deleteMany();
    },
    { maxWait: 20_000, timeout: 120_000 },
  );
}

/**
 * MySQL has no exclusion constraint, so the seed checks itself: two
 * CONFIRMED / IN_PROGRESS bookings for one resource must not overlap.
 */
export async function assertNoOverlaps(db: PrismaClient): Promise<void> {
  const active = await db.booking.findMany({
    where: { status: { in: ["CONFIRMED", "IN_PROGRESS"] } },
    orderBy: [{ resourceId: "asc" }, { blockStartsAt: "asc" }],
    select: { reference: true, resourceId: true, blockStartsAt: true, blockEndsAt: true },
  });
  for (let i = 1; i < active.length; i++) {
    const prev = active[i - 1]!;
    const cur = active[i]!;
    if (prev.resourceId === cur.resourceId && cur.blockStartsAt < prev.blockEndsAt) {
      throw new Error(`Overlapping confirmed bookings ${prev.reference} and ${cur.reference}. Run the demo reset to start from clean fixtures.`);
    }
  }
}
