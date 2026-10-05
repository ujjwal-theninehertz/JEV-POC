// Saved lab configurations live in this browser only (a per-viewer convenience).

export interface SavedConfig<T = unknown> {
  id: string;
  name: string;
  lab: string;
  savedAt: string;
  config: T;
}

const KEY = 'jev-saved-configs';

export function loadSaved(lab: string): SavedConfig[] {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedConfig[];
    return all.filter((c) => c.lab === lab);
  } catch {
    return [];
  }
}

export function saveConfig<T>(lab: string, name: string, config: T): SavedConfig<T> | null {
  const entry: SavedConfig<T> = { id: crypto.randomUUID(), name, lab, savedAt: new Date().toISOString(), config };
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedConfig[];
    localStorage.setItem(KEY, JSON.stringify([entry, ...all].slice(0, 100)));
    return entry;
  } catch {
    return null;
  }
}

export function deleteSaved(id: string) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedConfig[];
    localStorage.setItem(KEY, JSON.stringify(all.filter((c) => c.id !== id)));
  } catch {
    // ignore
  }
}
