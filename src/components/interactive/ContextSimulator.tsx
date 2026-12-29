import { useState } from 'react';
import type { SimSegment } from './context-sim-types';
import {
  AUTO_COMPACT_AT,
  SIM_CATEGORY_LABEL,
  WINDOW_TOKENS,
  simSteps,
} from './context-sim-data';
import { withCode } from './with-code';
import './context-simulator.css';
import { widgetFrame } from './widget-frame';

// The walkthrough never changes. Build it once in order, keeping the same
// segment objects in the bar and the legend so either can drive selection.
function buildSnapshots() {
  let segments: SimSegment[] = [];
  return simSteps.map(({ compact, add }) => {
    if (compact) {
      segments = segments.filter((s) => compact.keepIds.includes(s.id)).concat(compact.add);
    }
    if (add) segments = segments.concat(add);
    const total = segments.reduce((sum, s) => sum + s.tokens, 0);
    const legend = Object.entries(SIM_CATEGORY_LABEL)
      .map(([cat, label]) => ({ cat, label, items: segments.filter((s) => s.category === cat) }))
      .filter(({ items }) => items.length > 0);
    return { segments, total, legend };
  });
}

const snapshots = buildSnapshots();

export default function ContextSimulator() {
  const [stepIdx, setStepIdx] = useState(0);
  const [selected, setSelected] = useState<SimSegment | null>(null);
  const step = simSteps[stepIdx];
  const { segments, total, legend } = snapshots[stepIdx];
  const pct = Math.round((total / WINDOW_TOKENS) * 100);
  const overThreshold = total >= AUTO_COMPACT_AT;

  const goTo = (idx: number) => {
    if (idx === stepIdx || !simSteps[idx]) return;
    setStepIdx(idx);
    setSelected(null);
  };

  // Repeated taps cycle through segments in the category. A single segment
  // toggles, just as it does in the bar.
  const selectCategory = (items: SimSegment[]) => {
    const index = selected ? items.indexOf(selected) : -1;
    setSelected(items.length === 1 && index === 0 ? null : items[(index + 1) % items.length]);
  };

  return (
    <div className={widgetFrame('cxs-root')}>
      <div className="cxs-header">
        <div className="cxs-step-meta">
          <span className="cxs-step-count">
            Step {stepIdx + 1} / {simSteps.length}
          </span>
          <span className="cxs-step-title">{step.title}</span>
        </div>
        <div className="cxs-controls">
          <button
            className="cxs-btn"
            onClick={() => goTo(0)}
            aria-disabled={stepIdx === 0}
          >
            Reset
          </button>
          <button
            className="cxs-btn"
            onClick={() => goTo(stepIdx - 1)}
            aria-disabled={stepIdx === 0}
          >
            ← Back
          </button>
          <button
            className="cxs-btn cxs-btn-primary"
            onClick={() => goTo(stepIdx + 1)}
            aria-disabled={stepIdx === simSteps.length - 1}
          >
            Next →
          </button>
        </div>
      </div>

      <p className="cxs-seg-detail-hint">
        Illustrative simulation: window size, token counts, and compaction threshold are assumptions, not measurements of your session.
      </p>

      <div className="cxs-gauge-row">
        <span className={overThreshold ? 'cxs-gauge cxs-gauge-hot' : 'cxs-gauge'}>
          {total}k / {WINDOW_TOKENS}k tokens ({pct}%)
        </span>
        {overThreshold && (
          <span className="cxs-gauge-warning">past the simulated threshold</span>
        )}
      </div>

      <div
        className="cxs-bar-wrap"
        role="group"
        aria-label={`Context window: ${total}k of ${WINDOW_TOKENS}k tokens used (${pct}%)`}
      >
        <div className="cxs-bar">
          {segments.map((seg) => (
            <button
              key={seg.id}
              className={
                selected === seg
                  ? `cxs-seg cxs-seg-${seg.category} cxs-seg-selected`
                  : `cxs-seg cxs-seg-${seg.category}`
              }
              style={{ width: `${(seg.tokens / WINDOW_TOKENS) * 100}%` }}
              title={`${seg.label} - ${seg.tokens}k`}
              aria-label={`${seg.label}, ${seg.tokens}k tokens`}
              onClick={() =>
                setSelected(selected === seg ? null : seg)
              }
            />
          ))}
        </div>
        <div
          className="cxs-threshold"
          style={{ left: `${(AUTO_COMPACT_AT / WINDOW_TOKENS) * 100}%` }}
        />
        <span
          className="cxs-threshold-label"
          style={{ left: `${(AUTO_COMPACT_AT / WINDOW_TOKENS) * 100}%` }}
        >
          simulated threshold {Math.round((AUTO_COMPACT_AT / WINDOW_TOKENS) * 100)}%
        </span>
      </div>

      <div className="cxs-legend">
        {legend.map(({ cat, label, items }) => {
          const count = items.length;
          return (
            <button
              key={cat}
              type="button"
              className="cxs-legend-item"
              aria-pressed={selected?.category === cat}
              aria-label={
                count > 1
                  ? `${label}, ${count} segments, tap to cycle through them`
                  : `${label} segment`
              }
              onClick={() => selectCategory(items)}
            >
              <span className={`cxs-swatch cxs-seg-${cat}`} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      <div className="cxs-seg-detail" aria-live="polite">
        {selected ? (
          <>
            <strong>{selected.label}</strong> · {selected.tokens}k tokens
            {selected.note ? <> - {withCode(selected.note)}</> : null}
          </>
        ) : (
          <span className="cxs-seg-detail-hint">
            Click any segment of the bar - or a legend chip below - to see what it is.
          </span>
        )}
      </div>

      <div className="cxs-narration" aria-live="polite">
        <p>{withCode(step.narration)}</p>
        {step.callout && <div className="cxs-callout">{withCode(step.callout)}</div>}
        {step.subagent && (
          <div className="cxs-subagent">
            <div className="cxs-subagent-title">
              {step.subagent.label} - its own separate window
            </div>
            <div className="cxs-subagent-bar">
              <span
                className="cxs-subagent-fill"
                style={{
                  width: `${(step.subagent.tokens / WINDOW_TOKENS) * 100}%`,
                }}
              />
            </div>
            <div className="cxs-subagent-note">
              {step.subagent.tokens}k of raw logs stay here · only the{' '}
              {step.subagent.returns}k report returns to your window
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
