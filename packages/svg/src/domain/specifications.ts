export interface SanitizerViolation {
  readonly rule: 'FORBIDDEN_TAG' | 'EVENT_HANDLER' | 'UNSAFE_URI' | 'UNSAFE_STYLE' | 'MISSING_SVG_ROOT';
  readonly snippet: string;
}

export interface Specification<T> {
  isSatisfiedBy(candidate: T): boolean;
  explain(candidate: T): readonly unknown[];
}

const FORBIDDEN_TAG_NAMES = [
  'script',
  'foreignobject',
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
  'animatemotion',
  'animatetransform',
  'handler',
  'listener',
] as const;

const FORBIDDEN_TAG_PATTERN = new RegExp(`<\\s*(?:${FORBIDDEN_TAG_NAMES.join('|')})\\b[^>]*>`, 'i');
const EVENT_HANDLER_PATTERN = /\s+on[a-z0-9_-]*(?:\s*=|(?=[\s/>]))/i;
const URI_ATTR_PATTERN =
  /\b(?:xlink:)?(?:href|src|action|formaction|poster|data|codebase)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
const CSS_URL_PATTERN = /url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
const STYLE_BLOCK_PATTERN = /<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  tab: '\t',
  newline: '\n',
  colon: ':',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeUriObfuscations(raw: string): string {
  let current = raw;
  for (let pass = 0; pass < 5; pass++) {
    const decodedEntities = current
      .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      })
      .replace(/&#([0-9]+);?/g, (_, dec: string) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      })
      .replace(/&([a-z]+);/gi, (full, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? full);

    let decodedPercent = decodedEntities;
    try {
      decodedPercent = decodeURIComponent(decodedEntities);
    } catch {
      decodedPercent = decodedEntities.replace(/%([0-9a-f]{2})/gi, (_, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      );
    }
    if (decodedPercent === current) {
      break;
    }
    current = decodedPercent;
  }
  // Strip ASCII control chars and whitespace before scheme inspection (`java\tscript:`)
  let compact = '';
  for (let i = 0; i < current.length; i++) {
    const code = current.charCodeAt(i);
    if (code > 0x20 && code !== 0x7f) {
      compact += current[i];
    }
  }
  return compact.toLowerCase();
}

export function isUnsafeUriValue(raw: string): boolean {
  const normalized = decodeUriObfuscations(raw);
  return normalized.startsWith('javascript:') || normalized.startsWith('vbscript:') || normalized.startsWith('data:');
}

/**
 * Pure Specification verifying an SVG string contains zero XSS payloads.
 */
export class SvgSecuritySpecification implements Specification<string> {
  isSatisfiedBy(svg: string): boolean {
    return this.explain(svg).length === 0;
  }

  explain(svg: string): readonly SanitizerViolation[] {
    const violations: SanitizerViolation[] = [];

    if (!/<svg\b/i.test(svg) || !/<\/svg\s*>/i.test(svg)) {
      violations.push({ rule: 'MISSING_SVG_ROOT', snippet: svg.slice(0, 80) });
    }

    const tagMatch = FORBIDDEN_TAG_PATTERN.exec(svg);
    if (tagMatch) {
      violations.push({ rule: 'FORBIDDEN_TAG', snippet: tagMatch[0].slice(0, 80) });
    }

    const attrMatch = EVENT_HANDLER_PATTERN.exec(svg);
    if (attrMatch) {
      violations.push({ rule: 'EVENT_HANDLER', snippet: attrMatch[0].trim().slice(0, 80) });
    }

    URI_ATTR_PATTERN.lastIndex = 0;
    for (let match = URI_ATTR_PATTERN.exec(svg); match !== null; match = URI_ATTR_PATTERN.exec(svg)) {
      const value = match[1] ?? match[2] ?? match[3] ?? '';
      if (isUnsafeUriValue(value)) {
        violations.push({ rule: 'UNSAFE_URI', snippet: match[0].slice(0, 80) });
      }
    }

    CSS_URL_PATTERN.lastIndex = 0;
    for (let match = CSS_URL_PATTERN.exec(svg); match !== null; match = CSS_URL_PATTERN.exec(svg)) {
      const value = match[1] ?? match[2] ?? match[3] ?? '';
      if (isUnsafeUriValue(value)) {
        violations.push({ rule: 'UNSAFE_STYLE', snippet: match[0].slice(0, 80) });
      }
    }

    STYLE_BLOCK_PATTERN.lastIndex = 0;
    for (let match = STYLE_BLOCK_PATTERN.exec(svg); match !== null; match = STYLE_BLOCK_PATTERN.exec(svg)) {
      const attrs = match[1] ?? '';
      const cssBody = match[2] ?? '';
      const isTrustedAutoTheme = /data-cp-theme\s*=\s*["']auto["']/i.test(attrs);
      if (!isTrustedAutoTheme || /@import|expression\s*\(|-moz-binding/i.test(cssBody)) {
        violations.push({ rule: 'UNSAFE_STYLE', snippet: match[0].slice(0, 80) });
      }
    }

    if (
      /\bstyle\s*=\s*(?:"[^"]*(?:expression\s*\(|-moz-binding|@import)[^"]*"|'[^']*(?:expression\s*\(|-moz-binding|@import)[^']*')/i.test(
        svg,
      )
    ) {
      violations.push({ rule: 'UNSAFE_STYLE', snippet: 'inline style expression/@import' });
    }

    return violations;
  }
}

/**
 * Pure Specification verifying rendered PR Delta SVGs include accessible chrome,
 * explicit theme backdrop, and non-color diff cues when diff indicators are expected.
 */
export class VisualAccessibilitySpecification implements Specification<string> {
  private readonly requireDiffBadge: boolean;

  constructor(options?: { readonly requireDiffBadge?: boolean }) {
    this.requireDiffBadge = options?.requireDiffBadge ?? false;
  }

  isSatisfiedBy(svg: string): boolean {
    return this.explain(svg).length === 0;
  }

  explain(svg: string): readonly string[] {
    const issues: string[] = [];
    if (!/\brole\s*=\s*["']img["']/.test(svg)) {
      issues.push('Missing role="img" on root <svg>');
    }
    if (!/\baria-label\s*=\s*["'][^"']+["']/.test(svg)) {
      issues.push('Missing non-empty aria-label on root <svg>');
    }
    if (!/data-cp-backdrop\s*=\s*["']true["']/.test(svg)) {
      issues.push('Missing explicit data-cp-backdrop="true" canvas <rect>');
    }
    if (/<text\b[^>]*\bfill\s*=\s*["']none["']/i.test(svg)) {
      issues.push('Text element uses unstyled fill="none"');
    }
    if (this.requireDiffBadge && !/(\[\+\]|\[-\]|\[~\]|\[→\]|\+\s|\-\s|~\s|→\s)/.test(svg)) {
      issues.push('Missing non-color diff badge glyph (+, -, ~, →)');
    }
    return issues;
  }
}
