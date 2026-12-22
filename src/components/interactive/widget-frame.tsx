import { useEffect, useState } from 'react';
import './widget-frame.css';

/**
 * Class list for an interactive-widget root. Flips on `ac-widget--live`
 * after hydration - with `client:visible` that means first scroll into
 * view - which runs the one-shot border trace (see widget-frame.css).
 */
export function useWidgetFrame(rootClass: string): string {
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  return `${rootClass} not-content ac-widget${live ? ' ac-widget--live' : ''}`;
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
