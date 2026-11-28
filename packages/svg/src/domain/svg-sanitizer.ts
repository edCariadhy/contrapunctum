import {
  SvgSecuritySpecification,
  type SanitizerViolation,
  isUnsafeUriValue,
} from './specifications.js';
import { ThemePalette, type ThemeMode } from './theme-palette.js';

const SANITIZED_SVG_TOKEN = Symbol('SanitizedSvgToken');

export interface SanitizeOptions {
  readonly theme: ThemeMode;
  readonly includeBadges?: boolean;
}

const FORBIDDEN_ELEMENTS = [
  'script',
  'foreignObject',
  'iframe',
  'object',
  'embed',
  'applet',
  'meta',
  'link',
  'base',
  'form',
  'input',
  'img',
  'animate',
  'set',
  'animateMotion',
  'animateTransform',
  'handler',
  'listener',
] as const;

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function stripControlChars(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code !== 0x7f)) {
      out += text[i];
    }
  }
  return out;
}

/**
 * Branded immutable Value Object guaranteeing the enclosed SVG string passed
 * `SvgSecuritySpecification` inside `SvgSanitizer`.
 */
export class SanitizedSvg {
  private readonly value: string;
  readonly theme: ThemeMode;

  constructor(value: string, theme: ThemeMode, token?: symbol) {
    if (token !== SANITIZED_SVG_TOKEN) {
      throw new TypeError('SanitizedSvg cannot be constructed directly; use SvgSanitizer.sanitize()');
    }
    this.value = value;
    this.theme = theme;
  }

  static fromSanitizer(value: string, theme: ThemeMode): SanitizedSvg {
    return new SanitizedSvg(value, theme, SANITIZED_SVG_TOKEN);
  }

  toString(): string {
    return this.value;
  }

  valueOf(): string {
    return this.value;
  }

  sha256InputBytes(): Uint8Array {
    return new TextEncoder().encode(this.value);
  }
}

function stripForbiddenElements(input: string): string {
  let current = input;
  for (let pass = 0; pass < 4; pass++) {
    let next = current;
    for (const tag of FORBIDDEN_ELEMENTS) {
      const paired = new RegExp(`<\\s*${tag}\\b[^>]*>[\\s\\S]*?<\\/\\s*${tag}\\s*>`, 'gi');
      const unclosedOrSelfClosing = new RegExp(`<\\s*${tag}\\b[^>]*\\/?>`, 'gi');
      next = next.replace(paired, '').replace(unclosedOrSelfClosing, '');
    }
    if (next === current) {
      break;
    }
    current = next;
  }
  return current;
}

function stripEventAttributes(input: string): string {
  return input
    .replace(/\s+on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi, '')
    .replace(/\s+on[a-z0-9_-]*(?=[\s/>])/gi, '');
}

function stripUnsafeUriAttributes(input: string): string {
  return input.replace(
    /\s+(?:xlink:)?(?:href|src|action|formaction|poster|data|codebase)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
    (full, dQuoted: string | undefined, sQuoted: string | undefined, unquoted: string | undefined) => {
      const val = dQuoted ?? sQuoted ?? unquoted ?? '';
      return isUnsafeUriValue(val) ? '' : full;
    },
  );
}

function stripUnsafeStyles(input: string): string {
  const withoutUnsafeStyleBlocks = input.replace(
    /<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi,
    (full, attrs: string, cssBody: string) => {
      const isTrusted = /data-cp-theme\s*=\s*["']auto["']/i.test(attrs);
      if (!isTrusted || /@import|expression\s*\(|-moz-binding/i.test(cssBody) || hasUnsafeCssUrl(cssBody)) {
        return '';
      }
      return full;
    },
  );

  return withoutUnsafeStyleBlocks.replace(
    /\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (full, dQuoted: string | undefined, sQuoted: string | undefined) => {
      const val = dQuoted ?? sQuoted ?? '';
      if (/expression\s*\(|-moz-binding|@import/i.test(val) || hasUnsafeCssUrl(val)) {
        return '';
      }
      return full;
    },
  );
}

function hasUnsafeCssUrl(css: string): boolean {
  const urlPattern = /url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
  for (let match = urlPattern.exec(css); match !== null; match = urlPattern.exec(css)) {
    const val = match[1] ?? match[2] ?? match[3] ?? '';
    if (isUnsafeUriValue(val)) {
      return true;
    }
  }
  return false;
}

function injectAccessibleRootAndBackdrop(svg: string, bgCanvas: string, ariaLabel: string): string {
  // Remove any pre-existing backdrop rect so repeated sanitization stays idempotent
  const withoutOldBackdrop = svg.replace(/<rect\b[^>]*data-cp-backdrop\s*=\s*["']true["'][^>]*\/?>/gi, '');
  const escapedLabel = escapeXml(stripControlChars(ariaLabel));

  return withoutOldBackdrop.replace(/<svg\b([^>]*)>/i, (_full, rawAttrs: string) => {
    const cleanedAttrs = rawAttrs
      .replace(/\s+role\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\s+aria-label\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .trim();
    const attrsPart = cleanedAttrs.length > 0 ? ` ${cleanedAttrs}` : '';
    return `<svg${attrsPart} role="img" aria-label="${escapedLabel}">\n<rect data-cp-backdrop="true" width="100%" height="100%" fill="${bgCanvas}"/>`;
  });
}

/**
 * Pure, DOM-free SVG sanitizer & deterministic post-processor.
 */
export class SvgSanitizer {
  private readonly securitySpec = new SvgSecuritySpecification();

  sanitize(rawSvg: string, options: SanitizeOptions, ariaLabel = 'PR Architecture Delta'): SanitizedSvg {
    const palette = ThemePalette.forMode(options.theme);
    palette.assertWcagAA();

    const normalizedNewlines = stripControlChars(rawSvg).replace(/\r\n?/g, '\n');
    const withoutComments = normalizedNewlines.replace(/<!--[\s\S]*?-->/g, '');
    const withoutElements = stripForbiddenElements(withoutComments);
    const withoutEvents = stripEventAttributes(withoutElements);
    const withoutUnsafeUris = stripUnsafeUriAttributes(withoutEvents);
    const withoutUnsafeCss = stripUnsafeStyles(withoutUnsafeUris);

    // Strip any stray XML declaration or DOCTYPE before <svg for deterministic output
    const svgStart = withoutUnsafeCss.search(/<svg\b/i);
    const trimmedRoot = svgStart >= 0 ? withoutUnsafeCss.slice(svgStart).trim() : withoutUnsafeCss.trim();
    const withBackdrop = injectAccessibleRootAndBackdrop(trimmedRoot, palette.bgCanvas, ariaLabel);

    const violations = this.securitySpec.explain(withBackdrop);
    if (violations.length > 0) {
      throw new Error(`XSS_POLICY_VIOLATION: ${violations.map((v) => `${v.rule}:${v.snippet}`).join('; ')}`);
    }

    return SanitizedSvg.fromSanitizer(withBackdrop, options.theme);
  }

  verify(svg: string): readonly SanitizerViolation[] {
    return this.securitySpec.explain(svg);
  }
}
