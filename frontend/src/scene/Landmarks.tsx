// Eiffel Tower and Arc de Triomphe (Codriver open landmark library, CC BY 4.0).
// The models are meshopt-compressed, metric, and baked to their real-world heading.
import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { preloadAsset, useAsset } from './assets';
import { usePbr } from './Landscape';
import * as THREE from 'three';
import { ARC, EIFFEL, MONUMENTS } from '../game/world';
import { useGame } from '../game/store';

const EIFFEL_URL = '/models/paris/landmarks/paris-tour-eiffel-near.glb';
const ARC_URL = '/models/paris/landmarks/paris-arc-de-triomphe-near.glb';
const ARC_BAKED_HEADING = 1.12835536; // from the asset manifest

/** Projects a stone texture from world space (the landmark models ship without UVs). */
function triplanar(m: THREE.MeshStandardMaterial, tex: THREE.Texture, scale: number) {
  m.onBeforeCompile = s => {
    s.uniforms.uStone = { value: tex }; s.uniforms.uScale = { value: scale };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTriPos; varying vec3 vTriNrm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTriPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vTriNrm = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uStone; uniform float uScale; varying vec3 vTriPos; varying vec3 vTriNrm;')
      .replace('#include <map_fragment>', `
        vec3 bw = pow(abs(vTriNrm), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 tri = texture2D(uStone, vTriPos.zy * uScale).rgb * bw.x + texture2D(uStone, vTriPos.xz * uScale).rgb * bw.y + texture2D(uStone, vTriPos.xy * uScale).rgb * bw.z;
        diffuseColor.rgb *= tri * 1.25;`);
  };
  m.customProgramCacheKey = () => 'triplanar-stone';
}

function useRestyled(url: string, restyle: (m: THREE.MeshStandardMaterial) => void, stone?: THREE.Texture) {
  const { scene } = useAsset(url);
  return useMemo(() => {
    const root = scene.clone(true);
    root.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true; mesh.receiveShadow = true;
      const src = mesh.material as THREE.MeshStandardMaterial;
      const m = src.clone(); restyle(m);
      if (stone && !/glass|window|roof|dome|gold|statue/i.test(m.name)) triplanar(m, stone, 0.33);
      mesh.material = m;
    });
    return root;
  }, [scene, restyle, stone]);
}

const EIFFEL_H = 300; // metres, used for the floodlight falloff
const eiffelStyle = (m: THREE.MeshStandardMaterial) => {
  // dark bronze paint, floodlit gold from inside the lattice: bright at the feet, fading toward the summit
  if (/glass/i.test(m.name)) { m.color.set('#ffd9a6'); m.emissive.set('#ffb15a'); m.emissiveIntensity = 0.9; return; }
  m.color.set(/trim|roof/i.test(m.name) ? '#4a3424' : '#5a3f2b');
  m.metalness = 0.7; m.roughness = 0.42;
  m.emissive.set('#e08a3a'); m.emissiveIntensity = 0.2;
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vEH;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvEH = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEH;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float hk = clamp(vEH / ${EIFFEL_H.toFixed(1)}, 0.0, 1.0);
        totalEmissiveRadiance *= mix(1.5, 0.35, hk) * (0.55 + 0.45 * abs(vNormal.y));`);
  };
  m.customProgramCacheKey = () => 'eiffel-floodlit';
};
const arcStyle = (m: THREE.MeshStandardMaterial) => {
  m.color.set(/relief/i.test(m.name) ? '#d8ccb6' : '#e6dac4');
  m.metalness = 0; m.roughness = 0.85;
};

const stoneStyle = (m: THREE.MeshStandardMaterial) => {
  if (/glass|window/i.test(m.name)) { m.color.set('#3a4656'); m.metalness = 0.5; m.roughness = 0.2; return; }
  if (/roof|dome|lead/i.test(m.name)) { m.color.set('#7d8794'); m.metalness = 0.4; m.roughness = 0.5; return; }
  if (/gold|statue/i.test(m.name)) { m.color.set('#c9a24a'); m.metalness = 0.8; m.roughness = 0.35; return; }
  m.color.set(/trim|relief/i.test(m.name) ? '#efe6d6' : '#e6dac4'); m.metalness = 0; m.roughness = 0.85;
};

function useStone() {
  const t = useTexture('/textures/white_sandstone_blocks_02/white_sandstone_blocks_02_diff_1k.jpg');
  return useMemo(() => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.colorSpace = THREE.SRGBColorSpace; c.needsUpdate = true; return c; }, [t]);
}

function Monument({ id, x, z, y, rot }: { id: string; x: number; z: number; y: number; rot: number }) {
  const model = useRestyled(`/models/paris/landmarks/paris-${id}-near.glb`, stoneStyle, useStone());
  return <primitive object={model} position={[x, y, z]} rotation-y={rot} />;
}

/** Butte Montmartre: a low grassy hill for the Sacré-Cœur to stand on. */
function Montmartre() {
  const m = MONUMENTS.find(v => v.id === 'sacre-coeur')!;
  const grass = usePbr('leafy_grass', [90, 12], { normalScale: 0.8 });
  return (
    <mesh position={[m.x, -2, m.z]} scale={[1, 0.4, 1]} receiveShadow>
      <sphereGeometry args={[100, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshStandardMaterial {...grass} color="#bdb69c" />
    </mesh>
  );
}

/**
 * The tower's own night show: thousands of small golden bulbs along the lattice that burst into white
 * sparkles for a few seconds every half minute, and the rotating searchlight on the summit.
 */
function EiffelLights({ model }: { model: THREE.Object3D }) {
  const { points, top } = useMemo(() => {
    model.updateMatrixWorld(true);
    const inv = model.matrixWorld.clone().invert();
    const verts: number[] = []; let top = 0;
    const v = new THREE.Vector3();
    model.traverse(o => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      const pos = mesh.geometry.attributes.position, m = mesh.matrixWorld.clone().premultiply(inv);
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m); top = Math.max(top, v.y); if (Math.random() < 0.03) verts.push(v.x, v.y, v.z); }
    });
    const n = Math.min(3500, verts.length / 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts.slice(0, n * 3), 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => Math.random() * 100), 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: { uTime: { value: 0 }, uScale: { value: 900 } },
      vertexShader: /* glsl */`
        attribute float seed; uniform float uTime; uniform float uScale; varying float vF; varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float show = step(mod(uTime, 30.0), 6.0);                       // sparkle for 6 s every 30 s
          vF = show * step(0.86, fract(sin(seed * 12.9898 + floor(uTime * 9.0)) * 43758.5453));
          vA = 0.35 + 0.15 * sin(uTime * 2.0 + seed);
          gl_PointSize = (0.9 + vF * 1.6) * uScale / -mv.z;
        }`,
      fragmentShader: /* glsl */`
        varying float vF; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.0, d);
          vec3 warm = vec3(3.0, 1.8, 0.7), white = vec3(4.0, 4.0, 4.4);
          gl_FragColor = vec4(mix(warm, white, vF), a * mix(vA, 1.0, vF));
        }`,
    });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false;
    return { points: pts, top };
  }, [model]);
  const beam = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec2 vUv; void main(){ gl_FragColor = vec4(vec3(1.0, 0.92, 0.75), 0.22 * pow(vUv.y, 2.5)); }',
  }), []);
  const spin = useMemo(() => new THREE.Group(), []);
  useFrame(({ clock }) => {
    (points.material as THREE.ShaderMaterial).uniforms.uTime.value = clock.elapsedTime;
    spin.rotation.y = clock.elapsedTime * 0.5;
    // the sweeping beams are huge additive cones: lovely in the briefing, too costly to sweep over the camera in play
    spin.visible = useGame.getState().camMode === 'prologue';
  });
  return (
    <>
      <primitive object={points} />
      <group position={[0, top - 2, 0]}>
        <primitive object={spin}>
          {[0, Math.PI].map(r => (
            <mesh key={r} material={beam} rotation={[0, r, Math.PI / 2 - 0.06]} position={[Math.cos(r) * 160, 0, -Math.sin(r) * 160]}>
              <coneGeometry args={[9, 320, 16, 1, true]} />
            </mesh>
          ))}
        </primitive>
      </group>
    </>
  );
}

export function Landmarks() {
  const eiffel = useRestyled(EIFFEL_URL, eiffelStyle);
  const arc = useRestyled(ARC_URL, arcStyle, useStone());
  return (
    <>
      <group position={[EIFFEL.x, 0, EIFFEL.z]} rotation-y={EIFFEL.heading}>
        <primitive object={eiffel} />
        <EiffelLights model={eiffel} />
      </group>
      {/* undo the baked real-world heading so the arch passage frames the avenue */}
      <primitive object={arc} position={[ARC.x, 0.255, ARC.z]} rotation-y={-ARC_BAKED_HEADING + ARC.heading} scale={ARC.scale} />
      {MONUMENTS.map(m => <Monument key={m.id} {...m} />)}
      <Montmartre />
    </>
  );
}

preloadAsset(EIFFEL_URL);
preloadAsset(ARC_URL);
MONUMENTS.forEach(m => preloadAsset(`/models/paris/landmarks/paris-${m.id}-near.glb`));
