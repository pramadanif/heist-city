import * as THREE from 'three';

/**
 * Splits instances into one InstancedMesh per square area. A single city-wide InstancedMesh can never be
 * culled, so every instance would be drawn in every pass (including the shadow map); per-area meshes let
 * the camera and the shadow frustum skip the areas they cannot see.
 */
export function chunkedInstances(geo: THREE.BufferGeometry, mat: THREE.Material, matrices: THREE.Matrix4[], opts: { colors?: THREE.Color[]; shadows?: boolean; size?: number } = {}) {
  const size = opts.size ?? 60;
  const buckets = new Map<string, number[]>();
  const p = new THREE.Vector3();
  matrices.forEach((m, i) => {
    p.setFromMatrixPosition(m);
    const k = `${Math.floor(p.x / size)}:${Math.floor(p.z / size)}`;
    let b = buckets.get(k); if (!b) { b = []; buckets.set(k, b); } b.push(i);
  });
  const group = new THREE.Group();
  for (const ids of buckets.values()) {
    const im = new THREE.InstancedMesh(geo, mat, ids.length);
    ids.forEach((id, j) => { im.setMatrixAt(j, matrices[id]); if (opts.colors) im.setColorAt(j, opts.colors[id]); });
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = opts.shadows ?? true; im.receiveShadow = true;
    group.add(im);
  }
  return group;
}
