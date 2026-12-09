import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useScene } from '../runtime';

/**
 * The optional frame-rate readout (Settings → Show frame rate): frames per second,
 * the worst frame time, the quality level and the renderer's draw calls and triangles,
 * written straight into a small DOM element twice a second (no React re-renders).
 */
export function PerfStats() {
  const on = useScene((s) => s.settings.showFps);
  const quality = useScene((s) => s.settings.quality);
  const auto = useScene((s) => s.settings.qualityAuto);
  const gl = useThree((s) => s.gl);
  const dpr = useThree((s) => s.viewport.dpr);
  const el = useRef<HTMLDivElement | null>(null);
  const acc = useRef({ frames: 0, time: 0, worst: 0, calls: 0, tris: 0 });

  useEffect(() => {
    if (!on) return;
    const div = document.createElement('div');
    div.className = 'perf-stats';
    div.dataset.testid = 'perf-stats';
    document.body.appendChild(div);
    el.current = div;
    return () => {
      div.remove();
      el.current = null;
    };
  }, [on]);

  useFrame((_, dt) => {
    const a = acc.current;
    if (!el.current) return;
    a.frames++;
    a.time += dt;
    a.worst = Math.max(a.worst, dt);
    a.calls = Math.max(a.calls, gl.info.render.calls);
    a.tris = Math.max(a.tris, gl.info.render.triangles);
    if (a.time < 0.5) return;
    const fps = a.frames / a.time;
    el.current.textContent = `${fps.toFixed(0)} fps · worst ${(a.worst * 1000).toFixed(0)} ms · ${quality}${auto ? ' (auto)' : ''} · ${dpr.toFixed(2)}x · ${a.calls} draws · ${(a.tris / 1000).toFixed(0)}k tris`;
    el.current.classList.toggle('slow', fps < 45);
    acc.current = { frames: 0, time: 0, worst: 0, calls: 0, tris: 0 };
  });
  return null;
}
