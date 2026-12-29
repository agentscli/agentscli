import { useState } from 'react';
import type { HlbOutputId, HlbPostureId } from './headless-builder-data';
import { hlbAssemble, hlbOutputs, hlbPostures, hlbTasks, hlbTools } from './headless-builder-data';
import { withCode } from './with-code';
import './headless-builder.css';
import { widgetFrame } from './widget-frame';
import WidgetToolTabs from './WidgetToolTabs';
import { useAccessibleTabs } from './use-accessible-tabs';
import { useSyncedToolIndex } from './use-synced-tool';

function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="hlb-row" role="group" aria-label={label}>
      <span className="hlb-row-label">{label}</span>
      <div className="hlb-row-options">
        {options.map((o) => (
          <button
            key={o.id}
            className={value === o.id ? 'hlb-choice hlb-choice-active' : 'hlb-choice'}
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function HeadlessBuilder() {
  const [toolIdx, setToolIdx] = useSyncedToolIndex(hlbTools);
  const [taskId, setTaskId] = useState(hlbTasks[0].id);
  const [outputId, setOutputId] = useState<HlbOutputId>('json');
  const [postureId, setPostureId] = useState<HlbPostureId>('readonly');

  const tool = hlbTools[toolIdx];
  const task = hlbTasks.find((t) => t.id === taskId)!;
  const output = tool.outputs[outputId];
  const posture = tool.postures[postureId];
  const command = hlbAssemble(tool, task.prompt, outputId, postureId);
  const postureOptions = hlbPostures.map((p) => ({
    id: p.id,
    label: tool.postures[p.id]?.labelOverride ?? p.label,
  }));
  const postureLabel = postureOptions.find((p) => p.id === postureId)?.label;
  const tabs = useAccessibleTabs(hlbTools.length, toolIdx, setToolIdx);

  return (
    <div className={widgetFrame('hlb-root')}>
      <WidgetToolTabs tools={hlbTools} tabs={tabs} variant="pills" />
      <p className="hlb-scope-note">
        This builder covers five tools. Pi&apos;s headless and JSON modes are documented in the foundations headless chapter.
      </p>

      <ChoiceRow label="Task" options={hlbTasks} value={taskId} onChange={setTaskId} />
      <ChoiceRow label="Output" options={hlbOutputs} value={outputId} onChange={setOutputId} />
      <ChoiceRow label="Posture" options={postureOptions} value={postureId} onChange={setPostureId} />

      <div className="hlb-result" {...tabs.panelProps}>
        <span className="hlb-sr-only" aria-live="polite">
          {tool.label}, {task.label}, {hlbOutputs.find((o) => o.id === outputId)?.label}, {postureLabel}.
        </span>
        <pre className="hlb-cmd">
          <code>{command}</code>
        </pre>

        {posture.config && (
          <div className="hlb-config">
            <div className="hlb-config-title">{posture.config.title}</div>
            <pre className="hlb-config-code">
              <code>{posture.config.code}</code>
            </pre>
          </div>
        )}

        <ul className="hlb-notes">
          <li className="hlb-note">
            <span className="hlb-note-tag">posture</span>
            <span>{withCode(posture.note)}</span>
          </li>
          <li className="hlb-note">
            <span className="hlb-note-tag">output</span>
            <span>{withCode(output.note)}</span>
          </li>
          <li className="hlb-note">
            <span className="hlb-note-tag">beyond</span>
            <span>{withCode(tool.footnote)}</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
