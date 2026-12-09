import { Bloom, BrightnessContrast, DepthOfField, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { HalfFloatType, Vector3 } from 'three';
import type { DepthOfFieldEffect } from 'postprocessing';
import { cameraCue } from '../fx/cameraCue';
import type { QualityProfile } from './quality';

/**
 * Post-processing: ambient occlusion (contact darkening), bloom that only catches HDR
 * emitters (fire, runes, glowing eyes: everything else stays below the threshold),
 * subtle depth of field, ACES tone mapping, then vignette and film grain.
 */
const BOARD_FOCUS = new Vector3(0, 0.4, 0);
const focusTarget = new Vector3().copy(BOARD_FOCUS);

/** During a dramatic shot (a capture, checkmate) the focus pulls in and the background melts away. */
function useDramaticFocus() {
  const ref = useRef<DepthOfFieldEffect>(null);
  const bokeh = useRef(2.2);
  useFrame((_, dt) => {
    const e = ref.current;
    if (!e) return;
    const shot = cameraCue.shot;
    const k = 1 - Math.exp(-dt * 3);
    const want = shot ? focusTarget.set(...shot.focus) : BOARD_FOCUS;
    e.target = (e.target ?? new Vector3().copy(BOARD_FOCUS)).lerp(want, k);
    bokeh.current += ((shot ? 4.5 : 2.2) - bokeh.current) * k;
    e.bokehScale = bokeh.current;
  });
  return ref;
}

export function PostFX({ quality }: { quality: QualityProfile }) {
  const p = quality.post;
  const dof = useDramaticFocus();
  if (!p.enabled) return null;
  return (
    <EffectComposer multisampling={p.multisampling} frameBufferType={HalfFloatType} enableNormalPass={false}>
      <>{p.ao && <N8AO aoRadius={0.9} distanceFalloff={0.6} intensity={2.2} quality="medium" halfRes color="#0b0806" />}</>
      <>{p.bloom && <Bloom mipmapBlur luminanceThreshold={1.05} luminanceSmoothing={0.2} intensity={0.85} radius={0.7} levels={6} />}</>
      <>{p.dof && <DepthOfField ref={dof} target={[0, 0.4, 0]} worldFocusRange={9} bokehScale={2.2} />}</>
      {/* tone map first, so vignette and grain work on display-range colour */}
      <BrightnessContrast brightness={0.04} contrast={0.06} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.28} darkness={0.72} />
      <>{p.grain && <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.3} />}</>
    </EffectComposer>
  );
}
