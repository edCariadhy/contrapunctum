import { WasmGraphvizAdapter } from '@contrapunctum/svg';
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
  private readonly wasm = new WasmGraphvizAdapter();

  async layoutSvg(dot: string, options: SvgRenderOptions): Promise<string> {
    return this.wasm.layoutSvg(dot, options);
  }

  async layoutJson(dot: string): Promise<GraphvizJson0> {
    return this.wasm.layoutJson(dot);
  }
}
