export type SlashCommandAction = 'diff' | 'impact';

export class SlashCommandInvocation {
  readonly action: SlashCommandAction;
  readonly theme: 'light' | 'dark';
  readonly rawCommand: string;

  private constructor(action: SlashCommandAction, theme: 'light' | 'dark', rawCommand: string) {
    this.action = action;
    this.theme = theme;
    this.rawCommand = rawCommand;
  }

  static parse(commentBody: string): SlashCommandInvocation | null {
    const trimmed = commentBody.trimStart();
    const match = /^\/c4\s+(diff|impact)(?:\s+--theme\s+(light|dark))?(?:\s|$)/.exec(trimmed);
    if (!match) {
      return null;
    }
    const action = match[1] as SlashCommandAction;
    const theme = (match[2] as 'light' | 'dark' | undefined) ?? 'light';
    return new SlashCommandInvocation(action, theme, `/c4 ${action}`);
  }
}

export interface BlastRadiusTableRow {
  readonly status: string;
  readonly fqn: string;
  readonly kind: string;
  readonly source: string;
}

export class SlashCommandCommentCard {
  readonly title: string;
  readonly studioUrl: string;
  readonly rows: readonly BlastRadiusTableRow[];
  readonly sanitizedSvg: string | null;

  private constructor(params: {
    title: string;
    studioUrl: string;
    rows: readonly BlastRadiusTableRow[];
    sanitizedSvg: string | null;
  }) {
    this.title = params.title;
    this.studioUrl = params.studioUrl;
    this.rows = Object.freeze([...params.rows]);
    this.sanitizedSvg = params.sanitizedSvg;
  }

  static assertNoUnsanitizedHtml(content: string): void {
    const lower = content.toLowerCase();
    if (lower.includes('<script')) {
      throw new Error('Unsafe SVG/HTML: <script> tag is forbidden');
    }
    if (lower.includes('<foreignobject')) {
      throw new Error('Unsafe SVG/HTML: <foreignObject> tag is forbidden');
    }
    if (/\son[a-z]+\s*=/.test(lower)) {
      throw new Error('Unsafe SVG/HTML: inline event handler attribute is forbidden');
    }
    const withoutControls = [...lower]
      .filter((ch) => ch.charCodeAt(0) > 0x20 && ch.charCodeAt(0) !== 0x7f)
      .join('')
      .replace(/&#x0*9;|&#0*9;/g, '');
    if (withoutControls.includes('javascript:')) {
      throw new Error('Unsafe SVG/HTML: javascript: URI is forbidden');
    }
  }

  static create(params: {
    title: string;
    studioUrl: string;
    rows: readonly BlastRadiusTableRow[];
    sanitizedSvg?: string | null;
  }): SlashCommandCommentCard {
    const svg = params.sanitizedSvg ?? null;
    if (svg !== null) {
      SlashCommandCommentCard.assertNoUnsanitizedHtml(svg);
    }
    const sortedRows = [...params.rows].sort((a, b) => a.fqn.localeCompare(b.fqn));
    return new SlashCommandCommentCard({
      title: params.title,
      studioUrl: params.studioUrl,
      rows: sortedRows,
      sanitizedSvg: svg,
    });
  }

  renderMarkdown(): string {
    const lines: string[] = [`## ${this.title}`, '', '| Status | Element FQN | Kind | Source |', '|---|---|---|---|'];
    if (this.rows.length === 0) {
      lines.push('| unchanged | _(no architectural delta)_ | - | - |');
    } else {
      for (const row of this.rows) {
        lines.push(`| ${row.status} | \`${row.fqn}\` | ${row.kind} | ${row.source} |`);
      }
    }
    if (this.sanitizedSvg !== null) {
      lines.push('', '<details>', '<summary>1-Hop PR Delta SVG</summary>', '', this.sanitizedSvg, '', '</details>');
    }
    lines.push('', `[Open Interactive C1–C3 Studio](${this.studioUrl})`);
    return `${lines.join('\n')}\n`;
  }
}
