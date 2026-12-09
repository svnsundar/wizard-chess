import type { AnimationDirector } from '../director/AnimationDirector';
import type { SceneStore } from '../director/sceneStore';
import type { GameStore } from '../engine/gameStore';
import type { PromotionPiece, Square } from '../engine/types';

export type ClickOutcome =
  | 'skipped'
  | 'selected'
  | 'deselected'
  | 'moved'
  | 'promotion-pending'
  | 'ignored';

export interface InputDeps {
  game: GameStore;
  scene: SceneStore;
  director: AnimationDirector;
}

/**
 * Everything a click on a square (or on the piece standing on it) can mean.
 * A click while a sequence is playing skips that sequence instead.
 */
export function clickSquare({ game, scene, director }: InputDeps, square: Square): ClickOutcome {
  if (director.isBusy()) {
    director.skipCurrent();
    return 'skipped';
  }
  const g = game.getState();
  const s = scene.getState();
  if (s.pendingPromotion) return 'ignored';

  if (s.selected && s.legalTargets.includes(square)) {
    const from = s.selected;
    s.select(null);
    if (g.needsPromotion(from, square)) {
      s.setPendingPromotion({ from, to: square });
      return 'promotion-pending';
    }
    return g.tryMove({ from, to: square }) ? 'moved' : 'ignored';
  }

  const piece = g.board()[square];
  if (piece && g.isHumanTurn() && piece.color === g.status.turn && s.selected !== square) {
    s.select(square, g.legalTargets(square));
    return 'selected';
  }
  if (s.selected) {
    s.select(null);
    return 'deselected';
  }
  return 'ignored';
}

/**
 * A click ray can pass through a piece (often a tall one in front) and land on a board
 * square behind it. Pick the square the player most likely meant: a legal target first,
 * then one of their own pieces, then whatever was hit first.
 */
export function resolveClickSquare(
  { game, scene }: Pick<InputDeps, 'game' | 'scene'>,
  pieceSquares: Square[],
  boardSquare: Square | null,
): Square | null {
  const s = scene.getState();
  const g = game.getState();
  const candidates = [...pieceSquares, ...(boardSquare ? [boardSquare] : [])];
  if (s.selected) {
    const target = candidates.find((sq) => s.legalTargets.includes(sq));
    if (target) return target;
  }
  if (g.isHumanTurn()) {
    const board = g.board();
    const own = candidates.find((sq) => board[sq]?.color === g.status.turn && sq !== s.selected);
    if (own) return own;
  }
  return candidates[0] ?? null;
}

export function choosePromotion({ game, scene }: InputDeps, piece: PromotionPiece | null): boolean {
  const p = scene.getState().pendingPromotion;
  scene.getState().setPendingPromotion(null);
  if (!p || !piece) return false;
  return game.getState().tryMove({ ...p, promotion: piece }) !== null;
}

/** Keyboard: Space skips the current sequence, Escape cancels a selection. */
export function handleKey(deps: InputDeps, key: string): boolean {
  if (key === ' ' || key === 'Spacebar') {
    if (deps.director.isBusy()) deps.director.skipCurrent();
    return true;
  }
  if (key === 'Escape') {
    deps.scene.getState().select(null);
    deps.scene.getState().setPendingPromotion(null);
    return true;
  }
  return false;
}
