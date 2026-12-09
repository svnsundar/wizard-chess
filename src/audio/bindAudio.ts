import type { SceneStore } from '../director/sceneStore';
import { fxBus } from '../fx/fxBus';
import { audio } from './AudioManager';

/** Turn fx events into sounds and keep the buses in step with the settings. */
export function bindAudio(scene: SceneStore): () => void {
  const apply = () => {
    const s = scene.getState().settings;
    audio.setVolumes({ music: s.musicVolume, sfx: s.sfxVolume, muted: s.muted });
  };
  apply();
  const offScene = scene.subscribe((s, prev) => {
    if (s.settings !== prev.settings) apply();
  });
  const offFx = fxBus.subscribe((e) => {
    switch (e.type) {
      case 'footfall':
        audio.play('footstep', { x: e.x, amount: e.weight });
        break;
      case 'stomp':
        audio.play('stomp', { x: e.x });
        break;
      case 'land':
        audio.play('land', { x: e.x });
        break;
      case 'glide':
        audio.play('scrape', { x: e.x, duration: e.duration / 1000 / Math.max(0.5, scene.getState().settings.animSpeed) });
        break;
      case 'turn':
        audio.play('grind', { x: e.x, amount: Math.min(1, e.amount / Math.PI) });
        break;
      case 'lift':
        audio.play('lift', { x: e.x });
        break;
      case 'hover':
        audio.play('hover', { x: e.x });
        break;
      case 'sift':
        audio.play('sift', { x: e.x });
        break;
      case 'sink':
        audio.play('sink', { x: e.x });
        break;
    }
  });
  // Browsers only allow audio after a user gesture.
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  return () => {
    offScene();
    offFx();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
}
