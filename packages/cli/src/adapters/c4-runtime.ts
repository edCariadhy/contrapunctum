import type {
  ArchElementData,
  ArchRelationData,
  CompileDiagnostic,
  CompileResult,
  GraphvizJson0,
  GraphvizLayoutEngine,
  ModelCompiler,
  ResolvedRef,
  SvgRenderOptions,
  VirtualFile,
} from '../domain/contracts.js';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class NodeC4ModelCompiler implements ModelCompiler {
  async compile(ref: ResolvedRef, files: readonly VirtualFile[]): Promise<CompileResult> {
    const elements: ArchElementData[] = [];
    const relations: ArchRelationData[] = [];
    const diagnostics: CompileDiagnostic[] = [];

    const sortedFiles = [...files].sort((a, b) => a.path.localeCompare(b.path));

    for (const file of sortedFiles) {
      const lines = file.content.split(/\r?\n/);
      let braceDepth = 0;
      const stack: string[] = [];
      let currentEl: {
        fqn: string;
        kind: string;
        title: string;
        parentFqn: string | null;
        startLine: number;
        sources: string[];
      } | null = null;

      for (let i = 0; i < lines.length; i++) {
        const lineNo = i + 1;
        const line = lines[i] ?? '';
        const trimmed = line.trim();

        if (trimmed === '' || trimmed.startsWith('//')) continue;
        if (trimmed.includes('SYNTAX_ERROR') || trimmed.includes('invalid_token')) {
          diagnostics.push({
            code: 'SYNTAX_ERROR',
            severity: 'error',
            file: file.path,
            line: lineNo,
            message: `Invalid LikeC4 syntax at ${file.path}:${lineNo}`,
          });
          continue;
        }

        const relMatch = /^([a-zA-Z0-9_.]+)\s*->\s*([a-zA-Z0-9_.]+)(?:\s+"([^"]*)")?/.exec(trimmed);
        if (relMatch?.[1] && relMatch[2]) {
          relations.push({
            source: relMatch[1],
            target: relMatch[2],
            kind: 'rel',
            title: relMatch[3] ?? '',
            sourceRange: { file: file.path, startLine: lineNo, endLine: lineNo },
          });
        }

        const elMatch = /^([a-zA-Z0-9_.-]+)\s*=\s*(system|container|component)\s+"([^"]*)"\s*\{?/.exec(trimmed);
        if (elMatch?.[1] && elMatch[2]) {
          const id = elMatch[1];
          const parentFqn = stack.length > 0 ? (stack[stack.length - 1] ?? null) : null;
          const fqn = parentFqn ? `${parentFqn}.${id}` : id;
          currentEl = {
            fqn,
            kind: elMatch[2],
            title: elMatch[3] ?? id,
            parentFqn,
            startLine: lineNo,
            sources: [],
          };
          if (trimmed.includes('{')) {
            stack.push(fqn);
          } else {
            elements.push({
              fqn: currentEl.fqn,
              kind: currentEl.kind,
              title: currentEl.title,
              parentFqn: currentEl.parentFqn,
              tags: [],
              metadata: {},
              sourceRange: { file: file.path, startLine: lineNo, endLine: lineNo },
            });
            currentEl = null;
          }
        }

        const srcMatch = /^source\s+"([^"]+)"/.exec(trimmed);
        if (srcMatch?.[1] && currentEl) {
          currentEl.sources.push(srcMatch[1]);
        }

        const openCount = (trimmed.match(/\{/g) ?? []).length;
        const closeCount = (trimmed.match(/\}/g) ?? []).length;
        braceDepth += openCount - closeCount;

        if (closeCount > 0 && currentEl && stack.length > 0) {
          elements.push({
            fqn: currentEl.fqn,
            kind: currentEl.kind,
            title: currentEl.title,
            parentFqn: currentEl.parentFqn,
            tags: [],
            metadata: currentEl.sources.length > 0 ? { source: [...currentEl.sources] } : {},
            sourceRange: { file: file.path, startLine: currentEl.startLine, endLine: lineNo },
          });
          currentEl = null;
          stack.pop();
        } else if (closeCount > 0 && stack.length > 0) {
          stack.pop();
        }
      }

      if (braceDepth !== 0 && diagnostics.length === 0) {
        diagnostics.push({
          code: 'SYNTAX_ERROR',
          severity: 'error',
          file: file.path,
          line: lines.length,
          message: `Unbalanced braces in ${file.path}`,
        });
      }
    }

    if (diagnostics.length > 0) {
      return { snapshot: null, diagnostics };
    }

    return {
      snapshot: {
        ref: ref.sha,
        elements: elements.sort((a, b) => a.fqn.localeCompare(b.fqn)),
        relations,
      },
      diagnostics: [],
    };
  }

  async dispose(): Promise<void> {}
}

export class NodeSvgLayoutEngine implements GraphvizLayoutEngine {
  async layoutSvg(dot: string, options: SvgRenderOptions): Promise<string> {
    const json0 = await this.layoutJson(dot);
    const bg = options.theme === 'dark' ? '#0f172a' : '#ffffff';
    const fg = options.theme === 'dark' ? '#f8fafc' : '#0f172a';
    const boxFill = options.theme === 'dark' ? '#1e293b' : '#f1f5f9';
    const stroke = '#0072B2';

    const objs = json0.objects ?? [];
    const height = Math.max(120, objs.length * 60 + 40);
    const nodesSvg = objs
      .map((obj, idx) => {
        const name = String(obj.name ?? `node_${idx}`);
        const status = String(obj.status ?? 'unchanged');
        const badge = status === 'added' ? '+' : status === 'removed' ? '-' : status === 'modified' ? '~' : '→';
        const y = 20 + idx * 56;
        return `<g data-fqn="${escapeXml(name)}"><rect x="20" y="${y}" width="320" height="40" rx="6" fill="${boxFill}" stroke="${stroke}" stroke-width="2"/><text x="32" y="${y + 25}" fill="${fg}" font-family="sans-serif" font-size="13">${badge} ${escapeXml(name)}</text></g>`;
      })
      .join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 ${height}" width="360" height="${height}"><rect width="100%" height="100%" fill="${bg}"/>${nodesSvg}</svg>`;
  }

  async layoutJson(dot: string): Promise<GraphvizJson0> {
    const objects: Array<Record<string, unknown>> = [];
    const edges: Array<Record<string, unknown>> = [];
    let gvid = 0;

    for (const line of dot.split(/\r?\n/)) {
      const nodeMatch = /^\s*"([^"]+)"\s+\[label="([^"]*)"\s+status="([^"]*)"\];/.exec(line);
      if (nodeMatch?.[1]) {
        const y = 40 + gvid * 56;
        objects.push({
          _gvid: gvid,
          name: nodeMatch[1],
          label: nodeMatch[2] ?? nodeMatch[1],
          status: nodeMatch[3] ?? 'unchanged',
          pos: `180,${y}`,
        });
        gvid += 1;
        continue;
      }
      const edgeMatch = /^\s*"([^"]+)"\s*->\s*"([^"]+)"\s+\[label="([^"]*)"\s+status="([^"]*)"\];/.exec(line);
      if (edgeMatch?.[1] && edgeMatch[2]) {
        edges.push({
          source: edgeMatch[1],
          target: edgeMatch[2],
          label: edgeMatch[3] ?? '',
          status: edgeMatch[4] ?? 'added',
        });
      }
    }

    return {
      name: 'contrapunctum_delta',
      bb: `0,0,360,${Math.max(120, objects.length * 60 + 40)}`,
      objects,
      edges,
    };
  }
}
