import type { DriftDiagnostic } from '../ports.js';
import { DriftReport } from './drift-report.js';
import {
  CompilerDiagnosticsSpec,
  type DriftEvaluationContext,
  ForwardSourceAnchorSpec,
  ReverseCoverageSpec,
  type Specification,
} from './specifications.js';

export class DriftEvaluator {
  private readonly specs: readonly Specification<DriftEvaluationContext>[];

  constructor(
    specs: readonly Specification<DriftEvaluationContext>[] = [
      new CompilerDiagnosticsSpec(),
      new ForwardSourceAnchorSpec(),
      new ReverseCoverageSpec(),
    ],
  ) {
    this.specs = specs;
  }

  evaluate(ctx: DriftEvaluationContext): DriftReport {
    const diagnostics: DriftDiagnostic[] = [];
    for (const spec of this.specs) {
      diagnostics.push(...spec.check(ctx));
    }
    return DriftReport.create(ctx.ref, diagnostics);
  }
}
