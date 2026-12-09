import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { assets } from './pieces/assets';
import { Gallery } from './ui/Gallery';
import { installSimpleSequences } from './director/motion';
import { director, gameStore, sceneStore } from './runtime';
import './ui/hud.css';

installSimpleSequences(director);

// Expose the stores for debugging in the browser console (and for automated checks).
Object.assign(globalThis, { wizardChess: { gameStore, sceneStore, director, assets } });

const gallery = new URLSearchParams(location.search).has('gallery');

createRoot(document.getElementById('root')!).render(
  <StrictMode>{gallery ? <Gallery /> : <App />}</StrictMode>,
);
