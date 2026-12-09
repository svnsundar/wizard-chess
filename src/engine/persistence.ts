import type { SavedGame } from './types';
import type { AiLevelId } from './ai';
import type { Color } from './types';

export const SAVE_KEY = 'wizard-chess:autosave:v1';

export interface SavedSession {
  game: SavedGame;
  mode: 'ai' | 'local';
  humanColor: Color;
  aiLevel: AiLevelId;
  clock: { w: number; b: number };
}

/** The subset of Storage we use, so tests can pass an in-memory map. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // privacy mode / disabled storage
  }
}

export function memoryStorage(): KeyValueStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

export function writeSave(storage: KeyValueStorage | null, session: SavedSession): void {
  if (!storage) return;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(session));
  } catch {
    // quota exceeded etc.: autosave is best effort
  }
}

export function readSave(storage: KeyValueStorage | null): SavedSession | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SavedSession;
    if (s?.game?.version !== 1 || typeof s.game.fen !== 'string') return null;
    return s;
  } catch {
    return null;
  }
}

export function clearSave(storage: KeyValueStorage | null): void {
  storage?.removeItem(SAVE_KEY);
}
