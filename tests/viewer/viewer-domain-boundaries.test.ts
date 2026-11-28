import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const DOMAIN_DIR = join('packages', 'viewer', 'src', 'domain');

const FORBIDDEN_MODULES = new Set([
  'react',
  'react-dom',
  '@likec4/diagram',
  'dompurify',
  'ws',
  'fs',
  'path',
  'child_process',
]);
const FORBIDDEN_GLOBALS = new Set(['window', 'document', 'localStorage', 'sessionStorage', 'fetch', 'Worker']);

describe('studio-viewer-spa Pure Domain Boundary & ISP Enforcement (T10)', () => {
  it('enforces zero React/DOM/browser/network/node imports in packages/viewer/src/domain/**', () => {
    const files = readdirSync(DOMAIN_DIR).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    expect(files.length).toBeGreaterThanOrEqual(5);

    for (const file of files) {
      const fullPath = join(DOMAIN_DIR, file);
      const raw = readFileSync(fullPath, 'utf8');
      const sf = ts.createSourceFile(fullPath, raw, ts.ScriptTarget.ES2023, true);

      const visit = (node: ts.Node) => {
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
          const spec = node.moduleSpecifier.text;
          expect(
            spec.startsWith('node:') || FORBIDDEN_MODULES.has(spec),
            `Forbidden import "${spec}" in ${fullPath}`,
          ).toBe(false);
        }
        if (ts.isIdentifier(node) && FORBIDDEN_GLOBALS.has(node.text)) {
          // Allow property names (e.g. type property declarations) only if not referencing global value
          const parent = node.parent;
          const isPropertyName =
            (ts.isPropertyAssignment(parent) && parent.name === node) ||
            (ts.isPropertySignature(parent) && parent.name === node) ||
            (ts.isPropertyAccessExpression(parent) && parent.name === node);
          expect(isPropertyName, `Forbidden global "${node.text}" referenced in ${fullPath}`).toBe(true);
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
  });

  it('enforces <= 4 methods on every exported port interface in packages/viewer/src/domain/ports.ts', () => {
    const portsPath = join(DOMAIN_DIR, 'ports.ts');
    const source = readFileSync(portsPath, 'utf8');
    const sf = ts.createSourceFile(portsPath, source, ts.ScriptTarget.ES2023, true);

    const portNames: string[] = [];
    sf.forEachChild((node) => {
      if (ts.isInterfaceDeclaration(node) && node.name.text.endsWith('Port')) {
        portNames.push(node.name.text);
        const methodCount = node.members.filter(
          (m) => ts.isMethodSignature(m) || (ts.isPropertySignature(m) && m.type && ts.isFunctionTypeNode(m.type)),
        ).length;
        expect(methodCount, `Port ${node.name.text} exceeds 4-method ISP limit`).toBeLessThanOrEqual(4);
      }
    });

    expect(portNames).toEqual([
      'WorkerPipelinePort',
      'CredentialVaultPort',
      'ContentSanitizerPort',
      'LayoutBundleLoaderPort',
      'ViewportCameraPort',
      'ReviewSubmissionPort',
    ]);
  });

  it('keeps pure domain and adapter worker files <= 500 LOC and zero raw fetch in UI components', () => {
    const files = readdirSync(DOMAIN_DIR).filter((f) => f.endsWith('.ts'));
    for (const file of files) {
      const lines = readFileSync(join(DOMAIN_DIR, file), 'utf8').split('\n').length;
      expect(lines, `${file} exceeds 500 LOC`).toBeLessThanOrEqual(500);
    }

    const adaptersDir = join('packages', 'viewer', 'src', 'adapters');
    for (const file of readdirSync(adaptersDir).filter((f) => f.endsWith('.ts'))) {
      const lines = readFileSync(join(adaptersDir, file), 'utf8').split('\n').length;
      expect(lines, `adapters/${file} exceeds 500 LOC`).toBeLessThanOrEqual(500);
    }

    const uiDir = join('packages', 'viewer', 'src', 'ui');
    for (const file of readdirSync(uiDir).filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))) {
      const content = readFileSync(join(uiDir, file), 'utf8');
      expect(content, `ui/${file} must not call globalThis.fetch or fetch()`).not.toMatch(/\bfetch\s*\(/);
    }
  });
});
