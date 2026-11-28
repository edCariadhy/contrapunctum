import type { ArchElement } from '../model/arch-element.js';

export interface RenameCandidateScore {
  readonly exactMatch: boolean;
  readonly jaccard: number;
  readonly sameKind: boolean;
}

export interface RenameCandidate {
  readonly base: ArchElement;
  readonly head: ArchElement;
  readonly score: RenameCandidateScore;
}

export interface RenameScoringPolicy {
  scoreCandidate(base: ArchElement, head: ArchElement): RenameCandidateScore | null;
  compareCandidates(a: RenameCandidate, b: RenameCandidate): number;
}

export class SourceAnchorRenamePolicy implements RenameScoringPolicy {
  scoreCandidate(base: ArchElement, head: ArchElement): RenameCandidateScore | null {
    if (base.sourceAnchors.isEmpty() || head.sourceAnchors.isEmpty()) {
      return null;
    }
    const jaccard = base.sourceAnchors.jaccardSimilarity(head.sourceAnchors);
    if (jaccard <= 0) {
      return null;
    }
    return {
      exactMatch: base.sourceAnchors.exactEquals(head.sourceAnchors),
      jaccard,
      sameKind: base.kind === head.kind,
    };
  }

  compareCandidates(a: RenameCandidate, b: RenameCandidate): number {
    const exactDiff = (b.score.exactMatch ? 1 : 0) - (a.score.exactMatch ? 1 : 0);
    if (exactDiff !== 0) {
      return exactDiff;
    }
    if (b.score.jaccard !== a.score.jaccard) {
      return b.score.jaccard - a.score.jaccard;
    }
    const kindDiff = (b.score.sameKind ? 1 : 0) - (a.score.sameKind ? 1 : 0);
    if (kindDiff !== 0) {
      return kindDiff;
    }
    const headCmp = a.head.fqn.compareTo(b.head.fqn);
    if (headCmp !== 0) {
      return headCmp;
    }
    return a.base.fqn.compareTo(b.base.fqn);
  }
}
