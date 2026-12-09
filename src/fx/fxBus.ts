import type { StrikeKind } from '../director/choreo/capture';
import type { Pose } from '../director/choreo/poses';
import type { Color, PieceType } from '../engine/types';

/**
 * Semantic events from the choreography ("a heavy footfall here"). Dust, camera shake
 * and audio each subscribe and decide how to show or sound it, so the choreography
 * never touches particles, the camera or Web Audio directly.
 */
export type FxEvent =
  | { type: 'footfall'; x: number; z: number; weight: number }
  | { type: 'stomp'; x: number; z: number }
  | { type: 'land'; x: number; z: number }
  | { type: 'sift'; x: number; z: number; height: number }
  | { type: 'turn'; x: number; z: number; amount: number }
  | { type: 'glide'; x: number; z: number; duration: number }
  | { type: 'trail'; x: number; z: number }
  | { type: 'lift'; x: number; z: number }
  | { type: 'hover'; x: number; z: number }
  | { type: 'sink'; x: number; z: number }
  // ---- captures (Phase 6)
  /** A weapon or body swinging through the air. */
  | { type: 'swing'; x: number; z: number; heavy: boolean }
  /** The bishop gathers light before the slam. */
  | { type: 'charge'; x: number; z: number; color: Color }
  /** A glancing blow (the queen's spinning slash) before the main strike. */
  | { type: 'graze'; x: number; z: number }
  /** The defender braces for the blow. */
  | { type: 'brace'; x: number; z: number }
  /** The blow lands. */
  | { type: 'impact'; x: number; y: number; z: number; dirX: number; dirZ: number; power: number; kind: StrikeKind }
  /** Freeze motion for a moment as a blow lands. */
  | { type: 'hitstop'; ms: number }
  /** A ring of light bursting out along the board (bishop). */
  | { type: 'shockwave'; x: number; z: number; color: Color }
  /** A statue breaks apart into rubble. */
  | { type: 'shatter'; x: number; z: number; color: Color; piece: PieceType; pose: Pose; dirX: number; dirZ: number; power: number; hitY: number; far: boolean }
  /** A knocked-back statue topples over. */
  | { type: 'topple'; x: number; z: number }
  /** ...and is dragged scraping across the board. */
  | { type: 'drag'; x: number; z: number; duration: number }
  /** ...and falls off the edge into the dark. */
  | { type: 'fall'; x: number; z: number }
  // ---- special moves and endings (Phase 7)
  /** Stone cracking open, light leaking from the seams (a promoting pawn, a king's crown). */
  | { type: 'crack'; x: number; y: number; z: number; color: Color }
  /** Light bursts out of a promoting pawn as it re-forms. */
  | { type: 'promote'; x: number; z: number; color: Color }
  /** A king is put in check. */
  | { type: 'check'; x: number; z: number; color: Color }
  /** Checkmate: the hall shudders and a deep toll sounds. */
  | { type: 'doom'; x: number; z: number }
  /** A defeated king sinks to its knees. */
  | { type: 'crumble'; x: number; z: number }
  /** A king quietly lays down its sword (resignation, draw). */
  | { type: 'yield'; x: number; z: number };

type Listener = (e: FxEvent) => void;
const listeners = new Set<Listener>();

export const fxBus = {
  emit(e: FxEvent) {
    for (const l of listeners) {
      try {
        l(e);
      } catch (err) {
        console.warn('[fx]', err);
      }
    }
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
