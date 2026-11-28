import { describe, expect, it } from 'vitest';
import {
  DiffVisualStyle,
  ThemePalette,
} from '../../packages/svg/src/domain/theme-palette.js';

describe('ThemePalette & DiffVisualStyle', () => {
  it('mirrors 03b-design.md light and dark tokens hex-for-hex', () => {
    const light = ThemePalette.forMode('light');
    expect(light.bgCanvas).toBe('#f8fafc');
    expect(light.bgSurface).toBe('#ffffff');
    expect(light.borderDefault).toBe('#cbd5e1');
    expect(light.textPrimary).toBe('#0f172a');
    expect(light.textSecondary).toBe('#334155');
    expect(light.styleFor('added')).toMatchObject({
      glyph: '+',
      stroke: '#047857',
      fill: '#ecfdf5',
      text: '#065f46',
      strokeStyle: 'solid',
      opacity: 1,
      strikethrough: false,
    });
    expect(light.styleFor('removed')).toMatchObject({
      glyph: '-',
      stroke: '#be123c',
      fill: '#fff1f2',
      text: '#9f1239',
      strokeStyle: 'dashed',
      opacity: 0.65,
      strikethrough: true,
    });
    expect(light.styleFor('modified')).toMatchObject({
      glyph: '~',
      stroke: '#b45309',
      fill: '#fffbeb',
      text: '#78350f',
      strokeStyle: 'double',
      opacity: 1,
      strikethrough: false,
    });
    expect(light.styleFor('renamed')).toMatchObject({
      glyph: '→',
      stroke: '#0f766e',
      fill: '#f0fdfa',
      text: '#115e59',
      strokeStyle: 'solid',
      opacity: 1,
      strikethrough: false,
    });
    expect(light.styleFor('neighbor')).toMatchObject({
      glyph: '',
      stroke: '#64748b',
      fill: '#f1f5f9',
      text: '#334155',
      strokeStyle: 'solid',
      opacity: 0.75,
      strikethrough: false,
    });

    const dark = ThemePalette.forMode('dark');
    expect(dark.bgCanvas).toBe('#0d1117');
    expect(dark.bgSurface).toBe('#161b22');
    expect(dark.borderDefault).toBe('#30363d');
    expect(dark.textPrimary).toBe('#f0f6fc');
    expect(dark.textSecondary).toBe('#c9d1d9');
    expect(dark.styleFor('added')).toMatchObject({
      glyph: '+',
      stroke: '#34d399',
      fill: '#064e3b',
      text: '#ecfdf5',
    });
    expect(dark.styleFor('removed')).toMatchObject({
      glyph: '-',
      stroke: '#fb7185',
      fill: '#4c0519',
      text: '#ffe4e6',
    });
    expect(dark.styleFor('modified')).toMatchObject({
      glyph: '~',
      stroke: '#fbbf24',
      fill: '#451a03',
      text: '#fef3c7',
    });
    expect(dark.styleFor('renamed')).toMatchObject({
      glyph: '→',
      stroke: '#2dd4bf',
      fill: '#042f2e',
      text: '#ccfbf1',
    });
    expect(dark.styleFor('neighbor')).toMatchObject({
      glyph: '',
      stroke: '#6e7681',
      fill: '#21262d',
      text: '#c9d1d9',
    });
  });

  it('computes WCAG 2.1 contrast ratios accurately and passes AA for light and dark', () => {
    expect(ThemePalette.contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 2);
    expect(ThemePalette.contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 2);

    const light = ThemePalette.forMode('light');
    const dark = ThemePalette.forMode('dark');
    expect(() => light.assertWcagAA()).not.toThrow();
    expect(() => dark.assertWcagAA()).not.toThrow();
  });

  it('throws on an intentionally low-contrast mutant palette (WCAG AA guard)', () => {
    const base = ThemePalette.forMode('light');
    const lowContrastText = base.withOverrides({
      styles: {
        added: DiffVisualStyle.create({
          status: 'added',
          glyph: '+',
          stroke: '#047857',
          fill: '#ecfdf5',
          text: '#d1fae5',
          strokeStyle: 'solid',
          strokeWidth: 2,
          opacity: 1,
          strikethrough: false,
        }),
      },
    });
    expect(() => lowContrastText.assertWcagAA()).toThrow(/WCAG AA/i);

    const lowContrastStroke = base.withOverrides({
      styles: {
        neighbor: DiffVisualStyle.create({
          status: 'neighbor',
          glyph: '',
          stroke: '#f1f5f9',
          fill: '#f1f5f9',
          text: '#334155',
          strokeStyle: 'solid',
          strokeWidth: 1,
          opacity: 0.75,
          strikethrough: false,
        }),
      },
    });
    expect(() => lowContrastStroke.assertWcagAA()).toThrow(/WCAG AA/i);
  });

  it('formats non-color cues and emits deterministic CSS variables', () => {
    const light = ThemePalette.forMode('light');
    expect(light.styleFor('added').formatNodeLabel('Cache')).toBe('[+] Cache');
    expect(light.styleFor('removed').formatNodeLabel('Legacy')).toBe('[-] Legacy');
    expect(light.styleFor('modified').formatNodeLabel('Auth')).toBe('[~] Auth');
    expect(light.styleFor('renamed').formatNodeLabel('Payments', 'Billing')).toBe('[→] Billing → Payments');
    expect(light.styleFor('neighbor').formatNodeLabel('Database')).toBe('Database');
    expect(light.styleFor('added').formatEdgeLabel('reads')).toBe('+ reads');
    expect(light.styleFor('added').formatEdgeLabel()).toBe('+');

    const css = light.toCssVariables();
    expect(css).toContain('--cp-bg-canvas: #f8fafc;');
    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(css).toContain('--cp-bg-canvas: #0d1117;');
  });
});
