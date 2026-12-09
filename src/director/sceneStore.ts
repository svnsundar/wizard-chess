import { createStore } from 'zustand/vanilla';
import type { Square } from '../engine/types';
import type { KeyValueStorage } from '../engine/persistence';

export type CameraPreset = 'player' | 'isometric' | 'top-down' | 'cinematic';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface Settings {
  quality: Quality;
  /** When true the game picks and adapts quality itself; choosing a level turns it off. */
  qualityAuto: boolean;
  cinematicCaptures: boolean;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  voiceCommands: boolean;
  /** Animation speed multiplier, 0.5–2. */
  animSpeed: number;
  instantMoves: boolean;
}

export interface SceneState {
  settings: Settings;
  cameraPreset: CameraPreset;
  selected: Square | null;
  hovered: Square | null;
  legalTargets: Square[];
  hint: { from: Square; to: Square } | null;
  /** A pawn move waiting for the player to pick a promotion piece. */
  pendingPromotion: { from: Square; to: Square } | null;
  /** True while the director is playing a sequence. */
  animating: boolean;
  /** The game's ending: not over, being played out on the board, or finished (summary shown). */
  ending: 'none' | 'playing' | 'done';
  /** The player closed the post-game summary to look at the board. */
  summaryDismissed: boolean;
}

export interface SceneActions {
  updateSettings(patch: Partial<Settings>): void;
  setCameraPreset(p: CameraPreset): void;
  select(square: Square | null, targets?: Square[]): void;
  hover(square: Square | null): void;
  setHint(h: SceneState['hint']): void;
  setAnimating(on: boolean): void;
  setPendingPromotion(p: SceneState['pendingPromotion']): void;
  setEnding(e: SceneState['ending']): void;
  dismissSummary(on: boolean): void;
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'high',
  qualityAuto: true,
  cinematicCaptures: true,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  muted: false,
  voiceCommands: false,
  animSpeed: 1,
  instantMoves: false,
};

const SETTINGS_KEY = 'wizard-chess:settings:v1';

export function createSceneStore(storage: KeyValueStorage | null = null) {
  let initial = DEFAULT_SETTINGS;
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (raw) initial = { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    /* ignore */
  }
  return createStore<SceneState & SceneActions>()((set, get) => ({
    settings: initial,
    cameraPreset: 'player',
    selected: null,
    hovered: null,
    legalTargets: [],
    hint: null,
    animating: false,
    pendingPromotion: null,
    ending: 'none',
    summaryDismissed: false,
    updateSettings(patch) {
      const settings = { ...get().settings, ...patch };
      settings.animSpeed = Math.min(2, Math.max(0.5, settings.animSpeed));
      set({ settings });
      try {
        storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch {
        /* ignore */
      }
    },
    setCameraPreset: (cameraPreset) => set({ cameraPreset }),
    select: (selected, targets = []) => set({ selected, legalTargets: selected ? targets : [] }),
    hover: (hovered) => set({ hovered }),
    setHint: (hint) => set({ hint }),
    setAnimating: (animating) => set({ animating }),
    setPendingPromotion: (pendingPromotion) => set({ pendingPromotion }),
    setEnding: (ending) => set(ending === 'none' ? { ending, summaryDismissed: false } : { ending }),
    dismissSummary: (summaryDismissed) => set({ summaryDismissed }),
  }));
}

export type SceneStore = ReturnType<typeof createSceneStore>;
