import type { ArchSnapshot } from '../model/arch-snapshot.js';
import { normalizePosixPath } from '../model/source-range.js';
import type { CompileDiagnostic, DriftDiagnostic } from '../ports.js';
import { createGlobMatcher } from './glob.js';

export interface DriftConfig {
  readonly coveredGlobs: readonly string[];
  readonly ignoreGlobs: readonly string[];
}

export interface DriftEvaluationContext {
  readonly ref: string;
  readonly snapshot: ArchSnapshot | null;
  readonly treeFiles: readonly string[];
  readonly compileDiagnostics: readonly CompileDiagnostic[];
  readonly config: DriftConfig;
}

export interface Specification<T> {
  readonly name: string;
  check(ctx: T): readonly DriftDiagnostic[];
}

export class CompilerDiagnosticsSpec implements Specification<DriftEvaluationContext> {
  readonly name = 'CompilerDiagnosticsSpec';

  check(ctx: DriftEvaluationContext): readonly DriftDiagnostic[] {
    return ctx.compileDiagnostics.map((diag) => ({
      code: diag.code,
      severity: diag.severity,
      file: normalizePosixPath(diag.file),
      line: diag.line,
      message: diag.message,
    }));
  }
}

export class ForwardSourceAnchorSpec implements Specification<DriftEvaluationContext> {
  readonly name = 'ForwardSourceAnchorSpec';

  check(ctx: DriftEvaluationContext): readonly DriftDiagnostic[] {
    if (!ctx.snapshot) {
      return Object.freeze([]);
    }
    const normalizedFiles = ctx.treeFiles.map(normalizePosixPath);
    const diagnostics: DriftDiagnostic[] = [];

    for (const element of ctx.snapshot.c3Components()) {
      for (const anchor of element.sourceAnchors.values()) {
        const matcher = createGlobMatcher(anchor);
        const matched = normalizedFiles.some((file) => matcher(file));
        if (!matched) {
          diagnostics.push({
            code: 'DANGLING_SOURCE',
            severity: 'error',
            file: element.sourceRange.file,
            line: element.sourceRange.startLine,
            fqn: element.fqn.toString(),
            message: `C3 component "${element.fqn.toString()}" references missing source anchor "${anchor}"`,
          });
        }
      }
    }

    return Object.freeze(diagnostics);
  }
}

export class ReverseCoverageSpec implements Specification<DriftEvaluationContext> {
  readonly name = 'ReverseCoverageSpec';

  check(ctx: DriftEvaluationContext): readonly DriftDiagnostic[] {
    if (!ctx.snapshot) {
      return Object.freeze([]);
    }
    const coveredMatchers = ctx.config.coveredGlobs.map(createGlobMatcher);
    if (coveredMatchers.length === 0) {
      return Object.freeze([]);
    }
    const ignoreMatchers = ctx.config.ignoreGlobs.map(createGlobMatcher);

    const anchorMatchers = ctx.snapshot
      .c3Components()
      .flatMap((el) => el.sourceAnchors.values().map(createGlobMatcher));

    const uniqueFiles = Array.from(new Set(ctx.treeFiles.map(normalizePosixPath)));
    const diagnostics: DriftDiagnostic[] = [];

    for (const file of uniqueFiles) {
      const isCovered = coveredMatchers.some((match) => match(file));
      if (!isCovered) {
        continue;
      }
      const isIgnored = ignoreMatchers.some((match) => match(file));
      if (isIgnored) {
        continue;
      }
      const isClaimed = anchorMatchers.some((match) => match(file));
      if (!isClaimed) {
        diagnostics.push({
          code: 'UNMAPPED_FILE',
          severity: 'error',
          file,
          line: 1,
          message: `File "${file}" matches coveredGlobs but is not anchored by any C3 component`,
        });
      }
    }

    return Object.freeze(diagnostics);
  }
}
