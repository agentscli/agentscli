import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { withCode } from './with-code';
import './terminal-replay.css';
import { widgetFrame } from './widget-frame';

/**
 * TerminalReplay - the script-driven-terminal engine, not a widget itself.
 *
 * A scene is a `TrScript`: a scripted CLI session that auto-plays in a fake
 * terminal (typed user prompts, agent/tool lines) beside a live state panel
 * (labelled blocks + a running annotation, plus an optional capacity meter -
 * in the panel or as a full-width top strip with a legend). Block values and
 * the meter are optional: scenes that aren't about filling a window can show
 * unnumbered state. The script can pause at one decision point and branch on
 * the reader's choice, each branch ending in a toned verdict with replay
 * chips.
 *
 * Once playback pauses, the transcript becomes inspectable: hovering (or
 * tapping, or focusing) a terminal line highlights the state blocks its beat
 * produced and recalls that beat's annotation; hovering a block highlights
 * the lines that caused it. The line↔block mapping is derived from the
 * script's beat structure - scenes get inspection for free.
 *
 * To add a new scene: write a `<scene>-data.ts` exporting a TrScript, plus a
 * thin named wrapper component that renders <TerminalReplay script={...} />
 * (the wrapper is what lessons import and WIDGETS.md registers). No new
 * interaction code. First scene: SessionXray.tsx / session-xray-data.ts.
 */

/**
 * Color slot. 'a' - 'f' are built into terminal-replay.css; any other name
 * needs an entry in the script's `slotColors`.
 */
export type TrSlot = string;

export interface TrBlock {
  id: string;
  /** color slot, see .tr-slot-* in terminal-replay.css / script slotColors */
  slot: TrSlot;
  label: string;
  /**
   * in the script's unit (e.g. thousands of tokens); omit for blocks whose
   * size isn't the point - they show no number and don't feed the meter
   */
  value?: number;
}

export interface TrLine {
  /** user lines type char-by-char; the rest appear line-by-line */
  kind: 'user' | 'agent' | 'tool' | 'sys' | 'warn';
  text: string;
}

export interface TrPanelOp {
  add?: TrBlock[];
  /** keep only these block ids (a reset), applied before `add` */
  clearExcept?: string[];
  /** annotation shown under the panel */
  note?: string;
}

export interface TrBeat {
  lines: TrLine[];
  panel?: TrPanelOp;
  /** extra pause after the beat, ms */
  holdMs?: number;
}

export interface TrChoice {
  id: string;
  /** decision-bar button label */
  button: string;
  /** replay-chip label once another branch has run */
  replay: string;
  beats: TrBeat[];
  verdict: string;
  verdictTone: 'good' | 'bad';
}

export interface TrScript {
  /** intro paragraph above the stage; `backticks` render as code */
  lead: string;
  /** terminal title-bar text */
  termTitle: string;
  /** state-panel heading */
  panelTitle: string;
  /**
   * meter capacity, in `unit`; omit for scenes that aren't about filling
   * something up - no meter or running total renders at all
   */
  capacity?: number;
  /** unit suffix for totals, e.g. 'k' */
  unit?: string;
  /**
   * legend names per color slot - segment tooltips, plus the legend row when
   * the meter sits on top
   */
  slots?: Record<TrSlot, string>;
  /**
   * scene-defined colors for slots beyond the built-in a - f; a bare string is
   * used in both themes
   */
  slotColors?: Record<TrSlot, string | { light: string; dark: string }>;
  /**
   * where the capacity meter lives: inside the state panel (default) or as a
   * full-width strip above the stage with a legend row
   */
  meter?: 'panel' | 'top';
  intro: TrBeat[];
  decisionPrompt: string;
  choices: TrChoice[];
  footnote?: string;
}

const TYPE_MS = 18;
const LINE_MS = 420;
const PANEL_MS = 300;
const AFTER_TYPE_MS = 380;
const AUTOSTART_MS = 700;

type LineEvent = { t: 'type' | 'line'; line: TrLine; beat: number };

type TrEvent =
  | LineEvent
  | { t: 'panel'; op: TrPanelOp; beat: number }
  | { t: 'hold'; ms: number };

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function flatten(beats: TrBeat[], beatOffset: number): TrEvent[] {
  const out: TrEvent[] = [];
  beats.forEach((beat, i) => {
    const b = beatOffset + i;
    for (const line of beat.lines) {
      out.push({ t: line.kind === 'user' ? 'type' : 'line', line, beat: b });
    }
    if (beat.panel) out.push({ t: 'panel', op: beat.panel, beat: b });
    if (beat.holdMs) out.push({ t: 'hold', ms: beat.holdMs });
  });
  return out;
}

const LINE_PREFIX: Record<TrLine['kind'], string> = {
  user: '❯ ',
  agent: '',
  tool: '• ',
  sys: '',
  warn: '⚠ ',
};

// Keep each keystroke local to the prompt. The rest of the scene only
// updates when the player advances to another event.
function TypedPrompt({ text, running, onDone }: {
  text: string;
  running: boolean;
  onDone: () => void;
}) {
  const [chars, setChars] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = chars < text.length
      ? setTimeout(() => setChars(chars + 1), TYPE_MS)
      : setTimeout(onDone, AFTER_TYPE_MS);
    return () => clearTimeout(timer);
  }, [running, text, chars, onDone]);

  return <>{text.slice(0, chars)}<span className="tr-caret">▌</span></>;
}

export default function TerminalReplay({ script }: { script: TrScript }) {
  const introEvents = useMemo(() => flatten(script.intro, 0), [script]);
  // Replay can restart at event zero while its first prompt is still typing.
  // Give every run a fresh key so both the prompt and its timer reset.
  const [{ choice: chosen, queue, run }, setPlayback] = useState<{
    choice?: TrChoice;
    queue: TrEvent[];
    run: number;
  }>({ queue: introEvents, run: 0 });
  // Before autoplay starts, preview the first event without starting its timer.
  const [position, setPosition] = useState<number | null>(null);
  const qi = position ?? 0;
  const current = queue[qi];
  const canInspect = !current;
  const running = position !== null && !canInspect;
  const deciding = canInspect && !chosen && script.choices.length > 0;

  // Inspect mode: hover is transient, a click/tap pins. Beat index or null.
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);

  const termRef = useRef<HTMLDivElement>(null);
  const blocksRef = useRef<HTMLUListElement>(null);
  // Roving-tabindex pointers: which inspectable line / block currently holds
  // the group's single Tab stop. null before inspect mode begins.
  const [roveLine, setRoveLine] = useState<number | null>(null);
  const [roveBlock, setRoveBlock] = useState<number | null>(null);
  const lineRefs = useRef(new Map<number, HTMLDivElement>());
  const blockRefs = useRef(new Map<number, HTMLLIElement>());
  // Move focus after a user action, never on initial autoplay.
  const focusResult = useRef(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const decisionPromptId = `${uid}-decision`;

  // Autostart on hydration - with client:visible that means first scroll
  // into view. Reduced motion skips playback and lands on the decision.
  useEffect(() => {
    if (prefersReducedMotion()) {
      setPosition(introEvents.length);
      return;
    }
    const timer = setTimeout(() => setPosition(0), AUTOSTART_MS);
    return () => clearTimeout(timer);
  }, [introEvents]);

  useEffect(() => {
    if (!running || current.t === 'type') return;
    const wait = current.t === 'hold' ? current.ms : current.t === 'panel' ? PANEL_MS : LINE_MS;
    const timer = setTimeout(() => setPosition(qi + 1), wait);
    return () => clearTimeout(timer);
  }, [running, current, qi, run]);

  // Reconstruct the transcript and panel together up to the playhead.
  const { lines, blocks, note, beatNotes, inspectable } = useMemo(() => {
    const lines: LineEvent[] = [];
    let acc: (TrBlock & { beat: number })[] = [];
    let n = '';
    const notes = new Map<number, string>();
    const insp = new Set<number>();
    const last = Math.min(qi, queue.length - 1);
    for (let i = 0; i <= last; i++) {
      const ev = queue[i];
      if (ev.t === 'line' || ev.t === 'type') lines.push(ev);
      if (ev.t !== 'panel') continue;
      insp.add(ev.beat);
      if (ev.op.clearExcept) acc = acc.filter((b) => ev.op.clearExcept!.includes(b.id));
      if (ev.op.add) acc = [...acc, ...ev.op.add.map((b) => ({ ...b, beat: ev.beat }))];
      if (ev.op.note) {
        n = ev.op.note;
        notes.set(ev.beat, ev.op.note);
      }
    }
    return { lines, blocks: acc, note: n, beatNotes: notes, inspectable: insp };
  }, [queue, qi]);

  const total = blocks.reduce((sum, b) => sum + (b.value ?? 0), 0);
  // Meter segments in slot first-appearance order (valueless blocks don't feed it).
  const slotTotals: { slot: TrSlot; value: number }[] = [];
  for (const b of blocks) {
    if (!b.value) continue;
    const hit = slotTotals.find((s) => s.slot === b.slot);
    if (hit) hit.value += b.value;
    else slotTotals.push({ slot: b.slot, value: b.value });
  }

  // Built-in slots color via .tr-slot-a…f; scene-defined ones via CSS vars.
  const slotProps = (slot: TrSlot) => {
    const c = script.slotColors?.[slot];
    if (!c) return { cls: `tr-slot-${slot}`, style: undefined };
    const light = typeof c === 'string' ? c : c.light;
    const dark = typeof c === 'string' ? c : c.dark;
    return {
      cls: 'tr-slot-custom',
      style: { '--tr-slot': light, '--tr-slot-dark': dark } as React.CSSProperties,
    };
  };

  // Follow prompts when they wrap onto a new row, without reading layout
  // after each character. Stop observing as soon as typing ends.
  const typing = current?.t === 'type';
  useEffect(() => {
    const el = termRef.current;
    if (!el) return;
    const follow = () => { el.scrollTop = el.scrollHeight; };
    if (typing && el.lastElementChild) {
      const observer = new ResizeObserver(follow);
      observer.observe(el.lastElementChild);
      return () => observer.disconnect();
    }
    follow();
  }, [lines.length, typing, canInspect, run]);

  useEffect(() => {
    if (canInspect && focusResult.current) {
      focusResult.current = false;
      resultRef.current?.focus();
    }
  }, [canInspect, run]);

  const inspected = canInspect ? hovered ?? pinned : null;
  const shownNote =
    inspected !== null ? beatNotes.get(inspected) ?? '' : note;

  const clearInspect = () => {
    setHovered(null);
    setPinned(null);
  };

  // Indices (into `lines`) of the transcript lines that are inspectable right
  // now - the roving group's members.
  const activeLineIdx = canInspect
    ? lines.reduce<number[]>((acc, { beat }, i) => {
        if (inspectable.has(beat)) acc.push(i);
        return acc;
      }, [])
    : [];

  // Effective roving stop, guarded so a stale index never leaves the group
  // untabbable. Falls back to the first member.
  const roveLineIdx =
    roveLine !== null && activeLineIdx.includes(roveLine)
      ? roveLine
      : activeLineIdx[0] ?? null;
  const roveBlockIdx =
    roveBlock !== null && roveBlock < blocks.length
      ? roveBlock
      : blocks.length
        ? 0
        : null;

  const togglePin = (beat: number) => setPinned((p) => (p === beat ? null : beat));

  // Shared roving-tabindex keyboard model for a composite group. Arrows/Home/
  // End move the single Tab stop between members; Enter/Space pin; Escape
  // unpins and drops focus back to the group container so the next Tab leaves.
  const roveKey = (
    e: React.KeyboardEvent,
    members: number[],
    pos: number,
    move: (target: number) => void,
    onPin: () => void,
    group: HTMLElement | null,
  ) => {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        e.preventDefault();
        move(members[Math.min(pos + 1, members.length - 1)]);
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        e.preventDefault();
        move(members[Math.max(pos - 1, 0)]);
        break;
      case 'Home':
        e.preventDefault();
        move(members[0]);
        break;
      case 'End':
        e.preventDefault();
        move(members[members.length - 1]);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        onPin();
        break;
      case 'Escape':
        e.preventDefault();
        clearInspect();
        group?.focus();
        break;
    }
  };

  const focusLine = (idx: number) => {
    setRoveLine(idx);
    lineRefs.current.get(idx)?.focus();
  };
  const focusBlock = (idx: number) => {
    setRoveBlock(idx);
    blockRefs.current.get(idx)?.focus();
  };

  // Props shared by mouse + keyboard for an inspectable transcript line.
  const lineProps = (idx: number, beat: number, active: boolean) =>
    active
      ? {
          ref: (el: HTMLDivElement | null) => {
            if (el) lineRefs.current.set(idx, el);
            else lineRefs.current.delete(idx);
          },
          role: 'button' as const,
          tabIndex: idx === roveLineIdx ? 0 : -1,
          'aria-pressed': pinned === beat,
          onMouseEnter: () => setHovered(beat),
          onMouseLeave: () => setHovered(null),
          onFocus: () => setHovered(beat),
          onBlur: () => setHovered(null),
          onClick: () => togglePin(beat),
          onKeyDown: (e: React.KeyboardEvent) =>
            roveKey(
              e,
              activeLineIdx,
              activeLineIdx.indexOf(idx),
              focusLine,
              () => togglePin(beat),
              termRef.current,
            ),
        }
      : {};

  // Props shared by mouse + keyboard for an inspectable state block.
  const blockProps = (idx: number, beat: number, active: boolean) =>
    active
      ? {
          ref: (el: HTMLLIElement | null) => {
            if (el) blockRefs.current.set(idx, el);
            else blockRefs.current.delete(idx);
          },
          role: 'button' as const,
          tabIndex: idx === roveBlockIdx ? 0 : -1,
          'aria-pressed': pinned === beat,
          onMouseEnter: () => setHovered(beat),
          onMouseLeave: () => setHovered(null),
          onFocus: () => setHovered(beat),
          onBlur: () => setHovered(null),
          onClick: () => {
            togglePin(beat);
            revealLines(beat);
          },
          onKeyDown: (e: React.KeyboardEvent) =>
            roveKey(
              e,
              blocks.map((_, i) => i),
              idx,
              focusBlock,
              () => {
                togglePin(beat);
                revealLines(beat);
              },
              blocksRef.current,
            ),
        }
      : {};

  // Tapping a block also brings its lines into view - the stacked mobile
  // layout can't rely on side-by-side glancing.
  const revealLines = (beat: number) => {
    termRef.current
      ?.querySelector(`[data-beat="${beat}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  };

  const inspectClass = (beat: number, base: string) => {
    if (inspected === null) return base;
    return `${base} ${inspected === beat ? 'tr-hl' : 'tr-dim'}`;
  };

  const play = (choice?: TrChoice) => {
    const events = choice
      ? [...introEvents, ...flatten(choice.beats, script.intro.length)]
      : introEvents;
    setPlayback((prev) => ({ choice, queue: events, run: prev.run + 1 }));
    setPosition(prefersReducedMotion() ? events.length : choice ? introEvents.length : 0);
    clearInspect();
    focusResult.current = true;
    termRef.current?.focus({ preventScroll: true });
  };

  const restart = () => play();
  const skip = () => {
    focusResult.current = true;
    setPosition(queue.length);
  };

  const cap = script.capacity;
  const unit = script.unit ?? '';
  const meterTop = cap !== undefined && script.meter === 'top';

  const totalEl = cap !== undefined && (
    <span className="tr-panel-total">
      {total}
      {unit} / {cap}
      {unit}
    </span>
  );

  const meterEl = cap !== undefined && (
    <div
      className="tr-meter"
      role="img"
      aria-label={`${script.panelTitle}: ${total} of ${cap}${unit} used`}
    >
      {slotTotals.map(({ slot, value }) => {
        const { cls, style } = slotProps(slot);
        return (
          <span
            key={slot}
            className={`tr-seg ${cls}`}
            style={{ width: `${(value / cap) * 100}%`, ...style }}
            title={`${script.slots?.[slot] ?? slot} - ${value}${unit}`}
          />
        );
      })}
    </div>
  );

  return (
    <div className={widgetFrame('tr-root')}>
      <div className="tr-head">
        <p className="tr-lead">{withCode(script.lead)}</p>
        {(running || qi > 0) && (
          <button
            className="tr-restart"
            onClick={restart}
            title="replay the whole session from the top"
          >
            ↺ replay
          </button>
        )}
      </div>

      {meterTop && (
        <div className="tr-topmeter">
          <div className="tr-topmeter-bar">
            {meterEl}
            {totalEl}
          </div>
          {script.slots && (
            <div className="tr-legend">
              {Object.entries(script.slots).map(([slot, label]) => {
                const { cls, style } = slotProps(slot);
                return (
                  <span key={slot} className="tr-legend-item">
                    <span className={`tr-dot ${cls}`} style={style} aria-hidden="true" />
                    {label}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="tr-stage">
        <div className="tr-term">
          <div className="tr-term-bar">
            <span className="tr-term-dots" aria-hidden="true">
              <i /><i /><i />
            </span>
            <span className="tr-term-title">{script.termTitle}</span>
            {running ? (
              <button className="tr-skip" onClick={skip}>
                skip ▸
              </button>
            ) : qi > 0 ? (
              <button className="tr-skip" onClick={restart}>
                ↺ replay
              </button>
            ) : null}
          </div>
          <div
            className="tr-term-body"
            ref={termRef}
            tabIndex={-1}
            role="group"
            aria-label={
              canInspect
                ? 'Terminal session replay, inspect mode. Use the arrow keys to move between lines, Enter to pin a line and highlight the state it produced, and Escape to exit.'
                : 'Terminal session replay'
            }
          >
            {lines.map((event, i) => {
              const { line, beat } = event;
              const active = canInspect && inspectable.has(beat);
              return (
                <div
                  key={i}
                  data-beat={beat}
                  className={inspectClass(
                    beat,
                    `tr-line tr-line--${line.kind}${active ? ' tr-line--link' : ''}`,
                  )}
                  {...lineProps(i, beat, active)}
                >
                  {LINE_PREFIX[line.kind]}
                  {event === current && typing ? (
                    <TypedPrompt
                      key={run}
                      text={line.text}
                      running={running}
                      onDone={() => setPosition(qi + 1)}
                    />
                  ) : line.text}
                </div>
              );
            })}
            {deciding && (
              <div className="tr-line tr-line--user" aria-hidden="true">
                ❯ <span className="tr-caret">▌</span>
              </div>
            )}
          </div>
        </div>

        <div className="tr-panel">
          <div className="tr-panel-head">
            <span className="tr-panel-title">{script.panelTitle}</span>
            {!meterTop && totalEl}
          </div>
          {!meterTop && meterEl}
          <ul
            className="tr-blocks"
            ref={blocksRef}
            tabIndex={canInspect ? -1 : undefined}
            role={canInspect ? 'group' : undefined}
            aria-label={
              canInspect
                ? 'State blocks. Use the arrow keys to move between blocks, Enter to pin a block and highlight the lines that produced it, and Escape to exit.'
                : undefined
            }
          >
            {blocks.map((b, bi) => {
              const active = canInspect;
              const dot = slotProps(b.slot);
              return (
                <li
                  key={b.id}
                  className={inspectClass(
                    b.beat,
                    `tr-block${active ? ' tr-block--link' : ''}`,
                  )}
                  {...blockProps(bi, b.beat, active)}
                >
                  <span className={`tr-dot ${dot.cls}`} style={dot.style} aria-hidden="true" />
                  <span className="tr-block-label">{b.label}</span>
                  {b.value !== undefined && (
                    <span className="tr-block-value">
                      {b.value}
                      {unit}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="tr-note" aria-live="polite">
            {shownNote}
          </p>
        </div>
      </div>

      {canInspect && (
        <p className="tr-hint" aria-hidden="true">
          tap or hover any terminal line - or any block - to trace what caused what
        </p>
      )}

      {deciding && (
        <div
          className="tr-decision"
          ref={resultRef}
          tabIndex={-1}
          role="group"
          aria-labelledby={decisionPromptId}
          aria-live="polite"
        >
          <p className="tr-decision-prompt" id={decisionPromptId} role="heading" aria-level={3}>
            {script.decisionPrompt}
          </p>
          <div className="tr-decision-btns" role="group" aria-label="What happens next">
            {script.choices.map((c) => (
              <button key={c.id} className="tr-btn" onClick={() => play(c)}>
                {c.button}
              </button>
            ))}
          </div>
        </div>
      )}

      {canInspect && chosen && (
        <div
          ref={resultRef}
          tabIndex={-1}
          className={`tr-verdict tr-verdict--${chosen.verdictTone}`}
          aria-live="polite"
        >
          <p className="tr-verdict-text">{withCode(chosen.verdict)}</p>
          <div className="tr-replays">
            {script.choices
              .filter((c) => c.id !== chosen.id)
              .map((c) => (
                <button key={c.id} className="tr-btn tr-btn--ghost" onClick={() => play(c)}>
                  {c.replay}
                </button>
              ))}
            <button className="tr-btn tr-btn--ghost" onClick={restart}>
              restart from the top
            </button>
          </div>
        </div>
      )}

      {script.footnote && <p className="tr-footnote">{withCode(script.footnote)}</p>}
    </div>
  );
}
