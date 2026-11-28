import type { DynamicSpotlightResult, ProjectedCanvasGraph } from '../domain/canvas-projection.js';
import type { ContentSanitizerPort, ViewportTransform } from '../domain/ports.js';
import type { BreadcrumbViewportStack, C4Tier } from '../domain/value-objects.js';

export interface StudioCanvasProps {
  readonly graph: ProjectedCanvasGraph | null;
  readonly navigation: BreadcrumbViewportStack;
  readonly selectedFqn: string | null;
  readonly hydratedFromBundle: boolean;
  readonly spotlight: DynamicSpotlightResult | null;
  readonly sanitizer: ContentSanitizerPort;
  readonly onSelectNode: (fqn: string) => void;
  readonly onDrillDown: (fqn: string, label: string, tier: C4Tier, viewport: ViewportTransform) => void;
  readonly onPopBreadcrumb: (index: number) => void;
}

export function StudioCanvas(props: StudioCanvasProps) {
  const frames = props.navigation.frames();

  return (
    <main aria-label="C1 to C3 Architecture Canvas" className="cp-canvas-region">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '12px',
          gap: '12px',
        }}
      >
        <nav aria-label="C4 Breadcrumb Navigation" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {frames.map((frame, index) => (
            <span key={`${frame.fqn}-${index}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              {index > 0 && <span aria-hidden="true">&gt;</span>}
              <button
                type="button"
                className="cp-btn cp-mono"
                onClick={() => props.onPopBreadcrumb(index)}
                aria-current={index === frames.length - 1 ? 'location' : undefined}
              >
                {frame.label}
              </button>
            </span>
          ))}
        </nav>

        {props.hydratedFromBundle && (
          <span className="cp-mono" data-testid="bundle-hydration-pill" style={{ fontSize: '12px' }}>
            Hydrated from CI bundle · verifying live refs...
          </span>
        )}
      </div>

      <div
        data-testid="likec4-view"
        style={{
          position: 'relative',
          minHeight: '480px',
          border: '1px solid var(--cp-border-default)',
          borderRadius: '8px',
          background: 'var(--cp-bg-surface)',
          padding: '16px',
          overflow: 'auto',
        }}
      >
        {props.graph && (
          <div style={{ position: 'relative', width: '900px', height: '560px' }}>
            <svg
              aria-label="Interactive C4 Architecture Diagram"
              viewBox="0 0 900 560"
              style={{ position: 'absolute', inset: 0, width: '900px', height: '560px', pointerEvents: 'none' }}
            >
              <title>Interactive C4 Architecture Diagram</title>
              <rect data-cp-backdrop="true" width="100%" height="100%" fill="var(--cp-bg-canvas)" />
              {props.graph.edges.map((edge) => {
                const src = props.graph?.nodes.find((n) => n.fqn === edge.source);
                const tgt = props.graph?.nodes.find((n) => n.fqn === edge.target);
                if (!src || !tgt) return null;
                const spotOpacity = props.spotlight?.edgeOpacities.get(edge.id);
                const opacity = spotOpacity ?? edge.opacity;
                const isDim = spotOpacity === 0.2;
                return (
                  <g
                    key={edge.id}
                    data-edge-id={edge.id}
                    className={isDim ? 'cp-spotlight-dim' : 'cp-spotlight-active'}
                    style={{ opacity }}
                  >
                    <line
                      x1={src.geometry.center().x}
                      y1={src.geometry.center().y}
                      x2={tgt.geometry.center().x}
                      y2={tgt.geometry.center().y}
                      stroke="var(--cp-border-strong)"
                      strokeWidth={2}
                      strokeDasharray={edge.status === 'removed' ? '6 4' : undefined}
                    />
                    <text
                      x={(src.geometry.center().x + tgt.geometry.center().x) / 2}
                      y={(src.geometry.center().y + tgt.geometry.center().y) / 2 - 6}
                      fontSize="12"
                      fill="var(--cp-text-secondary)"
                    >
                      {`${edge.badge ? `${edge.badge} ` : ''}${edge.title}`}
                    </text>
                  </g>
                );
              })}
            </svg>

            {props.graph.nodes.map((node) => {
              const spotOpacity = props.spotlight?.nodeOpacities.get(node.fqn);
              const opacity = spotOpacity ?? node.opacity;
              const isDim = spotOpacity === 0.2;
              const isSelected = props.selectedFqn === node.fqn;
              const safeTitle = props.sanitizer.sanitizeMarkdown(node.title);
              const tokenKey = node.status === 'unchanged' ? 'neighbor' : node.status;

              return (
                <button
                  key={node.fqn}
                  type="button"
                  data-node-fqn={node.fqn}
                  className={isDim ? 'cp-spotlight-dim' : 'cp-spotlight-active'}
                  aria-label={`${node.title} (${node.status})`}
                  onClick={() => props.onSelectNode(node.fqn)}
                  onDoubleClick={() => {
                    const nextTier: C4Tier = node.kind === 'system' ? 'C2' : 'C3';
                    props.onDrillDown(node.fqn, node.title, nextTier, {
                      x: node.geometry.x,
                      y: node.geometry.y,
                      zoom: 1.5,
                    });
                  }}
                  style={{
                    position: 'absolute',
                    left: `${node.geometry.x}px`,
                    top: `${node.geometry.y}px`,
                    width: `${node.geometry.width}px`,
                    height: `${node.geometry.height}px`,
                    opacity,
                    cursor: 'pointer',
                    borderRadius: '8px',
                    padding: '8px 10px',
                    textAlign: 'left',
                    background: `var(--cp-diff-${tokenKey}-fill)`,
                    border: `${isSelected ? 3 : 2}px ${node.status === 'removed' ? 'dashed' : 'solid'} ${
                      isSelected ? 'var(--cp-accent-primary)' : `var(--cp-diff-${tokenKey}-stroke)`
                    }`,
                    color: `var(--cp-diff-${tokenKey}-text)`,
                  }}
                >
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: 600,
                      textDecoration: node.status === 'removed' ? 'line-through' : undefined,
                    }}
                    // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized via ContentSanitizerPort
                    dangerouslySetInnerHTML={{ __html: node.badge ? `[${node.badge}] ${safeTitle}` : safeTitle }}
                  />
                  <div className="cp-mono" style={{ fontSize: '11px', color: 'var(--cp-text-muted)' }}>
                    {node.previousFqn ? `${node.previousFqn} → ${node.fqn}` : node.fqn}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div
          aria-label="Diff Visual Legend"
          style={{
            display: 'flex',
            gap: '12px',
            marginTop: '12px',
            fontSize: '12px',
            color: 'var(--cp-text-muted)',
          }}
        >
          <span>+ Added</span>
          <span>- Removed</span>
          <span>~ Modified</span>
          <span>→ Renamed</span>
        </div>
      </div>
    </main>
  );
}
