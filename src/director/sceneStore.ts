import { createStore } from 'zustand/vanilla';
import type { Color, PieceType, Square } from '../engine/types';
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
  /** Right-click or long-press a piece to see every move it can make. */
  showMoves: boolean;
  /** Animation speed multiplier, 0.5–2. */
  animSpeed: number;
  instantMoves: boolean;
  /** A small frame-rate and renderer readout in the corner. */
  showFps: boolean;
  /** Pass and play: the camera turns to face whoever's move it is. */
  followTurn: boolean;
  /** Frame rate Auto quality aims for: lower trades smoothness for a better look. */
  targetFps: TargetFps;
  /** How detailed the piece models are, independent of the quality level. */
  pieceDetail: PieceDetail;
  /** The model files in public/models, or the game's own built-in statues. */
  pieceSet: PieceSet;
}

export type PieceSet = 'models' | 'builtin';

export type PieceDetail = 'light' | 'standard' | 'full';
export const PIECE_DETAIL: readonly PieceDetail[] = ['light', 'standard', 'full'];

export type TargetFps = 15 | 30 | 60;
export const TARGET_FPS: readonly TargetFps[] = [15, 30, 60];

/** Title screen (pieces dormant), waking up (the ripple), or the game itself. */
export type Screen = 'title' | 'waking' | 'game';

/** "Show me how it moves": a piece's moves traced on the board with one line of help. */
export interface MoveLesson {
  square: Square;
  piece: PieceType;
  color: Color;
  targets: Square[];
  text: string;
}

export interface SceneState {
  screen: Screen;
  lesson: MoveLesson | null;
  settingsOpen: boolean;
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
  /** The side of the board the camera sits behind (kept up to date by bindViewSide). */
  viewSide: Color;
}

export interface SceneActions {
  setScreen(s: Screen): void;
  setLesson(l: MoveLesson | null): void;
  openSettings(on: boolean): void;
  updateSettings(patch: Partial<Settings>): void;
  setCameraPreset(p: CameraPreset): void;
  select(square: Square | null, targets?: Square[]): void;
  hover(square: Square | null): void;
  setHint(h: SceneState['hint']): void;
  setAnimating(on: boolean): void;
  setPendingPromotion(p: SceneState['pendingPromotion']): void;
  setEnding(e: SceneState['ending']): void;
  dismissSummary(on: boolean): void;
  setViewSide(side: Color): void;
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'high',
  qualityAuto: true,
  cinematicCaptures: true,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  muted: false,
  voiceCommands: false,
  showMoves: true,
  animSpeed: 1,
  instantMoves: false,
  showFps: false,
  followTurn: true,
  targetFps: 60,
  pieceDetail: 'standard',
  pieceSet: 'models',
};

const SETTINGS_KEY = 'wizard-chess:settings:v1';

/** Clamp numbers into range and drop values the game doesn't offer. */
function sanitize(settings: Settings): Settings {
  settings.animSpeed = Math.min(2, Math.max(0.5, settings.animSpeed));
  settings.musicVolume = Math.min(1, Math.max(0, settings.musicVolume));
  settings.sfxVolume = Math.min(1, Math.max(0, settings.sfxVolume));
  if (!TARGET_FPS.includes(settings.targetFps)) settings.targetFps = DEFAULT_SETTINGS.targetFps;
  if (!PIECE_DETAIL.includes(settings.pieceDetail)) settings.pieceDetail = DEFAULT_SETTINGS.pieceDetail;
  if (settings.pieceSet !== 'builtin') settings.pieceSet = 'models';
  return settings;
}

export function createSceneStore(storage: KeyValueStorage | null = null) {
  let initial = DEFAULT_SETTINGS;
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (raw) initial = sanitize({ ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) });
  } catch {
    /* ignore */
  }
  return createStore<SceneState & SceneActions>()((set, get) => ({
    settings: initial,
    screen: 'game',
    lesson: null,
    settingsOpen: false,
    cameraPreset: 'player',
    selected: null,
    hovered: null,
    legalTargets: [],
    hint: null,
    animating: false,
    pendingPromotion: null,
    ending: 'none',
    summaryDismissed: false,
    viewSide: 'w',
    updateSettings(patch) {
      const settings = sanitize({ ...get().settings, ...patch });
      set({ settings });
      try {
        storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch {
        /* ignore */
      }
    },
    setScreen: (screen) => set({ screen }),
    setLesson: (lesson) => set({ lesson }),
    openSettings: (settingsOpen) => set({ settingsOpen }),
    setCameraPreset: (cameraPreset) => set({ cameraPreset }),
    select: (selected, targets = []) => set({ selected, legalTargets: selected ? targets : [] }),
    hover: (hovered) => set({ hovered }),
    setHint: (hint) => set({ hint }),
    setAnimating: (animating) => set({ animating }),
    setPendingPromotion: (pendingPromotion) => set({ pendingPromotion }),
    setEnding: (ending) => set(ending === 'none' ? { ending, summaryDismissed: false } : { ending }),
    dismissSummary: (summaryDismissed) => set({ summaryDismissed }),
    setViewSide: (viewSide) => set({ viewSide }),
  }));
}

export type SceneStore = ReturnType<typeof createSceneStore>;
