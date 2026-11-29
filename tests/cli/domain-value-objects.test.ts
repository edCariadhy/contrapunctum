import { describe, expect, it } from 'vitest';
import { BindAddress } from '../../packages/cli/src/domain/bind-address.js';
import { CheckJsonReport } from '../../packages/cli/src/domain/check-report.js';
import { CliUsageError, ContrapunctumConfigFactory } from '../../packages/cli/src/domain/config.js';
import { CliExitCode } from '../../packages/cli/src/domain/exit-code.js';
import { RefSpec } from '../../packages/cli/src/domain/ref-spec.js';

describe('T2 Pure CLI Domain Value Objects', () => {
  describe('CliExitCode', () => {
    it('models closed 0/1/2 domain with semantic factories', () => {
      const ok = CliExitCode.ok();
      const domainFail = CliExitCode.domainFailure();
      const usageFail = CliExitCode.usageError();

      expect(ok.toNumeric()).toBe(0);
      expect(ok.isSuccess()).toBe(true);
      expect(domainFail.toNumeric()).toBe(1);
      expect(domainFail.isSuccess()).toBe(false);
      expect(usageFail.toNumeric()).toBe(2);
      expect(usageFail.isSuccess()).toBe(false);
    });
  });

  describe('RefSpec', () => {
    it('parses single refs, two-dot ranges, and three-dot ranges', () => {
      const single = RefSpec.parse('HEAD');
      expect(single.isRange()).toBe(false);
      expect(single.headRef()).toBe('HEAD');
      expect(single.baseRef()).toBeNull();
      expect(single.canonicalLabel()).toBe('HEAD');

      const twoDot = RefSpec.parse('main..feature/auth');
      expect(twoDot.isRange()).toBe(true);
      expect(twoDot.baseRef()).toBe('main');
      expect(twoDot.headRef()).toBe('feature/auth');
      expect(twoDot.canonicalLabel()).toBe('main..feature/auth');

      const threeDot = RefSpec.parse('origin/main...HEAD');
      expect(threeDot.isRange()).toBe(true);
      expect(threeDot.baseRef()).toBe('origin/main');
      expect(threeDot.headRef()).toBe('HEAD');
    });

    it('rejects flag injection, NUL bytes, control chars, whitespace, and empty endpoints', () => {
      for (const bad of [
        '',
        '   ',
        '-rf',
        '--upload-pack=evil',
        'main..-evil',
        'main\0head',
        'main\nhead',
        'main head',
        'main..',
        '..head',
      ]) {
        expect(() => RefSpec.parse(bad), `expected reject for ${JSON.stringify(bad)}`).toThrow(CliUsageError);
      }
    });
  });

  describe('BindAddress', () => {
    it('enforces loopback 127.0.0.1 and valid port 0..65535', () => {
      const ephemeral = BindAddress.loopback(0);
      expect(ephemeral.host).toBe('127.0.0.1');
      expect(ephemeral.port).toBe(0);
      expect(ephemeral.toHttpUrl(54321)).toBe('http://127.0.0.1:54321');

      const fixed = BindAddress.parse('127.0.0.1', 4173);
      expect(fixed.toHttpUrl()).toBe('http://127.0.0.1:4173');
    });

    it('rejects non-loopback hosts and out-of-range ports', () => {
      expect(() => BindAddress.parse('0.0.0.0', 4173)).toThrow(CliUsageError);
      expect(() => BindAddress.parse('localhost', 4173)).toThrow(CliUsageError);
      expect(() => BindAddress.parse('192.168.1.10', 4173)).toThrow(CliUsageError);
      expect(() => BindAddress.loopback(-1)).toThrow(CliUsageError);
      expect(() => BindAddress.loopback(65536)).toThrow(CliUsageError);
      expect(() => BindAddress.loopback(Number.NaN)).toThrow(CliUsageError);
      expect(() => BindAddress.loopback(3.14)).toThrow(CliUsageError);
    });
  });

  describe('ContrapunctumConfig', () => {
    it('provides deterministic zero-config defaults when config file is absent', () => {
      const cfg = ContrapunctumConfigFactory.defaults();
      expect(cfg.architectureRoots).toEqual(['architecture']);
      expect(cfg.coveredGlobs).toEqual([]);
      expect(cfg.ignoreGlobs).toEqual([]);
      expect(cfg.theme).toBe('auto');
      expect(cfg.tours).toEqual([]);
    });

    it('parses valid contrapunctum.config.json', () => {
      const cfg = ContrapunctumConfigFactory.fromJsonText(
        JSON.stringify({
          architectureRoots: ['arch'],
          coveredGlobs: ['src/**/*.ts'],
          ignoreGlobs: ['**/*.test.ts'],
          theme: 'dark',
          tours: [{ view: 'c1_context', notes: 'Overview' }],
        }),
      );
      expect(cfg.architectureRoots).toEqual(['arch']);
      expect(cfg.coveredGlobs).toEqual(['src/**/*.ts']);
      expect(cfg.ignoreGlobs).toEqual(['**/*.test.ts']);
      expect(cfg.theme).toBe('dark');
      expect(cfg.tours).toHaveLength(1);
    });

    it('rejects malformed JSON and invalid field types with CliUsageError', () => {
      expect(() => ContrapunctumConfigFactory.fromJsonText('{bad')).toThrow(CliUsageError);
      expect(() => ContrapunctumConfigFactory.fromJsonText('[]')).toThrow(CliUsageError);
      expect(() => ContrapunctumConfigFactory.fromJsonText(JSON.stringify({ coveredGlobs: 'src/*.ts' }))).toThrow(
        CliUsageError,
      );
      expect(() => ContrapunctumConfigFactory.fromJsonText(JSON.stringify({ theme: 'neon' }))).toThrow(CliUsageError);
    });
  });

  describe('CheckJsonReport', () => {
    it('sorts diagnostics deterministically by (file, line, code) and computes counts', () => {
      const report = CheckJsonReport.create('HEAD', [
        {
          code: 'UNMAPPED_FILE',
          severity: 'error',
          file: 'src/z.ts',
          line: 0,
          message: 'Unmapped',
        },
        {
          code: 'DANGLING_SOURCE',
          severity: 'error',
          file: 'architecture/model.c4',
          line: 11,
          message: 'Missing',
          fqn: 'c1.sys.c2.api.c3.billing',
        },
        {
          code: 'SYNTAX_ERROR',
          severity: 'error',
          file: 'architecture/model.c4',
          line: 4,
          message: 'Syntax',
        },
      ]);

      expect(report.schemaVersion).toBe('1.0');
      expect(report.ok).toBe(false);
      expect(report.counts).toEqual({ errors: 3, warnings: 0 });
      expect(report.diagnostics.map((d) => `${d.file}:${d.line}:${d.code}`)).toEqual([
        'architecture/model.c4:4:SYNTAX_ERROR',
        'architecture/model.c4:11:DANGLING_SOURCE',
        'src/z.ts:0:UNMAPPED_FILE',
      ]);

      const parsed = JSON.parse(report.toStdoutJson());
      expect(parsed.schemaVersion).toBe('1.0');
      expect(parsed.diagnostics).toHaveLength(3);
    });

    it('emits ok: true when zero error diagnostics exist', () => {
      const report = CheckJsonReport.create('HEAD', []);
      expect(report.ok).toBe(true);
      expect(report.counts).toEqual({ errors: 0, warnings: 0 });
    });
  });
});
