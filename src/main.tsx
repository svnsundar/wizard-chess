import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { assets } from './pieces/assets';
import { Gallery } from './ui/Gallery';
import gsap from 'gsap';
import { audio } from './audio/AudioManager';
import { bindAudio } from './audio/bindAudio';
import { installEndings } from './director/choreo/endings';
import { installSequences } from './director/choreo/sequences';
import { bindShake } from './fx/bindFx';
import { cameraCue } from './fx/cameraCue';
import { fxBus } from './fx/fxBus';
import { director, gameStore, sceneStore } from './runtime';
import './ui/hud.css';

installSequences(director);
installEndings(director);
bindShake();
bindAudio(sceneStore);

// Expose the stores for debugging in the browser console (and for automated checks).
Object.assign(globalThis, { wizardChess: { gameStore, sceneStore, director, assets, gsap, audio, fxBus, cameraCue } });

const gallery = new URLSearchParams(location.search).has('gallery');

createRoot(document.getElementById('root')!).render(
  <StrictMode>{gallery ? <Gallery /> : <App />}</StrictMode>,
);
