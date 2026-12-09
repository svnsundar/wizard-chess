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
  | { type: 'sink'; x: number; z: number };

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
