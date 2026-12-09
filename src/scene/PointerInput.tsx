import type { ThreeEvent } from '@react-three/fiber';
import type { ReactNode } from 'react';
import type { Intersection } from 'three';
import type { Square } from '../engine/types';
import { clickSquare, resolveClickSquare } from '../input/selection';
import { director, gameStore, sceneStore } from '../runtime';
import { squareToWorld, worldToSquare } from './coords';
import { fxBus } from '../fx/fxBus';

const deps = { game: gameStore, scene: sceneStore, director };

/** Turn every object the ray passed through into piece squares + the board square. */
function readHits(hits: Intersection[]): { pieces: Square[]; board: Square | null } {
  const pieces: Square[] = [];
  let board: Square | null = null;
  for (const h of hits) {
    const id = h.object.userData.actorId as string | undefined;
    if (id) {
      const sq = director.model.get(id)?.square;
      if (sq && !pieces.includes(sq)) pieces.push(sq);
    } else if (h.object.userData.boardSurface && !board) {
      board = worldToSquare(h.point.x, h.point.z);
    }
  }
  return { pieces, board };
}

/** One pointer handler for the board and every piece on it. */
export function PointerInput({ children }: { children: ReactNode }) {
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return; // that was an orbit drag
    const { pieces, board } = readHits(e.intersections);
    const sq = resolveClickSquare(deps, pieces, board);
    if (!sq) return;
    if (clickSquare(deps, sq) === 'selected') {
      const [x, z] = squareToWorld(sq);
      fxBus.emit({ type: 'lift', x, z });
    }
  };
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const { pieces, board } = readHits(e.intersections);
    const sq = resolveClickSquare(deps, pieces, board);
    const changed = sceneStore.getState().hovered !== sq;
    if (changed) sceneStore.getState().hover(sq);
    const own = sq && gameStore.getState().isHumanTurn() && gameStore.getState().board()[sq]?.color === gameStore.getState().status.turn;
    // a faint grind as one of your statues shifts its weight under the cursor
    if (changed && own && sq !== sceneStore.getState().selected && !director.isBusy()) {
      const [x, z] = squareToWorld(sq);
      fxBus.emit({ type: 'hover', x, z });
    }
    const target = sq && sceneStore.getState().legalTargets.includes(sq);
    document.body.style.cursor = own || target ? 'pointer' : '';
  };
  const onOut = () => {
    sceneStore.getState().hover(null);
    document.body.style.cursor = '';
  };
  return (
    <group onClick={onClick} onPointerMove={onMove} onPointerOut={onOut}>
      {children}
    </group>
  );
}
