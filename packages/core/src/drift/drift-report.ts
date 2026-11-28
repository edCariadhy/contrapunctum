import type { DriftDiagnostic, DriftReportJson } from '../ports.js';

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareDriftDiagnostics(a: DriftDiagnostic, b: DriftDiagnostic): number {
  const fileCmp = compareStrings(a.file, b.file);
  if (fileCmp !== 0) {
    return fileCmp;
  }
  if (a.line !== b.line) {
    return a.line - b.line;
  }
  const codeCmp = compareStrings(a.code, b.code);
  if (codeCmp !== 0) {
    return codeCmp;
  }
  return compareStrings(a.message, b.message);
}

export class DriftReport {
  readonly schemaVersion = '1.0' as const;
  readonly ok: boolean;
  readonly ref: string;
  readonly counts: { readonly errors: number; readonly warnings: number };
  readonly diagnostics: readonly DriftDiagnostic[];

  private constructor(params: {
    ref: string;
    diagnostics: readonly DriftDiagnostic[];
    errors: number;
    warnings: number;
  }) {
    this.ref = params.ref;
    this.diagnostics = params.diagnostics;
    this.counts = Object.freeze({ errors: params.errors, warnings: params.warnings });
    this.ok = params.errors === 0;
  }

  static create(ref: string, rawDiagnostics: readonly DriftDiagnostic[]): DriftReport {
    const sorted = Object.freeze([...rawDiagnostics].sort(compareDriftDiagnostics));
    let errors = 0;
    let warnings = 0;
    for (const diag of sorted) {
      if (diag.severity === 'error') {
        errors += 1;
      } else {
        warnings += 1;
      }
    }
    return new DriftReport({
      ref,
      diagnostics: sorted,
      errors,
      warnings,
    });
  }

  exitCode(): 0 | 1 {
    return this.ok ? 0 : 1;
  }

  toJSON(): DriftReportJson {
    return {
      schemaVersion: this.schemaVersion,
      ok: this.ok,
      ref: this.ref,
      counts: this.counts,
      diagnostics: this.diagnostics,
    };
  }
}
