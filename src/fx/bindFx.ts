import { cameraCue } from './cameraCue';
import { fxBus } from './fxBus';
import { mood } from './mood';
import { hitStop } from './hitStop';
import { shake } from './shake';

/** How hard each kind of impact shakes the camera and the board. */
export const SHAKE = { footfall: 0.12, stomp: 0.36, stompTremor: 0.7, land: 0.55, sink: 0.22, impact: 0.5, shatter: 0.25, topple: 0.3, fall: 0.18 };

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
      case 'impact':
        shake.add(SHAKE.impact * e.power);
        shake.tremble(0.3 * e.power);
        break;
      case 'shatter':
        if (!e.far) shake.add(SHAKE.shatter);
        break;
      case 'topple':
        shake.add(SHAKE.topple);
        break;
      case 'fall':
        shake.add(SHAKE.fall);
        break;
      case 'check':
        mood.flare(0.9);
        cameraCue.pushIn(1);
        shake.tremble(0.25);
        break;
      case 'doom':
        mood.flare(1);
        shake.add(0.45);
        shake.tremble(0.6);
        break;
      case 'crumble':
        shake.add(0.3);
        break;
      case 'promote':
        shake.add(0.28);
        break;
      case 'hitstop':
        hitStop.trigger(e.ms);
        break;
    }
  });
}
