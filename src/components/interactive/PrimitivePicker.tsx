import { useState } from 'react';
import {
  primitiveEntries,
  problemClusters,
  type PrimitiveEntry,
} from './primitive-picker-data';
import { withCode } from './with-code';
import './primitive-picker.css';
import { widgetFrame } from './widget-frame';

const entries = new Map(primitiveEntries.map((entry) => [entry.id, entry]));
const clusters = problemClusters.map((cluster) => ({
  ...cluster,
  entries: cluster.entryIds.map((id) => entries.get(id)).filter((entry) => entry !== undefined),
}));

interface Step {
  cluster?: (typeof clusters)[number];
  selected?: PrimitiveEntry;
  returnTo?: string;
}

export default function PrimitivePicker() {
  // Each keyed step mounts its own focus target. Leave focus alone on first load.
  const [{ cluster, selected, returnTo }, setStep] = useState<Step>({});

  return (
    <div className={widgetFrame('ppk-root')}>
      {/* Screen-reader step announcement; focus moves too, but this is belt-and-braces. */}
      <span className="ppk-sr-live" aria-live="polite">
        {cluster
          ? `Step 2 of 2: ${cluster.label}. ${cluster.entries.length} problems.`
          : 'Step 1 of 2: pick the kind of problem.'}
      </span>

      {!cluster ? (
        <div className="ppk-step" key="step1">
          <div className="ppk-label">Where’s it going wrong?</div>
          <div
            className="ppk-grid ppk-clusters"
            role="group"
            aria-label="Pick the kind of problem"
          >
            {clusters.map((c) => (
              <button
                key={c.id}
                autoFocus={returnTo === c.id}
                className="ppk-cluster"
                onClick={() => setStep({ cluster: c })}
              >
                <span className="ppk-cluster-label">{c.label}</span>
                <span className="ppk-cluster-hint">{c.hint}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="ppk-step" key="step2">
          <div className="ppk-crumbs">
            <button
              className="ppk-back"
              onClick={() => setStep({ returnTo: cluster.id })}
              aria-label="Back to problem types"
            >
              ← Back
            </button>
            <span className="ppk-crumb">{cluster.label}</span>
          </div>
          <div className="ppk-grid" role="group" aria-label={cluster.label}>
            {cluster.entries.map((entry, i) => (
              <button
                key={entry.id}
                autoFocus={i === 0}
                className="ppk-option"
                aria-pressed={entry === selected}
                onClick={() => setStep({ cluster, selected: entry === selected ? undefined : entry })}
              >
                {entry.statement}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="ppk-answer" aria-live="polite">
        {selected ? (
          <>
            <div className="ppk-answer-header">
              <span className="ppk-answer-label">You want</span>
              <a className="ppk-primitive" href={selected.href}>
                {selected.primitive} →
              </a>
              {selected.cost && (
                <span className="ppk-cost">{selected.cost}</span>
              )}
            </div>
            <p className="ppk-why">{withCode(selected.why)}</p>
            <p className="ppk-not">
              <span className="ppk-not-label">Not:</span>{' '}
              {withCode(selected.notThis)}
            </p>
          </>
        ) : (
          <p className="ppk-hint">
            {cluster
              ? 'Pick the sentence that stings - it routes to the primitive built for it, and says what not to reach for.'
              : 'Say the problem, get the primitive. Pick the complaint that sounds like yours.'}
          </p>
        )}
      </div>
    </div>
  );
}
