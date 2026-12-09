import { ALL_SQUARES, type BoardMap, type Color, type MoveRecord, type PieceType, type Square } from '../engine/types';

/** A piece as the scene sees it: a persistent actor with a stable id. */
export interface Actor {
  id: string;
  type: PieceType;
  color: Color;
  square: Square;
}

export type Correction =
  | { kind: 'snap'; id: string; from: Square; to: Square }
  | { kind: 'retype'; id: string; square: Square; from: PieceType; to: PieceType }
  | { kind: 'remove'; id: string; square: Square }
  | { kind: 'spawn'; id: string; square: Square; type: PieceType; color: Color };

/**
 * The logical picture of what the 3D scene is showing: which actor stands on which
 * square. The renderer reads this; the director mutates it as phases resolve; and
 * after every sequence it is reconciled against the rules engine's board.
 */
export class SceneModel {
  private actors = new Map<string, Actor>();
  private bySquare = new Map<Square, string>();
  private nextId = 1;

  constructor(board: BoardMap = {}) {
    this.reset(board);
  }

  reset(board: BoardMap): void {
    this.actors.clear();
    this.bySquare.clear();
    for (const sq of ALL_SQUARES) {
      const p = board[sq];
      if (p) this.spawn(sq, p.type, p.color);
    }
  }

  all(): Actor[] {
    return [...this.actors.values()];
  }

  get(id: string): Actor | undefined {
    return this.actors.get(id);
  }

  at(square: Square): Actor | undefined {
    const id = this.bySquare.get(square);
    return id ? this.actors.get(id) : undefined;
  }

  toBoard(): BoardMap {
    const b: BoardMap = {};
    for (const a of this.actors.values()) b[a.square] = { type: a.type, color: a.color };
    return b;
  }

  // ------------------------------------------------------- primitive mutations
  // These are what director phases call as the animation progresses.

  /** Move an actor to a square. Anything already standing there is removed. */
  place(id: string, to: Square): void {
    const a = this.actors.get(id);
    if (!a) return;
    const occupant = this.bySquare.get(to);
    if (occupant && occupant !== id) this.remove(occupant);
    if (this.bySquare.get(a.square) === id) this.bySquare.delete(a.square);
    a.square = to;
    this.bySquare.set(to, id);
  }

  remove(id: string): void {
    const a = this.actors.get(id);
    if (!a) return;
    if (this.bySquare.get(a.square) === id) this.bySquare.delete(a.square);
    this.actors.delete(id);
  }

  retype(id: string, type: PieceType): void {
    const a = this.actors.get(id);
    if (a) a.type = type;
  }

  spawn(square: Square, type: PieceType, color: Color): Actor {
    const existing = this.bySquare.get(square);
    if (existing) this.remove(existing);
    const id = `${color}${type}${this.nextId++}`;
    const actor: Actor = { id, type, color, square };
    this.actors.set(id, actor);
    this.bySquare.set(square, id);
    return actor;
  }

  /** Apply a whole move at once (used when a sequence is resolved instantly). */
  applyMove(m: MoveRecord): void {
    const mover = this.at(m.from);
    if (m.capturedSquare) {
      const victim = this.at(m.capturedSquare);
      if (victim && victim.id !== mover?.id) this.remove(victim.id);
    }
    if (mover) {
      this.place(mover.id, m.to);
      if (m.promotion) this.retype(mover.id, m.promotion);
    }
    if (m.rookMove) {
      const rook = this.at(m.rookMove.from);
      if (rook) this.place(rook.id, m.rookMove.to);
    }
  }

  /**
   * Make the scene match `target` exactly with the fewest visible changes, keeping
   * actor identities wherever possible. Returns what had to be corrected (empty when
   * the animation already left everything in place).
   */
  reconcile(target: BoardMap): Correction[] {
    const out: Correction[] = [];

    // 1. Squares that already match are settled.
    const unsettledActors = new Set<string>();
    const unfilled: Square[] = [];
    for (const a of this.actors.values()) {
      const want = target[a.square];
      if (!want || want.color !== a.color || want.type !== a.type) unsettledActors.add(a.id);
    }
    for (const sq of ALL_SQUARES) {
      const want = target[sq];
      if (!want) continue;
      const a = this.at(sq);
      if (!a || unsettledActors.has(a.id)) unfilled.push(sq);
    }

    // Lift unsettled actors off the board so they don't block placements.
    const pool = [...unsettledActors].map((id) => this.actors.get(id)!);
    for (const a of pool) if (this.bySquare.get(a.square) === a.id) this.bySquare.delete(a.square);

    const take = (pred: (a: Actor) => boolean): Actor | undefined => {
      const i = pool.findIndex(pred);
      return i >= 0 ? pool.splice(i, 1)[0] : undefined;
    };

    const stillUnfilled: Square[] = [];
    // 2. Fill with a same-type, same-color actor (a snap), nearest first.
    for (const sq of unfilled) {
      const want = target[sq]!;
      const candidates = pool
        .filter((a) => a.color === want.color && a.type === want.type)
        .sort((x, y) => dist(x.square, sq) - dist(y.square, sq));
      const a = candidates[0] ? take((p) => p === candidates[0]) : undefined;
      if (a) {
        if (a.square !== sq) out.push({ kind: 'snap', id: a.id, from: a.square, to: sq });
        a.square = sq;
        this.bySquare.set(sq, a.id);
      } else stillUnfilled.push(sq);
    }

    // 3. Same color, different type (e.g. a missed promotion): retype + snap.
    const remaining: Square[] = [];
    for (const sq of stillUnfilled) {
      const want = target[sq]!;
      const a = take((p) => p.color === want.color);
      if (a) {
        out.push({ kind: 'retype', id: a.id, square: sq, from: a.type, to: want.type });
        if (a.square !== sq) out.push({ kind: 'snap', id: a.id, from: a.square, to: sq });
        a.type = want.type;
        a.square = sq;
        this.bySquare.set(sq, a.id);
      } else remaining.push(sq);
    }

    // 4. Anything left over is removed; anything still missing is spawned.
    for (const a of pool) {
      out.push({ kind: 'remove', id: a.id, square: a.square });
      this.actors.delete(a.id);
    }
    for (const sq of remaining) {
      const want = target[sq]!;
      const a = this.spawn(sq, want.type, want.color);
      out.push({ kind: 'spawn', id: a.id, square: sq, type: a.type, color: a.color });
    }
    return out;
  }
}

function dist(a: Square, b: Square): number {
  return Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(a.charCodeAt(1) - b.charCodeAt(1));
}
