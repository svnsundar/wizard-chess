import { Bloom, BrightnessContrast, DepthOfField, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import { HalfFloatType } from 'three';
import type { QualityProfile } from './quality';

/**
 * Post-processing: ambient occlusion (contact darkening), bloom that only catches HDR
 * emitters (fire, runes, glowing eyes: everything else stays below the threshold),
 * subtle depth of field, ACES tone mapping, then vignette and film grain.
 */
export function PostFX({ quality }: { quality: QualityProfile }) {
  const p = quality.post;
  if (!p.enabled) return null;
  return (
    <EffectComposer multisampling={p.multisampling} frameBufferType={HalfFloatType} enableNormalPass={false}>
      <>{p.ao && <N8AO aoRadius={0.9} distanceFalloff={0.6} intensity={2.2} quality="medium" halfRes color="#0b0806" />}</>
      <>{p.bloom && <Bloom mipmapBlur luminanceThreshold={1.05} luminanceSmoothing={0.2} intensity={0.85} radius={0.7} levels={6} />}</>
      <>{p.dof && <DepthOfField target={[0, 0.4, 0]} worldFocusRange={9} bokehScale={2.2} />}</>
      {/* tone map first, so vignette and grain work on display-range colour */}
      <BrightnessContrast brightness={0.04} contrast={0.06} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.28} darkness={0.72} />
      <>{p.grain && <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.3} />}</>
    </EffectComposer>
  );
}
