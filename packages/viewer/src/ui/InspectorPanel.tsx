import { useState } from 'react';
import type { ContentSanitizerPort, DiffedElementModel, DiffedRelationModel } from '../domain/ports.js';
import type { DraftCommentInput } from '../domain/review-tray.js';

export interface InspectorPanelProps {
  readonly element: DiffedElementModel | null;
  readonly neighbors: readonly DiffedRelationModel[];
  readonly sanitizer: ContentSanitizerPort;
  readonly onSelectElement: (fqn: string) => void;
  readonly onOpenDiffTab: () => void;
  readonly onStageComment: (draft: DraftCommentInput) => void;
}

export function InspectorPanel(props: InspectorPanelProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [body, setBody] = useState('');

  if (!props.element) {
    return (
      <div data-testid="inspector-empty">
        <h3 style={{ fontSize: '14px', marginTop: 0 }}>Inspector</h3>
        <p style={{ fontSize: '13px', color: 'var(--cp-text-muted)' }}>
          Select a C1, C2, or C3 element on the canvas to inspect metadata, source anchors, and 1-hop neighbors.
        </p>
      </div>
    );
  }

  const el = props.element;
  const rawSources = el.metadata.source;
  const sourcePaths = Array.isArray(rawSources) ? rawSources : typeof rawSources === 'string' ? [rawSources] : [];
  const safeDescription = el.description ? props.sanitizer.sanitizeMarkdown(el.description) : '';

  return (
    <div data-testid="inspector-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <h3 style={{ fontSize: '14px', margin: 0 }}>{el.title}</h3>
        <span className="cp-mono" style={{ fontSize: '12px' }}>
          {el.status}
        </span>
      </div>

      <div className="cp-mono" style={{ fontSize: '12px', color: 'var(--cp-text-muted)', margin: '6px 0' }}>
        {el.fqn}
      </div>

      <div className="cp-mono" style={{ fontSize: '12px', marginBottom: '10px' }}>
        {`${el.sourceRange.file}:${el.sourceRange.startLine}-${el.sourceRange.endLine}`}
      </div>

      {safeDescription && (
        <div
          data-testid="inspector-description"
          style={{ fontSize: '13px', marginBottom: '12px' }}
          // Content is sanitized through DomPurifySanitizerAdapter before insertion
          // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized via ContentSanitizerPort
          dangerouslySetInnerHTML={{ __html: safeDescription }}
        />
      )}

      {sourcePaths.length > 0 && (
        <div style={{ marginBottom: '12px' }}>
          <strong style={{ fontSize: '12px' }}>Matched C3 Source Files</strong>
          <ul className="cp-mono" style={{ fontSize: '12px', paddingLeft: '18px', margin: '4px 0' }}>
            {sourcePaths.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <button type="button" className="cp-btn" onClick={props.onOpenDiffTab}>
            Inspect C3 Diff Hunks
          </button>
        </div>
      )}

      {props.neighbors.length > 0 && (
        <div style={{ marginBottom: '12px' }}>
          <strong style={{ fontSize: '12px' }}>1-Hop Relations</strong>
          <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0', display: 'grid', gap: '4px' }}>
            {props.neighbors.map((rel) => {
              const targetFqn = rel.source === el.fqn ? rel.target : rel.source;
              return (
                <li key={`${rel.source}-${rel.target}-${rel.title}`}>
                  <button
                    type="button"
                    className="cp-btn cp-mono"
                    style={{ width: '100%', textAlign: 'left', fontSize: '12px' }}
                    onClick={() => props.onSelectElement(targetFqn)}
                  >
                    {`${rel.source} → ${rel.target} (${rel.title || rel.kind})`}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div style={{ marginTop: '12px' }}>
        <button type="button" className="cp-btn" onClick={() => setComposerOpen((v) => !v)}>
          Comment on Element
        </button>

        {composerOpen && (
          <form
            style={{ marginTop: '8px', display: 'grid', gap: '8px' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!body.trim()) return;
              props.onStageComment({
                file: el.sourceRange.file,
                line: el.sourceRange.startLine,
                side: 'RIGHT',
                fqn: el.fqn,
                body,
              });
              setBody('');
              setComposerOpen(false);
            }}
          >
            <textarea
              aria-label="Element review comment"
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={`Add note on ${el.fqn}...`}
              style={{ width: '100%', fontFamily: 'var(--cp-font-sans)', fontSize: '13px', padding: '8px' }}
            />
            <button type="submit" className="cp-btn cp-btn-primary">
              Stage Comment
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
