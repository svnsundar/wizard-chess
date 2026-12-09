import { useEffect } from 'react';
import { handleKey } from './input/selection';
import { director, gameStore, sceneStore } from './runtime';
import { GameScene } from './scene/GameScene';
import { Hud } from './ui/Hud';

export function App() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (handleKey({ game: gameStore, scene: sceneStore, director }, e.key)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="app">
      <GameScene />
      <Hud />
    </div>
  );
}
