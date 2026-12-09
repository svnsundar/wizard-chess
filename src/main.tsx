import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { installSimpleSequences } from './director/motion';
import { director, gameStore, sceneStore } from './runtime';
import './ui/hud.css';

installSimpleSequences(director);

// Expose the stores for debugging in the browser console (and for automated checks).
Object.assign(globalThis, { wizardChess: { gameStore, sceneStore, director } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
