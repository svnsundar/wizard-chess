import { useEffect, useMemo, useSyncExternalStore } from 'react';
import manifest from 'virtual:model-manifest';
import type { Color, PieceType } from '../engine/types';
import { AssetRegistry, type PieceInstance } from './AssetRegistry';

/** The app's one registry, aware of every .glb in public/models at build time. */
export const assets = new AssetRegistry(manifest);

/** A live instance of a piece's look; rebuilt if a real model finishes loading. */
export function usePieceInstance(color: Color, type: PieceType): PieceInstance {
  const version = useSyncExternalStore(
    (fn) => assets.subscribe(fn),
    () => assets.version,
  );
  const instance = useMemo(() => assets.get(color, type).instantiate(), [color, type, version]);
  useEffect(() => () => instance.dispose(), [instance]);
  return instance;
}
