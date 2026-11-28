import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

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
});
