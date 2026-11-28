import type { CredentialVaultPort } from '../domain/ports.js';

const SESSION_STORAGE_KEY = 'cp.pat.session';

function getSessionStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'sessionStorage' in globalThis && globalThis.sessionStorage) {
      return globalThis.sessionStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Volatile-first GitHub Fine-Grained PAT vault (AC-10, M10.2).
 * Keeps tokens exclusively in closure/instance memory by default, writes to sessionStorage
 * ONLY when persistSession === true, and wipes immediately on logout or HTTP 401.
 */
export class PatVaultAdapter implements CredentialVaultPort {
  private volatileToken: string | null = null;

  read(): string | null {
    if (this.volatileToken !== null) {
      return this.volatileToken;
    }
    const storage = getSessionStorage();
    if (!storage) {
      return null;
    }
    const stored = storage.getItem(SESSION_STORAGE_KEY);
    if (stored && stored.length > 0) {
      this.volatileToken = stored;
      return stored;
    }
    return null;
  }

  write(token: string, persistSession: boolean): void {
    const trimmed = token.trim();
    if (trimmed.length === 0) {
      this.clear();
      return;
    }
    this.volatileToken = trimmed;
    const storage = getSessionStorage();
    if (!storage) {
      return;
    }
    if (persistSession) {
      storage.setItem(SESSION_STORAGE_KEY, trimmed);
    } else {
      storage.removeItem(SESSION_STORAGE_KEY);
    }
  }

  clear(): void {
    this.volatileToken = null;
    const storage = getSessionStorage();
    if (storage) {
      storage.removeItem(SESSION_STORAGE_KEY);
    }
  }

  isSessionPersisted(): boolean {
    const storage = getSessionStorage();
    if (!storage) {
      return false;
    }
    const stored = storage.getItem(SESSION_STORAGE_KEY);
    return stored !== null && stored.length > 0;
  }
}
