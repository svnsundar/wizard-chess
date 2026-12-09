import type { SceneStore } from '../director/sceneStore';
import type { GameStore } from '../engine/gameStore';
import { fxBus } from '../fx/fxBus';
import { audio } from './AudioManager';
import { musicMoodFor } from './music';

/**
 * Turn fx events into sounds, keep the buses in step with the settings, and let the
 * music follow the game (title, calm play, check, the ending).
 */
export function bindAudio(scene: SceneStore, game: GameStore): () => void {
  const apply = () => {
    const s = scene.getState().settings;
    audio.setVolumes({ music: s.musicVolume, sfx: s.sfxVolume, muted: s.muted });
  };
  apply();
  const mood = () => {
    const sc = scene.getState();
    const g = game.getState();
    audio.setMusicMood(
      musicMoodFor({ screen: sc.screen, ending: sc.ending, inCheck: g.status.inCheck, result: g.result, mode: g.mode, humanColor: g.humanColor }),
    );
  };
  mood();
  const offScene = scene.subscribe((s, prev) => {
    if (s.settings !== prev.settings) apply();
    if (s.screen !== prev.screen || s.ending !== prev.ending) mood();
  });
  const offGame = game.subscribe(mood);
  const onVisibility = () => audio.setHidden(document.hidden);
  document.addEventListener('visibilitychange', onVisibility);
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
      case 'swing':
        audio.play('swing', { x: e.x, amount: e.heavy ? 1.4 : 1 });
        break;
      case 'impact':
        audio.play(`impact-${e.kind}`, { x: e.x, amount: e.power });
        break;
      case 'graze':
        audio.play('graze', { x: e.x });
        break;
      case 'charge':
        audio.play('charge', { x: e.x });
        break;
      case 'shatter':
        if (!e.far) audio.play('shatter', { x: e.x, amount: Math.min(1.3, e.power) });
        break;
      case 'topple':
        audio.play('topple', { x: e.x });
        break;
      case 'drag':
        audio.play('scrape', { x: e.x, duration: e.duration, gain: 1.3 });
        break;
      case 'fall':
        audio.play('fall', { x: e.x, gain: 0.8 });
        break;
      case 'crack':
        audio.play('crack', { x: e.x });
        break;
      case 'promote':
        audio.play('promote', { x: e.x });
        break;
      case 'check':
        audio.play('rumble', { x: e.x });
        break;
      case 'doom':
        audio.play('doom', { x: e.x });
        break;
      case 'crumble':
        audio.play('crumble', { x: e.x });
        break;
      case 'yield':
        audio.play('yield', { x: e.x });
        break;
    }
  });
  // Browsers only allow audio after a user gesture.
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  return () => {
    offScene();
    offGame();
    offFx();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
}
