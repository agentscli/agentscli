import { useState, type KeyboardEvent } from 'react';
import { useAccessibleTabs } from './use-accessible-tabs';
import {
  FE_CLOSING,
  FE_EMPTY,
  FE_FRAMING,
  FE_NUDGE_AT,
  FE_PASS_THRESHOLD,
  FE_PROBE,
  feStructures,
  type FeFileRow,
  type FeStructureId,
} from './fresh-eyes-data';
import { withCode } from './with-code';
import './fresh-eyes.css';
import { widgetFrame, withResetFocus } from './widget-frame';

/** Interpolate {opens} and the {s} plural suffix into a data template. */
const interp = (template: string, opens: number) =>
  template.replace(/\{opens\}/g, String(opens)).replace(/\{s\}/g, opens === 1 ? '' : 's');

/** Strip backticks for screen-reader announcements. */
const plain = (s: string) => s.replace(/`/g, '');

const isFile = (row: { kind: string }): row is FeFileRow => row.kind === 'file';

const EMPTY_OPENED: Record<FeStructureId, FeFileRow[]> = { layer: [], domain: [] };

// Keep the score at the moment the last piece landed, even after more opens.
function solvedAt(files: FeFileRow[], needed: number) {
  let found = 0;
  const index = files.findIndex((f) => f.piece && ++found === needed);
  return index < 0 ? null : index + 1;
}

export default function FreshEyes() {
  const [tabIdx, setTabIdx] = useState(0);
  const [opened, setOpened] = useState(EMPTY_OPENED);
  const [announce, setAnnounce] = useState('');
  const [rove, setRove] = useState(0);
  const tabs = useAccessibleTabs(feStructures.length, tabIdx, (index) => {
    setTabIdx(index);
    setRove(0);
  });

  const structure = feStructures[tabIdx];
  const tab = structure.id;
  const files = structure.rows.filter(isFile);
  const openedFiles = opened[tab];
  const opens = openedFiles.length;
  const piecesFound = openedFiles.filter((file) => file.piece).length;
  const verdicts = feStructures.map((s) => solvedAt(opened[s.id], s.piecesNeeded));
  const verdict = verdicts[tabIdx];
  const verdictIsPass = (s: (typeof feStructures)[number], v: number) =>
    v <= FE_PASS_THRESHOLD && s.verdictPass !== null;

  const roveIdx = Math.min(rove, files.length - 1);
  const bothDone = verdicts.every((v) => v !== null);
  const isDefault =
    tab === 'layer' && opened.layer.length === 0 && opened.domain.length === 0;

  const reset = () => {
    setTabIdx(0);
    setOpened(EMPTY_OPENED);
    setAnnounce('');
    setRove(0);
  };

  const openFile = (f: FeFileRow) => {
    if (openedFiles.includes(f)) return;
    const nextOpened = [...openedFiles, f];
    setOpened((prev) => ({ ...prev, [tab]: nextOpened }));
    let msg = `${f.path}: ${plain(f.finding)}`;
    const n = solvedAt(nextOpened, structure.piecesNeeded);
    if (verdict === null && n !== null) {
      const template = verdictIsPass(structure, n)
        ? structure.verdictPass!
        : structure.verdictFail;
      msg += ` ${plain(interp(template, n))}`;
    }
    setAnnounce(msg);
  };

  // Roving-tabindex keyboard model for the tree's file rows: one Tab stop,
  // arrows/Home/End move it. Enter/Space open via the native button click.
  const onRowKey = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const moveTo = (target: number) => {
      e.preventDefault();
      setRove(target);
      e.currentTarget.parentElement?.querySelectorAll('button')[target]?.focus();
    };
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        moveTo(Math.min(idx + 1, files.length - 1));
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        moveTo(Math.max(idx - 1, 0));
        break;
      case 'Home':
        moveTo(0);
        break;
      case 'End':
        moveTo(files.length - 1);
        break;
    }
  };

  const showNudge =
    structure.nudge !== null && verdict === null && opens >= FE_NUDGE_AT;
  const showNext = verdict !== null && !bothDone;

  let fileIdx = -1;

  return (
    <div className={widgetFrame('fresh-eyes-root')}>
      {!isDefault && (
        <button
          type="button"
          className="fe-reset"
          onClick={withResetFocus(reset)}
          aria-label="Reset both structures to unopened"
        >
          Reset
        </button>
      )}

      <p className="fe-probe">
        <span className="fe-probe-caret" aria-hidden="true">
          &gt;{' '}
        </span>
        {FE_PROBE}
      </p>
      <p className="fe-framing">{FE_FRAMING}</p>

      <div className="fe-tabs" {...tabs.tabListProps} aria-label="Repo structure">
        {feStructures.map((s, i) => (
          <button
            key={s.id}
            type="button"
            {...tabs.getTabProps(i)}
            className={showNext && i !== tabIdx ? 'fe-tab fe-tab-nudge' : 'fe-tab'}
          >
            {s.tabLabel}
          </button>
        ))}
      </div>

      {/* The tree already supplies a Tab stop inside this panel. */}
      <div className="fe-body" {...tabs.panelProps} tabIndex={undefined}>
        <div className="fe-tree-wrap">
          <div className="fe-meter">
            <span className={opens > FE_PASS_THRESHOLD ? 'fe-meter-opens fe-meter-over' : 'fe-meter-opens'}>
              opens: {opens}
            </span>
            <span className="fe-meter-sep" aria-hidden="true">
              ·
            </span>
            <span>pass ≤ {FE_PASS_THRESHOLD}</span>
            <span className="fe-meter-sep" aria-hidden="true">
              ·
            </span>
            <span>
              answer: {piecesFound}/{structure.piecesNeeded} pieces
            </span>
          </div>
          <div
            className="fe-tree"
            role="group"
            aria-label={`${structure.tabLabel} file tree - arrow keys move, Enter opens`}
          >
            {structure.rows.map((row, i) => {
              if (!isFile(row)) {
                return (
                  <div
                    key={`folder-${i}`}
                    className="fe-folder"
                    style={{ paddingLeft: 10 + row.depth * 16 }}
                  >
                    {row.label}
                  </div>
                );
              }
              fileIdx += 1;
              const idx = fileIdx;
              const isOpen = openedFiles.includes(row);
              return (
                <button
                  key={row.id}
                  type="button"
                  className="fe-file"
                  style={{ paddingLeft: 10 + row.depth * 16 }}
                  tabIndex={idx === roveIdx ? 0 : -1}
                  aria-pressed={isOpen}
                  aria-label={`${row.path}${isOpen ? ' - opened' : ''}`}
                  onClick={() => {
                    setRove(idx);
                    openFile(row);
                  }}
                  onKeyDown={(e) => onRowKey(e, idx)}
                >
                  <span className="fe-file-name">{row.label}</span>
                  <span className="fe-file-mark" aria-hidden="true">
                    {isOpen ? '✓' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="fe-findings">
          <div className="fe-findings-head">findings</div>
          {opens === 0 ? (
            <p className="fe-empty">{FE_EMPTY}</p>
          ) : (
            <ul className="fe-find-list">
              {openedFiles.map((f) => (
                <li
                  key={f.id}
                  className={f.piece ? 'fe-find fe-find-piece' : 'fe-find'}
                >
                  <span className="fe-find-glyph" aria-hidden="true">
                    {f.piece ? '◆' : '·'}
                  </span>
                  <span className="fe-find-path">{f.path}</span>{' '}
                  <span className="fe-find-text">{withCode(f.finding)}</span>
                </li>
              ))}
            </ul>
          )}
          {showNudge && <p className="fe-nudge">{structure.nudge}</p>}
          {verdict !== null && (
            <p
              className={
                verdictIsPass(structure, verdict)
                  ? 'fe-verdict fe-verdict-pass'
                  : 'fe-verdict fe-verdict-fail'
              }
            >
              <span className="fe-verdict-mark">
                {verdictIsPass(structure, verdict) ? '✓ pass' : '✗ fail'}
              </span>{' '}
              {withCode(
                interp(
                  verdictIsPass(structure, verdict)
                    ? structure.verdictPass!
                    : structure.verdictFail,
                  verdict
                )
              )}
            </p>
          )}
          {showNext && <p className="fe-next">{structure.nextPrompt}</p>}
        </div>
      </div>

      {bothDone && (
        <div className="fe-score">
          <div className="fe-score-row">
            {feStructures.map((s, i) => {
              const v = verdicts[i]!;
              const pass = verdictIsPass(s, v);
              return (
                <span
                  key={s.id}
                  className={pass ? 'fe-score-cell fe-score-pass' : 'fe-score-cell fe-score-fail'}
                >
                  <span className="fe-score-name">{s.tabLabel}:</span>{' '}
                  {interp(pass ? s.scorePass! : s.scoreFail, v)}
                </span>
              );
            })}
          </div>
          <p className="fe-score-closing">{FE_CLOSING}</p>
        </div>
      )}

      <div className="fe-sr-only" aria-live="polite">
        {announce}
      </div>
    </div>
  );
}
