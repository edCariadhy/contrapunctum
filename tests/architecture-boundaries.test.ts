import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const FORBIDDEN_CORE_IMPORT_RE =
  /(?:from\s+['"](?:node:[^'"]+|@likec4\/[^'"]+|@hpcc-js\/[^'"]+|@contrapunctum\/[^'"]+)['"]|require\(\s*['"](?:node:[^'"]+|@likec4\/[^'"]+|@hpcc-js\/[^'"]+|@contrapunctum\/[^'"]+)['"]\s*\)|\b(?:window|document|localStorage|sessionStorage|fetch)\b)/;

function collectTsFiles(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function findCorePurityViolations(source: string): string[] {
  const matches: string[] = [];
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (FORBIDDEN_CORE_IMPORT_RE.test(line)) {
      matches.push(`line ${i + 1}: ${line.trim()}`);
    }
  }
  return matches;
}

function findPortIspViolations(
  source: string,
  maxMethods = 4,
): Array<{ readonly name: string; readonly methodCount: number }> {
  const sourceFile = ts.createSourceFile('ports.ts', source, ts.ScriptTarget.ES2023, true);
  const violations: Array<{ readonly name: string; readonly methodCount: number }> = [];

  for (const stmt of sourceFile.statements) {
    if (!ts.isInterfaceDeclaration(stmt)) {
      continue;
    }
    const isExported = stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    if (!isExported) {
      continue;
    }
    const methodCount = stmt.members.filter(
      (member) =>
        ts.isMethodSignature(member) ||
        (ts.isPropertySignature(member) && member.type !== undefined && ts.isFunctionTypeNode(member.type)),
    ).length;

    if (methodCount > maxMethods) {
      violations.push({ name: stmt.name.text, methodCount });
    }
  }

  return violations;
}

describe('TypeScript pure domain import boundaries', () => {
  it('src/domain/ imports zero node:fs or node:child_process modules', () => {
    const domainDir = join('src', 'domain');
    if (!existsSync(domainDir)) return;
    const files = readdirSync(domainDir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    const forbidden =
      /(from\s+['"](node:fs|node:child_process|\.\.\/adapters\/)|require\(['"](node:fs|node:child_process))/;
    for (const file of files) {
      const content = readFileSync(join(domainDir, file), 'utf8');
      expect(content, `Boundary leak in ${domainDir}/${file}`).not.toMatch(forbidden);
    }
  });

  it('packages/core/src/** imports zero node:*, DOM, fetch, or adapter packages (AC-12)', () => {
    const coreFiles = collectTsFiles(join('packages', 'core', 'src'));
    expect(coreFiles.length).toBeGreaterThan(0);

    for (const file of coreFiles) {
      const content = readFileSync(file, 'utf8');
      const violations = findCorePurityViolations(content);
      expect(violations, `Core purity violation in ${file}`).toEqual([]);
    }
  });

  it('packages/core/src/ports.ts declares <= 4 methods on every exported interface (AC-12)', () => {
    const portsPath = join('packages', 'core', 'src', 'ports.ts');
    const content = readFileSync(portsPath, 'utf8');
    expect(findPortIspViolations(content, 4)).toEqual([]);
  });

  it('M12.1 & M12.2 mutant killers: catches 5-method port and node:fs / fetch leaks', () => {
    const fiveMethodPort = `
      export interface BloatedPort {
        a(): void;
        b(): void;
        c(): void;
        d(): void;
        e(): void;
      }
    `;
    expect(findPortIspViolations(fiveMethodPort, 4)).toEqual([{ name: 'BloatedPort', methodCount: 5 }]);

    expect(findCorePurityViolations(`import { readFileSync } from 'node:fs';`)).toHaveLength(1);
    expect(findCorePurityViolations(`const res = await fetch('https://example.com');`)).toHaveLength(1);
    expect(findCorePurityViolations(`window.localStorage.getItem('pat');`)).toHaveLength(1);
  });

  it('packages/cli/src/domain/** imports zero node:*, DOM, fetch, or adapter packages (AGENTS Rule 2)', () => {
    const cliDomainFiles = collectTsFiles(join('packages', 'cli', 'src', 'domain'));
    expect(cliDomainFiles.length).toBeGreaterThan(0);

    for (const file of cliDomainFiles) {
      const content = readFileSync(file, 'utf8');
      const violations = findCorePurityViolations(content);
      expect(violations, `CLI domain purity violation in ${file}`).toEqual([]);
    }
  });

  it('packages/cli/src/domain/ports.ts declares <= 4 methods on every exported interface (AGENTS Rule 3)', () => {
    const portsPath = join('packages', 'cli', 'src', 'domain', 'ports.ts');
    const content = readFileSync(portsPath, 'utf8');
    expect(findPortIspViolations(content, 4)).toEqual([]);
  });
});
