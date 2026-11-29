import { useState } from 'react';
import type { DiffSide, PullRequestFilePatch } from '../domain/ports.js';
import { type DraftCommentInput, normalizeRepoPath } from '../domain/review-tray.js';

interface DisplayDiffLine {
  readonly kind: 'header' | 'add' | 'del' | 'context';
  readonly text: string;
  readonly lineNumber: number | null;
  readonly side: DiffSide;
}

function buildDisplayLines(patch: string | undefined): readonly DisplayDiffLine[] {
  if (!patch) {
    return [];
  }
  const result: DisplayDiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;

  for (const line of patch.split(/\r?\n/)) {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (m) {
      oldLine = Number.parseInt(m[1] ?? '1', 10);
      newLine = Number.parseInt(m[2] ?? '1', 10);
      result.push({ kind: 'header', text: line, lineNumber: null, side: 'RIGHT' });
      continue;
    }
    if (line.startsWith('+')) {
      result.push({ kind: 'add', text: line, lineNumber: newLine, side: 'RIGHT' });
      newLine += 1;
    } else if (line.startsWith('-')) {
      result.push({ kind: 'del', text: line, lineNumber: oldLine, side: 'LEFT' });
      oldLine += 1;
    } else {
      result.push({ kind: 'context', text: line, lineNumber: newLine, side: 'RIGHT' });
      oldLine += 1;
      newLine += 1;
    }
  }
  return result;
}

export interface DiffHunkViewerProps {
  readonly prFiles: readonly PullRequestFilePatch[];
  readonly selectedFqn: string | null;
  readonly matchedSourcePaths: readonly string[];
  readonly onStageComment: (draft: DraftCommentInput) => void;
}

interface ActiveSelection {
  readonly file: string;
  readonly startLine: number;
  readonly line: number;
  readonly side: DiffSide;
}

export function DiffHunkViewer(props: DiffHunkViewerProps) {
  const [selection, setSelection] = useState<ActiveSelection | null>(null);
  const [commentBody, setCommentBody] = useState('');

  const matchedSet = new Set(props.matchedSourcePaths.map(normalizeRepoPath));
  const filesToShow =
    matchedSet.size > 0 ? props.prFiles.filter((f) => matchedSet.has(normalizeRepoPath(f.filename))) : props.prFiles;
  const visibleFiles = filesToShow.length > 0 ? filesToShow : props.prFiles;

  if (visibleFiles.length === 0) {
    return (
      <div data-testid="diff-hunk-empty" style={{ fontSize: '13px', color: 'var(--cp-text-muted)' }}>
        No unified diff hunks available for this comparison.
      </div>
    );
  }

  return (
    <div data-testid="diff-hunk-viewer" style={{ display: 'grid', gap: '14px' }}>
      {visibleFiles.map((filePatch) => {
        const lines = buildDisplayLines(filePatch.patch);
        return (
          <div
            key={filePatch.filename}
            style={{
              border: '1px solid var(--cp-border-default)',
              borderRadius: '6px',
              overflow: 'hidden',
            }}
          >
            <div
              className="cp-mono"
              style={{
                padding: '6px 10px',
                background: 'var(--cp-bg-subtle)',
                fontSize: '12px',
                borderBottom: '1px solid var(--cp-border-default)',
              }}
            >
              {filePatch.filename}
            </div>
            <div style={{ fontSize: '12px' }}>
              {lines.map((ln, idx) => {
                if (ln.kind === 'header' || ln.lineNumber === null) {
                  return (
                    <div
                      key={`${filePatch.filename}-h-${idx}`}
                      className="cp-mono"
                      style={{ padding: '4px 8px', background: 'var(--cp-bg-subtle)', color: 'var(--cp-text-muted)' }}
                    >
                      {ln.text}
                    </div>
                  );
                }

                const lineNum = ln.lineNumber;
                const isSelected =
                  selection?.file === filePatch.filename &&
                  selection.side === ln.side &&
                  lineNum >= selection.startLine &&
                  lineNum <= selection.line;

                return (
                  <div
                    key={`${filePatch.filename}-${ln.side}-${lineNum}-${idx}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '2px 6px',
                      background: isSelected ? 'var(--cp-bg-subtle)' : 'transparent',
                    }}
                  >
                    <button
                      type="button"
                      className="cp-gutter-btn"
                      aria-label={`Comment on ${filePatch.filename} line ${lineNum} (${ln.side})`}
                      onClick={(e) => {
                        if (
                          e.shiftKey &&
                          selection &&
                          selection.file === filePatch.filename &&
                          selection.side === ln.side
                        ) {
                          setSelection({
                            file: filePatch.filename,
                            startLine: Math.min(selection.startLine, lineNum),
                            line: Math.max(selection.line, lineNum),
                            side: ln.side,
                          });
                        } else {
                          setSelection({
                            file: filePatch.filename,
                            startLine: lineNum,
                            line: lineNum,
                            side: ln.side,
                          });
                        }
                      }}
                    >
                      +
                    </button>
                    <span className="cp-mono" style={{ minWidth: '32px', color: 'var(--cp-text-muted)' }}>
                      {lineNum}
                    </span>
                    <code className="cp-mono" style={{ whiteSpace: 'pre-wrap' }}>
                      {ln.text}
                    </code>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {selection && (
        <form
          data-testid="diff-inline-composer"
          style={{
            border: '1px solid var(--cp-border-strong)',
            borderRadius: '6px',
            padding: '10px',
            display: 'grid',
            gap: '8px',
          }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!commentBody.trim()) return;
            props.onStageComment({
              file: selection.file,
              line: selection.line,
              side: selection.side,
              ...(selection.startLine < selection.line
                ? { startLine: selection.startLine, startSide: selection.side }
                : {}),
              fqn: props.selectedFqn ?? 'c1',
              body: commentBody,
            });
            setCommentBody('');
            setSelection(null);
          }}
        >
          <div className="cp-mono" style={{ fontSize: '12px' }}>
            {`${selection.file}:${selection.startLine}${selection.startLine < selection.line ? `-${selection.line}` : ''} (${selection.side})`}
          </div>
          <textarea
            aria-label="Diff hunk comment body"
            rows={3}
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            placeholder="Write review comment..."
            style={{ width: '100%', padding: '8px', fontSize: '13px' }}
          />
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="submit" className="cp-btn cp-btn-primary">
              Stage Comment
            </button>
            <button type="button" className="cp-btn" onClick={() => setSelection(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
