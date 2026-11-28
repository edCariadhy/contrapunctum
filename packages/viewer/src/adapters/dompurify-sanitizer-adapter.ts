import DOMPurify from 'dompurify';
import type { ContentSanitizerPort } from '../domain/ports.js';

const FORBIDDEN_TAG_NAMES = [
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
] as const;

const FORBIDDEN_ATTR_NAMES = [
  'onload',
  'onerror',
  'onclick',
  'onmouseover',
  'onmouseenter',
  'onfocus',
  'onblur',
  'onchange',
  'onsubmit',
  'onkeydown',
  'onkeyup',
];

function decodeHtmlEntitiesAndControlChars(value: string): string {
  const decoded = value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n');

  let out = '';
  for (let i = 0; i < decoded.length; i += 1) {
    const code = decoded.charCodeAt(i);
    if (code > 0x20 && code !== 0x7f) {
      out += decoded[i];
    }
  }
  return out.toLowerCase();
}

function isUnsafeUri(raw: string): boolean {
  const normalized = decodeHtmlEntitiesAndControlChars(raw);
  return (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html')
  );
}

function stripResidualThreats(markup: string, isSvg: boolean): string {
  let clean = markup;

  for (const tag of FORBIDDEN_TAG_NAMES) {
    const paired = new RegExp(`<\\s*${tag}\\b[^>]*>[\\s\\S]*?<\\/\\s*${tag}\\s*>`, 'gi');
    const single = new RegExp(`<\\s*${tag}\\b[^>]*\\/?>`, 'gi');
    clean = clean.replace(paired, '').replace(single, '');
  }

  // Strip any residual on* event handler attributes regardless of casing
  clean = clean
    .replace(/\s+on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi, '')
    .replace(/\s+on[a-z0-9_-]*(?=[\s/>])/gi, '');

  // Neutralize javascript:/vbscript:/data:text/html URIs in href/xlink:href/src
  clean = clean.replace(
    /\s+((?:xlink:)?(?:href|src|action|formaction))\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
    (full, _attr: string, dq: string | undefined, sq: string | undefined, uq: string | undefined) => {
      const val = dq ?? sq ?? uq ?? '';
      return isUnsafeUri(val) ? '' : full;
    },
  );

  if (isSvg) {
    clean = clean.replace(/<!--[\s\S]*?-->/g, '');
  }

  return clean;
}

/**
 * Defense-in-depth DOMPurify + post-pass sanitizer neutralizing <script>, <foreignObject>,
 * mixed-case on* attributes, and entity/control-char obfuscated javascript: URIs (AC-10, M10.1).
 */
export class DomPurifySanitizerAdapter implements ContentSanitizerPort {
  sanitizeMarkdown(raw: string): string {
    let purified = raw;
    if (typeof window !== 'undefined' && typeof DOMPurify.sanitize === 'function') {
      purified = DOMPurify.sanitize(raw, {
        FORBID_TAGS: [...FORBIDDEN_TAG_NAMES],
        FORBID_ATTR: FORBIDDEN_ATTR_NAMES,
        ALLOW_UNKNOWN_PROTOCOLS: false,
      });
    }
    return stripResidualThreats(purified, false);
  }

  sanitizeSvg(rawSvg: string): string {
    let purified = rawSvg;
    if (typeof window !== 'undefined' && typeof DOMPurify.sanitize === 'function') {
      purified = DOMPurify.sanitize(rawSvg, {
        USE_PROFILES: { svg: true, svgFilters: true },
        FORBID_TAGS: [...FORBIDDEN_TAG_NAMES],
        FORBID_ATTR: FORBIDDEN_ATTR_NAMES,
        ALLOW_UNKNOWN_PROTOCOLS: false,
      });
    }
    return stripResidualThreats(purified, true);
  }
}
