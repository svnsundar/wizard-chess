import { fxBus } from './fxBus';
import { shake } from './shake';

/** How hard each kind of impact shakes the camera and the board. */
export const SHAKE = { footfall: 0.12, stomp: 0.36, stompTremor: 0.7, land: 0.55, sink: 0.22 };

export function bindShake(): () => void {
  return fxBus.subscribe((e) => {
    switch (e.type) {
      case 'footfall':
        shake.add(SHAKE.footfall * e.weight);
        break;
      case 'stomp':
        shake.add(SHAKE.stomp);
        shake.tremble(SHAKE.stompTremor);
        break;
      case 'land':
        shake.add(SHAKE.land);
        shake.tremble(0.35);
        break;
      case 'sink':
        shake.add(SHAKE.sink);
        break;
    }
  });
}
