import * as THREE from 'three';

/**
 * A coat of dust on a dormant statue: pale grime settling on everything that faces up,
 * matt and dull, the metal sheen gone. Each statue gets its own material copies only
 * while it is dusty, so every piece can shake its coat off at its own moment; once it is
 * clean it goes back to the shared side materials.
 */
const DUST = new THREE.Color('#8f887c');

function patch(material: THREE.MeshStandardMaterial, uniform: { value: number }) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDust = uniform;
    shader.uniforms.uDustColor = { value: DUST };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vDustUp;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvDustUp = normalize(mat3(modelMatrix) * objectNormal).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vDustUp;\nuniform float uDust;\nuniform vec3 uDustColor;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float dustCoat = uDust * (0.4 + 0.6 * smoothstep(-0.15, 0.75, vDustUp));
        diffuseColor.rgb = mix(diffuseColor.rgb, uDustColor * (0.75 + 0.25 * vDustUp), dustCoat * 0.82);`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, dustCoat);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - dustCoat;');
  };
  material.customProgramCacheKey = () => 'wizard-dust-coat';
}

export interface DustCoat {
  /** 0 = clean (shared materials), 1 = fully dust-covered. */
  set(amount: number): void;
  dispose(): void;
}

export function dustCoat(root: THREE.Object3D): DustCoat {
  const uniform = { value: 0 };
  let swapped: { mesh: THREE.Mesh; original: THREE.Material | THREE.Material[] }[] | null = null;
  const clones = new Map<THREE.Material, THREE.Material>();

  const coat = (m: THREE.Material): THREE.Material => {
    if (!(m instanceof THREE.MeshStandardMaterial)) return m;
    let c = clones.get(m);
    if (!c) {
      const copy = m.clone();
      patch(copy, uniform);
      clones.set(m, copy);
      c = copy;
    }
    return c;
  };

  const restore = () => {
    if (!swapped) return;
    for (const s of swapped) s.mesh.material = s.original;
    swapped = null;
    for (const c of clones.values()) c.dispose();
    clones.clear();
  };

  return {
    set(amount) {
      uniform.value = amount;
      if (amount <= 0.001) {
        restore();
        return;
      }
      if (swapped) return;
      swapped = [];
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        swapped!.push({ mesh, original: mesh.material });
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(coat) : coat(mesh.material);
      });
    },
    dispose: restore,
  };
}
