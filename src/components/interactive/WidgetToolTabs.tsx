import type { useAccessibleTabs } from './use-accessible-tabs';
import './widget-tool-tabs.css';

interface Props {
  tools: readonly { label: string }[];
  tabs: ReturnType<typeof useAccessibleTabs>;
  variant: 'bar' | 'pills';
}

export default function WidgetToolTabs({ tools, tabs, variant }: Props) {
  return (
    <div className={`ac-tool-tabs--${variant}`} {...tabs.tabListProps} aria-label="Tool">
      {tools.map(({ label }, index) => (
        <button key={label} type="button" {...tabs.getTabProps(index)}>
          {label}
        </button>
      ))}
    </div>
  );
}
