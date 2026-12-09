import { useEffect } from 'react';
import { handleKey } from './input/selection';
import { director, gameStore, sceneStore } from './runtime';
import { GameScene } from './scene/GameScene';
import { Hud } from './ui/Hud';
import { SettingsPanel } from './ui/SettingsPanel';
import { TitleScreen } from './ui/TitleScreen';
import { VoiceControl } from './ui/VoiceControl';
import { skipWaking } from './ui/flow';

export function App() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (skipWaking()) {
        e.preventDefault();
        return;
      }
      if (e.key === 'Escape' && sceneStore.getState().settingsOpen) {
        sceneStore.getState().openSettings(false);
        return;
      }
      if (handleKey({ game: gameStore, scene: sceneStore, director }, e.key)) e.preventDefault();
    };
    const onDown = () => skipWaking();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, []);
  return (
    // the right mouse button belongs to "show me how it moves", not the browser menu
    <div className="app" onContextMenu={(e) => e.preventDefault()}>
      <GameScene />
      <Hud />
      <TitleScreen />
      <VoiceControl />
      <SettingsPanel />
    </div>
  );
}
