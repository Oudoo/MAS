/**
 * Communication-assistant contract. A provider receives the customer's
 * inquiry plus a grounding context assembled on the server from the
 * configured catalogue, policies and live availability. It must only state
 * facts present in that context and must ask instead of guessing.
 *
 * The demo ships a deterministic SimulatedReplyProvider. A future provider
 * (e.g. a hosted LLM) can implement the same interface once authorised.
 */

export type ReplyLanguage = "en" | "ar";

export type IntentKind =
  | "AVAILABILITY"
  | "PRICE"
  | "PARTY"
  | "DEPOSIT"
  | "TRIAL"
  | "CANCELLATION"
  | "LOCATION"
  | "UNSUPPORTED"
  | "GENERAL";

export interface SourceRef {
  kind: "service" | "policy" | "availability" | "settings" | "interpretation" | "guardrail";
  label: string;
  detail: string;
}

export interface ExtractedEntities {
  dateKey?: string;
  dateText?: string;
  serviceSlug?: string;
  partySize?: number;
  zoneSlug?: string;
  timeText?: string;
}

export interface ReplyDraft {
  provider: string;
  simulated: boolean;
  language: ReplyLanguage;
  intents: IntentKind[];
  entities: ExtractedEntities;
  text: string;
  sources: SourceRef[];
  clarifications: string[];
  guardrails: string[];
}

export interface GroundService {
  id: string;
  slug: string;
  category: string;
  nameEn: string;
  nameAr: string;
  priceMinor: number;
  priceType: "FIXED" | "FROM" | "QUOTE";
  guestPriceMinor: number | null;
  durationMin: number;
  guestDurationMin: number | null;
  allowsStudio: boolean;
  allowsMobile: boolean;
  supportsParty: boolean;
}

export interface GroundZone {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  travelMin: number;
  feeMinor: number;
  requiresQuote: boolean;
}

export interface DayAvailability {
  dateKey: string;
  status: "OPEN" | "FULL" | "CLOSED" | "BEYOND_HORIZON" | "PAST";
  starts: Date[];
}

export interface GroundingContext {
  now: Date;
  todayKey: string;
  business: {
    nameEn: string;
    nameAr: string;
    areaEn: string;
    areaAr: string;
    depositPercent: number;
    depositPolicyEn: string;
    depositPolicyAr: string;
    cancellationPolicyEn: string;
    cancellationPolicyAr: string;
    balancePolicyEn: string;
    balancePolicyAr: string;
    maxPartySize: number;
    minNoticeHours: number;
    isDemo: boolean;
  };
  services: GroundService[];
  zones: GroundZone[];
  team: { leadName: string; leadNameAr: string; assistantCount: number };
  /** Public availability; with readyByMin only starts that finish by that Cairo time are returned. */
  availability: (dateKey: string, serviceId: string, partySize: number, readyByMin?: number) => Promise<DayAvailability>;
  nextOpenDays: (fromKey: string, serviceId: string, count: number) => Promise<string[]>;
}

export interface ReplyOptions {
  /** Language of the owner's interface, for sources and guardrails (default English). */
  noteLanguage?: ReplyLanguage;
}

export interface ReplyProvider {
  id: string;
  label: string;
  simulated: boolean;
  generate(inquiry: string, language: "auto" | ReplyLanguage, ctx: GroundingContext, options?: ReplyOptions): Promise<ReplyDraft>;
}
