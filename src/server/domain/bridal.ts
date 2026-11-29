/**
 * Bridal-party run-of-show rules (pure).
 *
 * Detects, per participant:
 *  - RESOURCE_OVERLAP    two people assigned to the same artist at the same time
 *  - CHANGEOVER_SHORT    less than the configured changeover between two people on one artist
 *  - DURATION_SHORT      a slot shorter than the selected service needs
 *  - MISSES_READY_BY     finishing after the event's ready-by deadline (hard)
 *  - NO_TOUCHUP_BUFFER   finishing inside the final touch-up buffer (warning)
 */

import { addMinutes, MINUTE_MS } from "@/lib/time";

export interface PlanParticipant {
  id: string;
  name: string;
  resourceId: string;
  start: Date;
  durationMin: number;
  requiredMin: number;
}

export interface PlanRules {
  readyBy: Date;
  changeoverMin: number;
  finalBufferMin: number;
}

export type IssueCode =
  | "RESOURCE_OVERLAP"
  | "CHANGEOVER_SHORT"
  | "DURATION_SHORT"
  | "MISSES_READY_BY"
  | "NO_TOUCHUP_BUFFER";

export interface PlanIssue {
  code: IssueCode;
  severity: "error" | "warning";
  participantIds: string[];
  resourceId?: string;
  minutes?: number;
}

export interface PlanAnalysis {
  issues: PlanIssue[];
  errorCount: number;
  warningCount: number;
  envelope: { start: Date; end: Date } | null;
  participantState: Record<string, "ok" | "warning" | "error">;
}

export function participantEnd(p: Pick<PlanParticipant, "start" | "durationMin">): Date {
  return addMinutes(p.start, p.durationMin);
}

export function analyzePlan(participants: PlanParticipant[], rules: PlanRules): PlanAnalysis {
  const issues: PlanIssue[] = [];
  const deadline = rules.readyBy.getTime();
  const bufferStart = deadline - rules.finalBufferMin * MINUTE_MS;

  for (const p of participants) {
    if (p.durationMin < p.requiredMin) {
      issues.push({
        code: "DURATION_SHORT",
        severity: "error",
        participantIds: [p.id],
        minutes: p.requiredMin - p.durationMin,
      });
    }
    const end = participantEnd(p).getTime();
    if (end > deadline) {
      issues.push({
        code: "MISSES_READY_BY",
        severity: "error",
        participantIds: [p.id],
        minutes: Math.round((end - deadline) / MINUTE_MS),
      });
    } else if (end > bufferStart) {
      issues.push({
        code: "NO_TOUCHUP_BUFFER",
        severity: "warning",
        participantIds: [p.id],
        minutes: Math.round((end - bufferStart) / MINUTE_MS),
      });
    }
  }

  const byResource = new Map<string, PlanParticipant[]>();
  for (const p of participants) {
    const lane = byResource.get(p.resourceId) ?? [];
    lane.push(p);
    byResource.set(p.resourceId, lane);
  }
  for (const [resourceId, lane] of byResource) {
    const sorted = [...lane].sort((a, b) => a.start.getTime() - b.start.getTime());
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const a = sorted[i]!;
        const b = sorted[j]!;
        const aEnd = participantEnd(a).getTime();
        const gap = (b.start.getTime() - aEnd) / MINUTE_MS;
        if (b.start.getTime() < aEnd) {
          issues.push({
            code: "RESOURCE_OVERLAP",
            severity: "error",
            participantIds: [a.id, b.id],
            resourceId,
            minutes: Math.round((Math.min(aEnd, participantEnd(b).getTime()) - b.start.getTime()) / MINUTE_MS),
          });
        } else if (j === i + 1 && gap < rules.changeoverMin) {
          issues.push({
            code: "CHANGEOVER_SHORT",
            severity: "error",
            participantIds: [a.id, b.id],
            resourceId,
            minutes: Math.round(rules.changeoverMin - gap),
          });
        }
      }
    }
  }

  const participantState: PlanAnalysis["participantState"] = {};
  for (const p of participants) participantState[p.id] = "ok";
  for (const issue of issues) {
    for (const id of issue.participantIds) {
      if (issue.severity === "error") participantState[id] = "error";
      else if (participantState[id] !== "error") participantState[id] = "warning";
    }
  }

  const envelope =
    participants.length === 0
      ? null
      : {
          start: new Date(Math.min(...participants.map((p) => p.start.getTime()))),
          end: new Date(Math.max(...participants.map((p) => participantEnd(p).getTime()))),
        };

  return {
    issues,
    errorCount: issues.filter((i) => i.severity === "error").length,
    warningCount: issues.filter((i) => i.severity === "warning").length,
    envelope,
    participantState,
  };
}

export interface PlanSuggestion {
  participantId: string;
  resourceId: string;
  start: Date;
  /** Number of issues remaining after applying this suggestion. */
  remainingErrors: number;
}

/**
 * Deterministic repair: for the latest participant with an error, try every
 * resource and every 5-minute start that ends before the touch-up buffer.
 * Scores prefer fewer remaining errors, then the smallest disruption, where
 * switching artist counts like a one-hour shift. Returns null when nothing improves the plan.
 */
export function suggestFix(
  participants: PlanParticipant[],
  rules: PlanRules,
  resourceIds: string[],
  earliest: Date,
): PlanSuggestion | null {
  const analysis = analyzePlan(participants, rules);
  if (analysis.errorCount === 0) return null;
  const target = [...participants]
    .sort((a, b) => b.start.getTime() - a.start.getTime())
    .find((p) => analysis.participantState[p.id] === "error");
  if (!target) return null;

  const latestEnd = rules.readyBy.getTime() - rules.finalBufferMin * MINUTE_MS;
  const duration = Math.max(target.durationMin, target.requiredMin);
  const orderedResources = [target.resourceId, ...resourceIds.filter((r) => r !== target.resourceId)];

  let best: (PlanSuggestion & { score: number }) | null = null;
  for (const resourceId of orderedResources) {
    for (let end = latestEnd; end - duration * MINUTE_MS >= earliest.getTime(); end -= 5 * MINUTE_MS) {
      const start = new Date(end - duration * MINUTE_MS);
      const trial = participants.map((p) =>
        p.id === target.id ? { ...p, resourceId, start, durationMin: duration } : p,
      );
      const result = analyzePlan(trial, rules);
      const targetOk = result.participantState[target.id] !== "error";
      if (!targetOk || result.errorCount >= analysis.errorCount) continue;
      const shift = Math.abs(start.getTime() - target.start.getTime()) / MINUTE_MS;
      // An artist swap is weighed like a one-hour move, so a free colleague at the
      // same time beats moving someone hours earlier.
      const score = result.errorCount * 10_000 + (resourceId === target.resourceId ? 0 : 60) + shift;
      if (!best || score < best.score) {
        best = { participantId: target.id, resourceId, start, remainingErrors: result.errorCount, score };
      }
    }
  }
  if (!best) return null;
  const { score: _score, ...suggestion } = best;
  void _score;
  return suggestion;
}
