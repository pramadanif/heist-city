// Eiffel Tower and Arc de Triomphe (Codriver open landmark library, CC BY 4.0).
// The models are meshopt-compressed, metric, and baked to their real-world heading.
import { useMemo } from 'react';
import { preloadAsset, useAsset } from './assets';
import * as THREE from 'three';
import { ARC, EIFFEL, MONUMENTS } from '../game/world';

const EIFFEL_URL = '/models/paris/landmarks/paris-tour-eiffel-near.glb';
const ARC_URL = '/models/paris/landmarks/paris-arc-de-triomphe-near.glb';
const ARC_BAKED_HEADING = 1.12835536; // from the asset manifest

function useRestyled(url: string, restyle: (m: THREE.MeshStandardMaterial) => void) {
  const { scene } = useAsset(url);
  return useMemo(() => {
    const root = scene.clone(true);
    root.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true; mesh.receiveShadow = true;
      const src = mesh.material as THREE.MeshStandardMaterial;
      const m = src.clone(); restyle(m); mesh.material = m;
    });
    return root;
  }, [scene, restyle]);
}

const eiffelStyle = (m: THREE.MeshStandardMaterial) => {
  // "Eiffel Tower brown": a bronze-toned paint that glows warm at golden hour
  if (/glass/i.test(m.name)) { m.color.set('#ffd9a6'); m.emissive.set('#ff9f4a'); m.emissiveIntensity = 0.4; return; }
  m.color.set(/trim|roof/i.test(m.name) ? '#6e5240' : '#86644b');
  m.metalness = 0.55; m.roughness = 0.55;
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

function Monument({ id, x, z, y, rot }: { id: string; x: number; z: number; y: number; rot: number }) {
  const model = useRestyled(`/models/paris/landmarks/paris-${id}-near.glb`, stoneStyle);
  return <primitive object={model} position={[x, y, z]} rotation-y={rot} />;
}

/** Butte Montmartre: a low green hill for the Sacré-Cœur to stand on. */
function Montmartre() {
  const m = MONUMENTS.find(v => v.id === 'sacre-coeur')!;
  return (
    <mesh position={[m.x, -2, m.z]} scale={[1, 0.4, 1]} receiveShadow>
      <sphereGeometry args={[100, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshStandardMaterial color="#7f9a63" roughness={1} />
    </mesh>
  );
}

export function Landmarks() {
  const eiffel = useRestyled(EIFFEL_URL, eiffelStyle);
  const arc = useRestyled(ARC_URL, arcStyle);
  return (
    <>
      <primitive object={eiffel} position={[EIFFEL.x, 0, EIFFEL.z]} rotation-y={EIFFEL.heading} />
      {/* undo the baked real-world heading so the arch passage frames the avenue */}
      <primitive object={arc} position={[ARC.x, 0.24, ARC.z]} rotation-y={-ARC_BAKED_HEADING + ARC.heading} scale={ARC.scale} />
      {MONUMENTS.map(m => <Monument key={m.id} {...m} />)}
      <Montmartre />
    </>
  );
}

preloadAsset(EIFFEL_URL);
preloadAsset(ARC_URL);
MONUMENTS.forEach(m => preloadAsset(`/models/paris/landmarks/paris-${m.id}-near.glb`));
