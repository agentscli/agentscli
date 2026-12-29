import './widget-frame.css';

export function widgetFrame(rootClass: string): string {
  return `${rootClass} not-content ac-widget`;
}

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Click handler for a Reset button that unmounts once state is back at its
 * defaults. Without this, keyboard focus drops to <body> when the focused
 * button disappears. After the reset renders, focus moves to the widget's
 * first remaining control.
 */
export function withResetFocus(reset: () => void) {
  return (event: { currentTarget: HTMLElement }) => {
    const button = event.currentTarget;
    const root = button.closest<HTMLElement>('.ac-widget');
    reset();
    requestAnimationFrame(() => {
      if (!root || button.isConnected) return;
      root.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    });
  };
}
