import { useState } from 'react';

export interface PatModalProps {
  readonly isOpen: boolean;
  readonly initialPersisted: boolean;
  readonly hasPat: boolean;
  readonly onSave: (token: string, persistSession: boolean) => void;
  readonly onClear: () => void;
  readonly onClose: () => void;
}

export function PatModal(props: PatModalProps) {
  const [token, setToken] = useState('');
  const [persistSession, setPersistSession] = useState(props.initialPersisted);

  if (!props.isOpen) {
    return null;
  }

  return (
    <dialog
      open
      aria-label="GitHub Fine-Grained Personal Access Token"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        margin: 0,
        width: '100%',
        height: '100%',
        maxWidth: '100%',
        maxHeight: '100%',
        border: 'none',
        background: 'rgba(15, 23, 42, 0.45)',
        display: 'grid',
        placeItems: 'center',
        padding: '16px',
      }}
    >
      <form
        style={{
          background: 'var(--cp-bg-surface)',
          border: '1px solid var(--cp-border-strong)',
          borderRadius: '10px',
          padding: '20px',
          maxWidth: '460px',
          width: '100%',
          display: 'grid',
          gap: '12px',
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!token.trim()) return;
          props.onSave(token, persistSession);
          setToken('');
        }}
      >
        <h2 style={{ fontSize: '18px', margin: 0 }}>GitHub Fine-Grained PAT</h2>
        <p style={{ fontSize: '13px', margin: 0, color: 'var(--cp-text-secondary)' }}>
          Tokens remain in volatile JavaScript memory by default and are never written to browser persistent storage or
          logged.
        </p>

        <label style={{ display: 'grid', gap: '4px' }}>
          <span style={{ fontSize: '12px', fontWeight: 600 }}>Personal Access Token</span>
          <input
            type="password"
            className="cp-mono"
            aria-label="GitHub Personal Access Token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Enter fine-grained PAT"
            style={{ padding: '8px', fontSize: '13px' }}
          />
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '44px' }}>
          <input type="checkbox" checked={persistSession} onChange={(e) => setPersistSession(e.target.checked)} />
          <span style={{ fontSize: '13px' }}>Remember in sessionStorage</span>
        </label>

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          {props.hasPat && (
            <button type="button" className="cp-btn" onClick={props.onClear}>
              Clear PAT
            </button>
          )}
          <button type="button" className="cp-btn" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" className="cp-btn cp-btn-primary">
            Save PAT
          </button>
        </div>
      </form>
    </dialog>
  );
}
