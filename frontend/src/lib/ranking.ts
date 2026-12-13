import type { EvidenceCard, Hypothesis } from "../types/incident";

export interface ScoreBreakdown {
  baseConfidence: number;
  baseContribution: number;
  avgReliability: number;
  reliabilityContribution: number;
  distinctSources: string[];
  sourceBonus: number;
  objectionsCount: number;
  objectionPenalty: number;
  rawTotal: number;
  clampedFinal: number;
}

/**
 * Computes the deterministic ranker breakdown matching `agents/ranker.py`:
 * adjusted = confidence*0.6 + avg_evidence_reliability*0.4
 *            + 0.08*min(distinct_sources, 3) - 0.12*skeptic_objections
 * clamped to [0.05, 0.99]
 */
export function computeScoreBreakdown(
  hypothesis: Hypothesis,
  evidenceList: EvidenceCard[],
  baseHypothesis?: Hypothesis
): ScoreBreakdown {
  const evidenceMap = new Map(evidenceList.map((e) => [e.id, e]));
  const cited = hypothesis.evidence_ids
    .map((id) => evidenceMap.get(id))
    .filter((item): item is EvidenceCard => item !== undefined);

  const distinctSources = Array.from(new Set(cited.map((c) => c.source)));
  const avgReliability =
    cited.length > 0 ? cited.reduce((acc, c) => acc + c.reliability, 0) / cited.length : 0.3;

  const baseConfidence = baseHypothesis ? baseHypothesis.confidence : hypothesis.confidence;
  const baseContribution = baseConfidence * 0.6;
  const reliabilityContribution = avgReliability * 0.4;
  const sourceBonus = 0.08 * Math.min(distinctSources.length, 3);
  const objectionsCount = hypothesis.skeptic_objections.length;
  const objectionPenalty = 0.12 * objectionsCount;

  const rawTotal = baseContribution + reliabilityContribution + sourceBonus - objectionPenalty;
  const clampedFinal = Math.max(0.05, Math.min(0.99, Math.round(rawTotal * 1000) / 1000));

  return {
    baseConfidence,
    baseContribution,
    avgReliability,
    reliabilityContribution,
    distinctSources,
    sourceBonus,
    objectionsCount,
    objectionPenalty,
    rawTotal,
    clampedFinal,
  };
}
