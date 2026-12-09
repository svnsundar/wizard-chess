import type { ThreeEvent } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import type { Intersection } from 'three';
import type { Square } from '../engine/types';
import { clickSquare, resolveClickSquare, showLesson } from '../input/selection';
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
/** Which piece a "show me how it moves" gesture means: the piece hit first, else the square. */
function lessonSquare(hits: Intersection[]): Square | null {
  const { pieces, board } = readHits(hits);
  const all = [...pieces, ...(board ? [board] : [])];
  const b = gameStore.getState().board();
  return all.find((sq) => b[sq]) ?? null;
}

const LONG_PRESS_MS = 550;

export function PointerInput({ children }: { children: ReactNode }) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const cancelPress = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    cancelPress();
    suppressClick.current = false;
    if (e.button !== 0) return;
    const sq = lessonSquare(e.intersections);
    if (!sq) return;
    press.current = {
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(() => {
        press.current = null;
        if (showLesson(deps, sq)) suppressClick.current = true;
      }, LONG_PRESS_MS),
    };
  };
  const onContext = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    e.nativeEvent.preventDefault();
    cancelPress();
    const sq = lessonSquare(e.intersections);
    if (sq) showLesson(deps, sq);
    else sceneStore.getState().setLesson(null);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    cancelPress();
    if (suppressClick.current) {
      suppressClick.current = false;
      return; // the long press already showed the lesson
    }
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
    if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 8) cancelPress();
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
    cancelPress();
    sceneStore.getState().hover(null);
    document.body.style.cursor = '';
  };
  return (
    <group onClick={onClick} onPointerDown={onDown} onPointerUp={cancelPress} onContextMenu={onContext} onPointerMove={onMove} onPointerOut={onOut}>
      {children}
    </group>
  );
}
