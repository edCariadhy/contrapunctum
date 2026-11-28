export type ThemeMode = 'light' | 'dark';

export type VisualDiffStatus =
  | 'added'
  | 'removed'
  | 'modified'
  | 'renamed'
  | 'neighbor'
  | 'unchanged';

export type DiffStrokeStyle = 'solid' | 'dashed' | 'double';

export interface DiffVisualStyleInit {
  readonly status: VisualDiffStatus;
  readonly glyph: string;
  readonly stroke: string;
  readonly fill: string;
  readonly text: string;
  readonly strokeStyle: DiffStrokeStyle;
  readonly strokeWidth: number;
  readonly opacity: number;
  readonly strikethrough: boolean;
}

/**
 * Immutable Value Object encapsulating colorblind-safe Okabe-Ito tokens
 * paired with mandatory non-color cues (`+`, `-`, `~`, `→`, stroke, opacity).
 */
export class DiffVisualStyle {
  readonly status: VisualDiffStatus;
  readonly glyph: string;
  readonly stroke: string;
  readonly fill: string;
  readonly text: string;
  readonly strokeStyle: DiffStrokeStyle;
  readonly strokeWidth: number;
  readonly opacity: number;
  readonly strikethrough: boolean;

  private constructor(init: DiffVisualStyleInit) {
    this.status = init.status;
    this.glyph = init.glyph;
    this.stroke = init.stroke;
    this.fill = init.fill;
    this.text = init.text;
    this.strokeStyle = init.strokeStyle;
    this.strokeWidth = init.strokeWidth;
    this.opacity = init.opacity;
    this.strikethrough = init.strikethrough;
  }

  static create(init: DiffVisualStyleInit): DiffVisualStyle {
    return new DiffVisualStyle(init);
  }

  formatNodeLabel(title: string, previousTitleOrFqn?: string): string {
    if (this.status === 'renamed' && previousTitleOrFqn !== undefined && previousTitleOrFqn.length > 0) {
      return `[${this.glyph}] ${previousTitleOrFqn} → ${title}`;
    }
    if (this.glyph.length > 0) {
      return `[${this.glyph}] ${title}`;
    }
    return title;
  }

  formatEdgeLabel(title?: string): string {
    const trimmed = title?.trim() ?? '';
    if (this.glyph.length === 0) {
      return trimmed;
    }
    return trimmed.length > 0 ? `${this.glyph} ${trimmed}` : this.glyph;
  }
}

export interface ThemePaletteInit {
  readonly mode: ThemeMode;
  readonly bgCanvas: string;
  readonly bgSurface: string;
  readonly borderDefault: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly cluster: DiffVisualStyle;
  readonly styles: Readonly<Record<VisualDiffStatus, DiffVisualStyle>>;
}

export interface ThemePaletteOverrides {
  readonly bgCanvas?: string;
  readonly bgSurface?: string;
  readonly borderDefault?: string;
  readonly textPrimary?: string;
  readonly textSecondary?: string;
  readonly cluster?: DiffVisualStyle;
  readonly styles?: Partial<Readonly<Record<VisualDiffStatus, DiffVisualStyle>>>;
}

const LIGHT_PALETTE_INIT: ThemePaletteInit = {
  mode: 'light',
  bgCanvas: '#f8fafc',
  bgSurface: '#ffffff',
  borderDefault: '#cbd5e1',
  textPrimary: '#0f172a',
  textSecondary: '#334155',
  cluster: DiffVisualStyle.create({
    status: 'unchanged',
    glyph: '',
    stroke: '#475569',
    fill: '#ffffff',
    text: '#334155',
    strokeStyle: 'dashed',
    strokeWidth: 1.5,
    opacity: 1,
    strikethrough: false,
  }),
  styles: {
    added: DiffVisualStyle.create({
      status: 'added',
      glyph: '+',
      stroke: '#047857',
      fill: '#ecfdf5',
      text: '#065f46',
      strokeStyle: 'solid',
      strokeWidth: 2,
      opacity: 1,
      strikethrough: false,
    }),
    removed: DiffVisualStyle.create({
      status: 'removed',
      glyph: '-',
      stroke: '#be123c',
      fill: '#fff1f2',
      text: '#9f1239',
      strokeStyle: 'dashed',
      strokeWidth: 2,
      opacity: 0.65,
      strikethrough: true,
    }),
    modified: DiffVisualStyle.create({
      status: 'modified',
      glyph: '~',
      stroke: '#b45309',
      fill: '#fffbeb',
      text: '#78350f',
      strokeStyle: 'double',
      strokeWidth: 3,
      opacity: 1,
      strikethrough: false,
    }),
    renamed: DiffVisualStyle.create({
      status: 'renamed',
      glyph: '→',
      stroke: '#0f766e',
      fill: '#f0fdfa',
      text: '#115e59',
      strokeStyle: 'solid',
      strokeWidth: 2,
      opacity: 1,
      strikethrough: false,
    }),
    neighbor: DiffVisualStyle.create({
      status: 'neighbor',
      glyph: '',
      stroke: '#64748b',
      fill: '#f1f5f9',
      text: '#334155',
      strokeStyle: 'solid',
      strokeWidth: 1,
      opacity: 0.75,
      strikethrough: false,
    }),
    unchanged: DiffVisualStyle.create({
      status: 'unchanged',
      glyph: '',
      stroke: '#475569',
      fill: '#ffffff',
      text: '#0f172a',
      strokeStyle: 'solid',
      strokeWidth: 1,
      opacity: 1,
      strikethrough: false,
    }),
  },
};

const DARK_PALETTE_INIT: ThemePaletteInit = {
  mode: 'dark',
  bgCanvas: '#0d1117',
  bgSurface: '#161b22',
  borderDefault: '#30363d',
  textPrimary: '#f0f6fc',
  textSecondary: '#c9d1d9',
  cluster: DiffVisualStyle.create({
    status: 'unchanged',
    glyph: '',
    stroke: '#8b949e',
    fill: '#161b22',
    text: '#c9d1d9',
    strokeStyle: 'dashed',
    strokeWidth: 1.5,
    opacity: 1,
    strikethrough: false,
  }),
  styles: {
    added: DiffVisualStyle.create({
      status: 'added',
      glyph: '+',
      stroke: '#34d399',
      fill: '#064e3b',
      text: '#ecfdf5',
      strokeStyle: 'solid',
      strokeWidth: 2,
      opacity: 1,
      strikethrough: false,
    }),
    removed: DiffVisualStyle.create({
      status: 'removed',
      glyph: '-',
      stroke: '#fb7185',
      fill: '#4c0519',
      text: '#ffe4e6',
      strokeStyle: 'dashed',
      strokeWidth: 2,
      opacity: 0.65,
      strikethrough: true,
    }),
    modified: DiffVisualStyle.create({
      status: 'modified',
      glyph: '~',
      stroke: '#fbbf24',
      fill: '#451a03',
      text: '#fef3c7',
      strokeStyle: 'double',
      strokeWidth: 3,
      opacity: 1,
      strikethrough: false,
    }),
    renamed: DiffVisualStyle.create({
      status: 'renamed',
      glyph: '→',
      stroke: '#2dd4bf',
      fill: '#042f2e',
      text: '#ccfbf1',
      strokeStyle: 'solid',
      strokeWidth: 2,
      opacity: 1,
      strikethrough: false,
    }),
    neighbor: DiffVisualStyle.create({
      status: 'neighbor',
      glyph: '',
      stroke: '#6e7681',
      fill: '#21262d',
      text: '#c9d1d9',
      strokeStyle: 'solid',
      strokeWidth: 1,
      opacity: 0.75,
      strikethrough: false,
    }),
    unchanged: DiffVisualStyle.create({
      status: 'unchanged',
      glyph: '',
      stroke: '#8b949e',
      fill: '#161b22',
      text: '#f0f6fc',
      strokeStyle: 'solid',
      strokeWidth: 1,
      opacity: 1,
      strikethrough: false,
    }),
  },
};

function parseHexRgb(hex: string): readonly [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Invalid hex color: "${hex}"`);
  }
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [r8, g8, b8] = parseHexRgb(hex);
  const linearize = (channel: number): number => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linearize(r8) + 0.7152 * linearize(g8) + 0.0722 * linearize(b8);
}

/**
 * Immutable Value Object owning light/dark Okabe-Ito tokens and WCAG AA
 * luminance verification mirrored verbatim from `03b-design.md` §1.1–§1.2.
 */
export class ThemePalette {
  readonly mode: ThemeMode;
  readonly bgCanvas: string;
  readonly bgSurface: string;
  readonly borderDefault: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly cluster: DiffVisualStyle;
  private readonly styles: Readonly<Record<VisualDiffStatus, DiffVisualStyle>>;

  private constructor(init: ThemePaletteInit) {
    this.mode = init.mode;
    this.bgCanvas = init.bgCanvas;
    this.bgSurface = init.bgSurface;
    this.borderDefault = init.borderDefault;
    this.textPrimary = init.textPrimary;
    this.textSecondary = init.textSecondary;
    this.cluster = init.cluster;
    this.styles = init.styles;
  }

  static forMode(mode: ThemeMode): ThemePalette {
    return new ThemePalette(mode === 'dark' ? DARK_PALETTE_INIT : LIGHT_PALETTE_INIT);
  }

  static contrastRatio(fgHex: string, bgHex: string): number {
    const l1 = relativeLuminance(fgHex);
    const l2 = relativeLuminance(bgHex);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
  }

  contrastRatio(fgHex: string, bgHex: string): number {
    return ThemePalette.contrastRatio(fgHex, bgHex);
  }

  styleFor(status: VisualDiffStatus): DiffVisualStyle {
    return this.styles[status];
  }

  clusterStyle(): DiffVisualStyle {
    return this.cluster;
  }

  withOverrides(overrides: ThemePaletteOverrides): ThemePalette {
    return new ThemePalette({
      mode: this.mode,
      bgCanvas: overrides.bgCanvas ?? this.bgCanvas,
      bgSurface: overrides.bgSurface ?? this.bgSurface,
      borderDefault: overrides.borderDefault ?? this.borderDefault,
      textPrimary: overrides.textPrimary ?? this.textPrimary,
      textSecondary: overrides.textSecondary ?? this.textSecondary,
      cluster: overrides.cluster ?? this.cluster,
      styles: {
        ...this.styles,
        ...overrides.styles,
      },
    });
  }

  assertWcagAA(): void {
    const primaryRatio = this.contrastRatio(this.textPrimary, this.bgCanvas);
    if (primaryRatio < 4.5) {
      throw new Error(`WCAG AA violation: textPrimary on bgCanvas ratio ${primaryRatio.toFixed(2)} < 4.5`);
    }
    const secondaryRatio = this.contrastRatio(this.textSecondary, this.bgSurface);
    if (secondaryRatio < 4.5) {
      throw new Error(`WCAG AA violation: textSecondary on bgSurface ratio ${secondaryRatio.toFixed(2)} < 4.5`);
    }
    const checks: readonly [string, DiffVisualStyle][] = [
      ['cluster', this.cluster],
      ...(['added', 'removed', 'modified', 'renamed', 'neighbor', 'unchanged'] as const).map(
        (key): [string, DiffVisualStyle] => [key, this.styles[key]],
      ),
    ];
    for (const [name, style] of checks) {
      const textRatio = this.contrastRatio(style.text, style.fill);
      if (textRatio < 4.5) {
        throw new Error(`WCAG AA violation on "${name}": text/fill ratio ${textRatio.toFixed(2)} < 4.5`);
      }
      const strokeRatio = this.contrastRatio(style.stroke, this.bgCanvas);
      if (strokeRatio < 3.0) {
        throw new Error(`WCAG AA violation on "${name}": stroke/canvas ratio ${strokeRatio.toFixed(2)} < 3.0`);
      }
    }
  }

  toCssVariables(): string {
    const l = LIGHT_PALETTE_INIT;
    const d = DARK_PALETTE_INIT;
    return [
      `:root, [data-theme="light"] {`,
      `  --cp-bg-canvas: ${l.bgCanvas};`,
      `  --cp-bg-surface: ${l.bgSurface};`,
      `  --cp-border-default: ${l.borderDefault};`,
      `  --cp-text-primary: ${l.textPrimary};`,
      `  --cp-text-secondary: ${l.textSecondary};`,
      `}`,
      `@media (prefers-color-scheme: dark) {`,
      `  :root:not([data-theme="light"]) {`,
      `    --cp-bg-canvas: ${d.bgCanvas};`,
      `    --cp-bg-surface: ${d.bgSurface};`,
      `    --cp-border-default: ${d.borderDefault};`,
      `    --cp-text-primary: ${d.textPrimary};`,
      `    --cp-text-secondary: ${d.textSecondary};`,
      `  }`,
      `}`,
    ].join('\n');
  }
}
