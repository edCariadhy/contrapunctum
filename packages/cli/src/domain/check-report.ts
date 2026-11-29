import type { CompileDiagnostic, DriftDiagnostic, DriftReportJson } from './contracts.js';

function compareDiagnostics(a: DriftDiagnostic, b: DriftDiagnostic): number {
  const fileCmp = a.file.localeCompare(b.file);
  if (fileCmp !== 0) return fileCmp;
  const lineA = Number.isFinite(a.line) ? a.line : 0;
  const lineB = Number.isFinite(b.line) ? b.line : 0;
  if (lineA !== lineB) return lineA - lineB;
  return a.code.localeCompare(b.code);
}

export class CheckJsonReport implements DriftReportJson {
  readonly schemaVersion = '1.0' as const;
  readonly ok: boolean;
  readonly ref: string;
  readonly counts: { readonly errors: number; readonly warnings: number };
  readonly diagnostics: readonly DriftDiagnostic[];

  private constructor(
    ref: string,
    diagnostics: readonly DriftDiagnostic[],
    counts: { readonly errors: number; readonly warnings: number },
  ) {
    this.ref = ref;
    this.diagnostics = Object.freeze(diagnostics.map((d) => Object.freeze({ ...d })));
    this.counts = Object.freeze({ ...counts });
    this.ok = counts.errors === 0;
  }

  static create(ref: string, rawDiagnostics: readonly (DriftDiagnostic | CompileDiagnostic)[]): CheckJsonReport {
    const normalized: DriftDiagnostic[] = rawDiagnostics.map((d) => ({
      code: d.code,
      severity: d.severity,
      file: d.file,
      line: Number.isFinite(d.line) && d.line > 0 ? d.line : 0,
      message: d.message,
      ...('fqn' in d && d.fqn !== undefined ? { fqn: d.fqn } : {}),
    }));

    normalized.sort(compareDiagnostics);

    let errors = 0;
    let warnings = 0;
    for (const d of normalized) {
      if (d.severity === 'error') {
        errors += 1;
      } else {
        warnings += 1;
      }
    }

    return new CheckJsonReport(ref, normalized, { errors, warnings });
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

  toStdoutJson(): string {
    return `${JSON.stringify(this.toJSON(), null, 2)}\n`;
  }
}
