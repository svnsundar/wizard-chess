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
import { showTitle } from './ui/flow';
import { dormancy } from './pieces/dormancy';

installSequences(director);
installEndings(director);
bindShake();
bindAudio(sceneStore);

// Expose the stores for debugging in the browser console (and for automated checks).
Object.assign(globalThis, { wizardChess: { gameStore, sceneStore, director, assets, gsap, audio, fxBus, cameraCue, dormancy } });

const params = new URLSearchParams(location.search);
const gallery = params.has('gallery');

// the cinematic captures setting steers the choreography's camera
const syncCinematic = () => (cameraCue.cinematicCaptures = sceneStore.getState().settings.cinematicCaptures);
syncCinematic();
sceneStore.subscribe((s, prev) => {
  if (s.settings !== prev.settings) syncCinematic();
});

// the title screen, unless skipped (?notitle, for quick testing)
if (!gallery && !params.has('notitle')) showTitle();

createRoot(document.getElementById('root')!).render(
  <StrictMode>{gallery ? <Gallery /> : <App />}</StrictMode>,
);
