// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DomPurifySanitizerAdapter } from '../../packages/viewer/src/adapters/dompurify-sanitizer-adapter.js';
import { PatVaultAdapter } from '../../packages/viewer/src/adapters/pat-vault-adapter.js';

const TEST_PAT = 'fixture_pat_test_value_999';

function stripAsciiWhitespaceAndControls(value: string): string {
  return [...value]
    .filter((ch) => ch.charCodeAt(0) > 0x20 && ch.charCodeAt(0) !== 0x7f)
    .join('')
    .toLowerCase();
}

describe('AC-10 Client Credential Hygiene, CSP & XSS/SVG Hardening (T7 / FIX-AC10-XSS)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('keeps default PAT in volatile memory only with zero localStorage, sessionStorage, URL, or console leakage (M10.2)', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const vault = new PatVaultAdapter();
    vault.write(TEST_PAT, false);

    expect(vault.read()).toBe(TEST_PAT);
    expect(vault.isSessionPersisted()).toBe(false);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(window.location.href).not.toContain(TEST_PAT);

    const allConsole = [...logSpy.mock.calls, ...warnSpy.mock.calls, ...errSpy.mock.calls].flat().join(' ');
    expect(allConsole).not.toContain(TEST_PAT);

    logSpy.mockRestore();
    warnSpy.mockRestore();
    errSpy.mockRestore();
  });

  it('persists to sessionStorage only on explicit opt-in (never localStorage) and clears on logout', () => {
    const vault = new PatVaultAdapter();
    vault.write(TEST_PAT, true);

    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(1);
    expect(vault.isSessionPersisted()).toBe(true);

    vault.clear();
    expect(vault.read()).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
    expect(window.localStorage.length).toBe(0);

    // Static check: pat-vault-adapter.ts must never mention localStorage or console
    const vaultSource = readFileSync(join('packages', 'viewer', 'src', 'adapters', 'pat-vault-adapter.ts'), 'utf8');
    expect(vaultSource).not.toMatch(/localStorage|console\./);
  });

  it('ships strict CSP directives in packages/viewer/index.html', () => {
    const html = readFileSync(join('packages', 'viewer', 'index.html'), 'utf8');
    expect(html).toContain("default-src 'self'");
    expect(html).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(html).toContain("connect-src 'self' https://api.github.com");
    expect(html).toContain("object-src 'none'");
    expect(html).toContain("frame-ancestors 'none'");
  });

  it('strips all 4 FIX-AC10-XSS payloads including mixed-case and control-char obfuscated URIs (M10.1)', () => {
    const sanitizer = new DomPurifySanitizerAdapter();
    const payloads = [
      '<script>alert(1)</script>',
      '<svg><foreignObject><body onload="alert(1)"></body></foreignObject></svg>',
      '<img src=x OnErRoR=alert(1)>',
      '<a href="java&#x09;script:alert(1)">link</a>',
    ];

    for (const payload of payloads) {
      const cleanMd = sanitizer.sanitizeMarkdown(payload);
      expect(cleanMd.toLowerCase()).not.toContain('<script');
      expect(cleanMd.toLowerCase()).not.toContain('<foreignobject');
      expect(cleanMd.toLowerCase()).not.toContain('onerror');
      expect(cleanMd.toLowerCase()).not.toContain('onload');
      expect(stripAsciiWhitespaceAndControls(cleanMd)).not.toContain('javascript:');

      const cleanSvg = sanitizer.sanitizeSvg(`<svg>${payload}</svg>`);
      expect(cleanSvg.toLowerCase()).not.toContain('<script');
      expect(cleanSvg.toLowerCase()).not.toContain('<foreignobject');
      expect(cleanSvg.toLowerCase()).not.toContain('onerror');
      expect(cleanSvg.toLowerCase()).not.toContain('onload');
      expect(stripAsciiWhitespaceAndControls(cleanSvg)).not.toContain('javascript:');
    }
  });
});
