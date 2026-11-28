import type React from 'react';
import type { PanelTabId } from '../domain/ports.js';

export interface PanelHostProps {
  readonly activeTab: PanelTabId;
  readonly isOpen: boolean;
  readonly stagedCount: number;
  readonly onTabChange: (tab: PanelTabId) => void;
  readonly onToggleOpen: () => void;
  readonly children: React.ReactNode;
}

export function PanelHost(props: PanelHostProps) {
  if (!props.isOpen) {
    return (
      <aside aria-label="Architecture Inspector and PR Review" style={{ padding: '8px' }}>
        <button type="button" className="cp-btn" onClick={props.onToggleOpen}>
          Open Panel
        </button>
      </aside>
    );
  }

  const tabs: readonly { readonly id: PanelTabId; readonly label: string }[] = [
    { id: 'inspector', label: 'Inspector' },
    { id: 'diff-hunks', label: 'C3 Diff Hunks' },
    { id: 'review-tray', label: `Review Tray (${props.stagedCount})` },
  ];

  return (
    <aside aria-label="Architecture Inspector and PR Review" className="cp-panel-host">
      <div
        role="tablist"
        aria-label="Studio Side Panel Tabs"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--cp-border-default)',
          padding: '8px',
          gap: '4px',
        }}
      >
        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={props.activeTab === tab.id}
              className="cp-btn"
              onClick={() => props.onTabChange(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button type="button" className="cp-btn" aria-label="Collapse panel" onClick={props.onToggleOpen}>
          ×
        </button>
      </div>

      <div role="tabpanel" style={{ flex: 1, overflow: 'auto', padding: '14px' }}>
        {props.children}
      </div>
    </aside>
  );
}
