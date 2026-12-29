import { useEffect, useState } from 'react';

export type ColorSchemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'wordflow-open.color-scheme';

function readStoredPreference(): ColorSchemePreference {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'light' || value === 'dark') return value;
  } catch {
    // Ignore storage access errors.
  }
  return 'system';
}

function applyMetaColorScheme(pref: ColorSchemePreference): void {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', pref === 'system' ? 'light dark' : pref);
  }
}

export function useColorScheme() {
  const [preference, setPreferenceState] = useState<ColorSchemePreference>(() => readStoredPreference());
  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  );

  useEffect(() => {
    applyMetaColorScheme(preference);
  }, [preference]);

  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = (event: MediaQueryListEvent) => {
      setSystemScheme(event.matches ? 'dark' : 'light');
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      const next = event.newValue === 'light' || event.newValue === 'dark' ? event.newValue : 'system';
      setPreferenceState(next);
      applyMetaColorScheme(next);
    };
    mql.addEventListener('change', onMediaChange);
    window.addEventListener('storage', onStorage);
    return () => {
      mql.removeEventListener('change', onMediaChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  function setPreference(next: ColorSchemePreference) {
    setPreferenceState(next);
    applyMetaColorScheme(next);
    try {
      if (next === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Theme still applies to current session even if storage is unavailable.
    }
  }

  return { preference, systemScheme, setPreference };
}
