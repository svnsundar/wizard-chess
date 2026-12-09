import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { assets } from './pieces/assets';
import gsap from 'gsap';
import { audio } from './audio/AudioManager';
import { bindAudio } from './audio/bindAudio';
import { installEndings } from './director/choreo/endings';
import { installSequences } from './director/choreo/sequences';
import { bindShake } from './fx/bindFx';
import { cameraCue } from './fx/cameraCue';
import { fxBus } from './fx/fxBus';
import { director, gameStore, netStore, sceneStore } from './runtime';
import './ui/hud.css';
import { bindTwoDeviceFlow, showTitle } from './ui/flow';
import { joinCodeFromUrl } from './ui/TitleScreen';
import { dormancy } from './pieces/dormancy';

installSequences(director);
installEndings(director);
bindShake();
bindAudio(sceneStore, gameStore);

// Expose the stores for debugging in the browser console (and for automated checks).
Object.assign(globalThis, { wizardChess: { gameStore, sceneStore, netStore, director, assets, gsap, audio, fxBus, cameraCue, dormancy } });

// the piece gallery is a development view: load it only when asked for
const Gallery = lazy(() => import('./ui/Gallery').then((m) => ({ default: m.Gallery })));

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

// Two devices: a scanned QR code or shared link joins straight away; otherwise a device
// that was in a game (and was reloaded, or the phone dropped the tab) goes back to it.
if (!gallery) {
  bindTwoDeviceFlow();
  const code = joinCodeFromUrl();
  if (code) {
    netStore.getState().join(code);
    const url = new URL(location.href);
    url.searchParams.delete('join');
    history.replaceState(null, '', url);
  } else netStore.getState().resume({ quiet: true });
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

const root = document.getElementById('root')!;
if (!webglAvailable()) {
  root.innerHTML =
    '<div class="boot"><h1>Wizard Chess</h1><p style="animation:none">This browser can’t show 3D graphics (WebGL is off or unsupported). Try an up-to-date Chrome, Edge, Firefox or Safari.</p></div>';
} else {
  createRoot(root).render(
    <StrictMode>
      {gallery ? (
        <Suspense fallback={null}>
          <Gallery />
        </Suspense>
      ) : (
        <App />
      )}
    </StrictMode>,
  );
}
