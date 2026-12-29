import React, { useEffect, useReducer, useRef, useState } from 'react';
import type { ExplorerNode } from './config-explorer-types';
import { configExplorerTools } from './config-explorer-data';
import { withCode } from './with-code';
import './config-explorer.css';
import { widgetFrame } from './widget-frame';
import { useAccessibleTabs } from './use-accessible-tabs';
import { useSyncedToolIndex } from './use-synced-tool';

const BADGE_HINT: Record<string, string> = {
  committed: 'Tracked in git - shared with your whole team.',
  gitignored: 'Excluded from git - stays on your machine only.',
  'auto-generated': "Written by the tool itself - don't hand-edit.",
};

// Long path labels wrap at slashes rather than mid-token.
function breakAtSlashes(label: string): React.ReactNode {
  const parts = label.split(/(?<=\/)/);
  if (parts.length === 1) return label;
  return parts.map((part, i) => (
    <React.Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </React.Fragment>
  ));
}

interface FlatNode {
  node: ExplorerNode;
  parentIds: string[];
}

function flattenScope(nodes: ExplorerNode[], parentIds: string[] = []): FlatNode[] {
  return nodes.flatMap((node) => [
    { node, parentIds },
    ...(node.children ? flattenScope(node.children, [...parentIds, node.id]) : []),
  ]);
}

// Each tree is static. Reuse its rows for rendering, deep links and selection.
const tools = configExplorerTools.map(({ slug, label, scopes }) => {
  const rows = scopes.map((s) => ({ label: s.label, rows: flattenScope(s.nodes) }));
  const nodes = new Map(rows.flatMap((s) => s.rows.map(({ node }) => [node.id, node] as const)));
  return { slug, label, scopes: rows, nodes };
});

interface TabState {
  selectedId: string | null;
  collapsed: Set<string>;
}

function updateTab(states: TabState[], { index, ...patch }: Partial<TabState> & { index: number }) {
  return states.map((state, i) => i === index ? { ...state, ...patch } : state);
}

// A fragment for a different tool must scroll the client:visible island into
// view. Remove the temporary targets after hydration without rerendering the tree.
function DeepLinkTargets({ toolIdx }: { toolIdx: number }) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  if (hydrated) return null;
  return (
    <div
      aria-hidden="true"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}
    >
      {tools.map((t, i) => i === toolIdx ? null : Array.from(t.nodes.keys(), (id) => (
        <span key={`${t.slug}-${id}`} id={`cx-${t.slug}-${id}`} />
      )))}
    </div>
  );
}

export default function ConfigExplorer({ initialTool }: { initialTool?: string }) {
  const [toolIdx, setSyncedToolIdx] = useSyncedToolIndex(tools, initialTool);
  // One source of truth for each tool, including switches from Starlight.
  const [states, update] = useReducer(updateTab, tools, (items) =>
    items.map(() => ({ selectedId: null, collapsed: new Set<string>() }))
  );
  const { selectedId, collapsed } = states[toolIdx];
  const tool = tools[toolIdx];
  const selected = selectedId ? tool.nodes.get(selectedId) : undefined;

  // Clear a stale hash on external switches only. Local choices and incoming
  // deep links already control the URL.
  const shownToolRef = useRef(toolIdx);
  const switchTool = (i: number) => {
    shownToolRef.current = i;
    setSyncedToolIdx(i);
  };
  const tabs = useAccessibleTabs(tools.length, toolIdx, switchTool);

  useEffect(() => {
    if (shownToolRef.current === toolIdx) return;
    shownToolRef.current = toolIdx;
    if (window.location.hash.startsWith('#cx-')) {
      const url = new URL(window.location.href);
      url.hash = '';
      history.replaceState(null, '', url);
    }
  }, [toolIdx]);

  // Deep link: #cx-<toolslug>-<nodeid> selects the node. Re-applied on
  // hashchange so links into the explorer work after bfcache restores too.
  useEffect(() => {
    const apply = () => {
      if (!window.location.hash.startsWith('#cx-')) return;
      const hash = window.location.hash.slice(4);
      for (let i = 0; i < tools.length; i++) {
        if (!hash.startsWith(tools[i].slug + '-')) continue;
        const nodeId = hash.slice(tools[i].slug.length + 1);
        if (tools[i].nodes.has(nodeId)) {
          shownToolRef.current = i;
          setSyncedToolIdx(i);
          update({ index: i, selectedId: nodeId });
          requestAnimationFrame(() => {
            document
              .getElementById(`cx-${tools[i].slug}-${nodeId}`)
              ?.scrollIntoView({ block: 'nearest' });
          });
          return;
        }
      }
    };
    apply();
    window.addEventListener('hashchange', apply);
    window.addEventListener('pageshow', apply);
    return () => {
      window.removeEventListener('hashchange', apply);
      window.removeEventListener('pageshow', apply);
    };
  }, [setSyncedToolIdx]);

  const selectNode = (node: ExplorerNode) => {
    const next = selectedId === node.id ? null : node.id;
    update({ index: toolIdx, selectedId: next });
    const url = new URL(window.location.href);
    url.hash = next ? `cx-${tool.slug}-${next}` : '';
    history.replaceState(null, '', url);
  };

  const toggleFolder = (id: string) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    update({ index: toolIdx, collapsed: next });
  };

  return (
    <div className={widgetFrame('cx-root')}>
      <DeepLinkTargets toolIdx={toolIdx} />
      <div className="cx-tabs" {...tabs.tabListProps} aria-label="Tool">
        {tools.map((t, i) => (
          <button
            key={t.slug}
            {...tabs.getTabProps(i)}
            className={i === toolIdx ? 'cx-tab cx-tab-active' : 'cx-tab'}
            onClick={() => switchTool(i)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="cx-legend">
        <span className="cx-badge cx-badge-committed">committed</span>
        <span className="cx-legend-text">in git, shared with your team</span>
        <span className="cx-badge cx-badge-gitignored">gitignored</span>
        <span className="cx-legend-text">local only, never shared</span>
        <span className="cx-badge cx-badge-auto-generated">auto-generated</span>
        <span className="cx-legend-text">written by the tool; do not hand-edit</span>
      </div>

      <div className="cx-body" {...tabs.panelProps}>
        <div className="cx-tree" role="group" aria-label={`${tool.label} config files`}>
          {tool.scopes.map((scope) => (
            <div key={scope.label} className="cx-scope">
              <div className="cx-scope-label">{scope.label}</div>
              {scope.rows
                .filter((f) => !f.parentIds.some((p) => collapsed.has(p)))
                .map((f) => {
                  const { node, parentIds } = f;
                  const isFolder = node.type === 'folder';
                  const isCollapsed = collapsed.has(node.id);
                  const isSelected = selectedId === node.id;
                  return (
                    <div
                      key={node.id}
                      id={`cx-${tool.slug}-${node.id}`}
                      className={isSelected ? 'cx-row cx-row-selected' : 'cx-row'}
                      style={{ paddingLeft: 10 + parentIds.length * 18 }}
                    >
                      {isFolder ? (
                        <button
                          className="cx-caret"
                          aria-label={isCollapsed ? `Expand ${node.label}` : `Collapse ${node.label}`}
                          aria-expanded={!isCollapsed}
                          onClick={() => toggleFolder(node.id)}
                        >
                          {isCollapsed ? '▸' : '▾'}
                        </button>
                      ) : (
                        <span className="cx-caret cx-caret-empty" aria-hidden="true" />
                      )}
                      <button
                        className="cx-row-main"
                        aria-current={isSelected || undefined}
                        onClick={() => selectNode(node)}
                      >
                        <span className={isFolder ? 'cx-label cx-label-folder' : 'cx-label'}>
                          {breakAtSlashes(node.label)}
                        </span>
                        {node.badge && (
                          <span
                            className={`cx-badge cx-badge-${node.badge}`}
                            title={BADGE_HINT[node.badge]}
                            aria-label={`${node.badge}: ${BADGE_HINT[node.badge]}`}
                          >
                            {node.badge}
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })}
            </div>
          ))}
        </div>

        <div className="cx-detail" key={`${tool.slug}:${selectedId}`}>
          {selected ? (
            <DetailPanel node={selected} />
          ) : (
            <div className="cx-detail-empty">
              <div className="cx-detail-empty-title">Select a file or folder</div>
              <p>
                Every entry shows what the file does, when {tool.label} reads it, whether it
                belongs in git, and a working example.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailPanel({ node }: { node: ExplorerNode }) {
  return (
    <div>
      <div className="cx-detail-header">
        <span className="cx-detail-title">{node.label}</span>
        {node.badge && (
          <span
            className={`cx-badge cx-badge-${node.badge}`}
            title={BADGE_HINT[node.badge]}
            aria-label={`${node.badge}: ${BADGE_HINT[node.badge]}`}
          >
            {node.badge}
          </span>
        )}
      </div>
      <p className="cx-detail-oneliner">{withCode(node.oneLiner)}</p>
      {node.when && (
        <div className="cx-detail-when">
          <span className="cx-detail-when-label">When it loads</span>
          <span>{withCode(node.when)}</span>
        </div>
      )}
      <p className="cx-detail-desc">{withCode(node.description)}</p>
      {node.tips && node.tips.length > 0 && (
        <ul className="cx-tips">
          {node.tips.map((tip, i) => (
            <li key={i}>{withCode(tip)}</li>
          ))}
        </ul>
      )}
      {node.example && (
        <div className="cx-example">
          <div className="cx-example-header">{node.exampleTitle ?? node.label}</div>
          {node.exampleIntro && <p className="cx-example-intro">{withCode(node.exampleIntro)}</p>}
          <pre className="cx-example-code">
            <code>{node.example}</code>
          </pre>
        </div>
      )}
      {node.chapter && (
        <a className="cx-chapter-link" href={node.chapter.href}>
          {node.chapter.label} →
        </a>
      )}
    </div>
  );
}
