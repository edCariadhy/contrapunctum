import picomatch from 'picomatch/posix.js';
import { type PathMatchFn, normalizePosixPath } from '../model/index.js';

export function createGlobMatcher(pattern: string): PathMatchFn {
  const normalizedPattern = normalizePosixPath(pattern);
  if (normalizedPattern.length === 0) {
    return () => false;
  }
  const hasGlobMagic = /[*?[\]{}()!+@]/.test(normalizedPattern);
  if (!hasGlobMagic) {
    return (candidatePath: string) => normalizePosixPath(candidatePath) === normalizedPattern;
  }
  const matcher = picomatch(normalizedPattern, { dot: true, posix: true });
  return (candidatePath: string) => matcher(normalizePosixPath(candidatePath));
}
