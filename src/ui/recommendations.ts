import type { AgentTraceStep } from "../ai/agent";
import {
  recommendedPages,
  type PageRecommendation,
} from "../ai/recommendations";

export { recommendedPages, type PageRecommendation };

/** Cards and short-list copy the Find pages panel may show. */
export type FindPagesOffer = {
  pages: PageRecommendation[];
  fewerThanThree: boolean;
};

/** Hide recommendation cards until a Find pages run has ended. */
export function findPagesOffer(
  steps: AgentTraceStep[],
  busy: boolean,
): FindPagesOffer {
  if (busy) return { pages: [], fewerThanThree: false };
  const pages = recommendedPages(steps);
  return {
    pages,
    fewerThanThree: pages.length === 1 || pages.length === 2,
  };
}
