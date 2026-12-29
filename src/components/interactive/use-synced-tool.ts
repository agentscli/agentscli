import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'starlight-synced-tabs__tool';
export const TOOL_PREFERENCE_EVENT = 'agentscli:tool-preference';

interface ToolOption {
  id?: string;
  slug?: string;
  label: string;
}

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

function findToolIndex(options: readonly ToolOption[], value: string | null) {
  if (!value) return -1;
  const target = normalize(value);
  return options.findIndex((option) =>
    [option.id, option.slug, option.label].some((value) => value && normalize(value) === target)
  );
}

/**
 * Keeps a widget's tool selector aligned with Starlight's synced ToolTabs.
 *
 * Starlight persists a tab label in localStorage, but same-document storage
 * writes do not emit a `storage` event. ToolTabs.astro and widgets share a
 * custom event for same-page changes.
 */
export function useSyncedToolIndex(
  options: readonly ToolOption[],
  explicitInitial?: string
) {
  const [index, setIndex] = useState(() =>
    Math.max(0, findToolIndex(options, explicitInitial ?? null))
  );

  useEffect(() => {
    const applyPreference = (value: string | null) => {
      const nextIndex = findToolIndex(options, value);
      if (nextIndex >= 0) setIndex(nextIndex);
    };

    const onPreference = (event: Event) => {
      applyPreference((event as CustomEvent<{ label?: string }>).detail?.label ?? null);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) applyPreference(event.newValue);
    };
    if (!explicitInitial) {
      try {
        applyPreference(localStorage.getItem(STORAGE_KEY));
      } catch {
        // Storage can be unavailable in hardened/private browser contexts.
      }
    }

    window.addEventListener(TOOL_PREFERENCE_EVENT, onPreference);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(TOOL_PREFERENCE_EVENT, onPreference);
      window.removeEventListener('storage', onStorage);
    };
  }, [options, explicitInitial]);

  const selectIndex = useCallback((nextIndex: number) => {
    const option = options[nextIndex];
    if (!option) return;
    setIndex(nextIndex);
    try {
      localStorage.setItem(STORAGE_KEY, option.label);
    } catch {
      // The in-memory selection still works when storage is unavailable.
    }
    window.dispatchEvent(
      new CustomEvent(TOOL_PREFERENCE_EVENT, { detail: { label: option.label } })
    );
  }, [options]);

  return [index, selectIndex] as const;
}
