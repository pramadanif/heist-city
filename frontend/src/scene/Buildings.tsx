// Haussmann-style blocks: limestone ashlar facades, tall French windows with stone surrounds,
// wrought-iron balconies on the 2nd and top floors, slate mansard roofs with dormers and chimneys.
// Every repeated detail is one InstancedMesh; bodies are individual rounded meshes.
import { useMemo } from 'react';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import { CITY, FLOOR_H, GROUND_H, MANSARD_H, SLAB, type BuildingSpec } from '../game/cityGen';
import type { Side } from '../game/world';
import { usePbr } from './Landscape';
import { chunkedInstances } from './chunk';

interface Facade { o: THREE.Vector3; n: THREE.Vector3; t: THREE.Vector3; width: number; rot: number }
export function facade(b: BuildingSpec, side: Side): Facade {
  switch (side) {
    case 'S': return { o: new THREE.Vector3(b.x, 0, b.z + b.d / 2), n: new THREE.Vector3(0, 0, 1), t: new THREE.Vector3(1, 0, 0), width: b.w, rot: 0 };
    case 'N': return { o: new THREE.Vector3(b.x, 0, b.z - b.d / 2), n: new THREE.Vector3(0, 0, -1), t: new THREE.Vector3(-1, 0, 0), width: b.w, rot: Math.PI };
    case 'E': return { o: new THREE.Vector3(b.x + b.w / 2, 0, b.z), n: new THREE.Vector3(1, 0, 0), t: new THREE.Vector3(0, 0, -1), width: b.d, rot: Math.PI / 2 };
    case 'W': return { o: new THREE.Vector3(b.x - b.w / 2, 0, b.z), n: new THREE.Vector3(-1, 0, 0), t: new THREE.Vector3(0, 0, 1), width: b.d, rot: -Math.PI / 2 };
  }
}

type Batch = { m: THREE.Matrix4[]; c: THREE.Color[] };
const batch = (): Batch => ({ m: [], c: [] });
const tmpO = new THREE.Object3D();
function put(bt: Batch, f: Facade, u: number, y: number, out: number, sx: number, sy: number, sz: number, color = '#ffffff', tilt = 0) {
  tmpO.position.copy(f.o).addScaledVector(f.t, u).addScaledVector(f.n, out); tmpO.position.y = y;
  tmpO.rotation.set(0, f.rot, 0); tmpO.rotateX(tilt); tmpO.scale.set(sx, sy, sz); tmpO.updateMatrix();
  bt.m.push(tmpO.matrix.clone()); bt.c.push(new THREE.Color(color));
}
function putAt(bt: Batch, x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, color = '#ffffff') {
  tmpO.position.set(x, y, z); tmpO.rotation.set(0, ry, 0); tmpO.scale.set(sx, sy, sz); tmpO.updateMatrix();
  bt.m.push(tmpO.matrix.clone()); bt.c.push(new THREE.Color(color));
}
function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, bt: Batch, shadows = true) {
  return chunkedInstances(geo, mat, bt.m, { colors: bt.c, shadows });
}

/** Wrought-iron railing drawn into an alpha texture: rails, balusters and scrolls. */
function railingTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#ffffff'; g.lineCap = 'round';
  g.lineWidth = 9; g.beginPath(); g.moveTo(0, 8); g.lineTo(256, 8); g.moveTo(0, 122); g.lineTo(256, 122); g.stroke();
  g.lineWidth = 4;
  for (let x = 16; x < 256; x += 32) {
    g.beginPath(); g.moveTo(x, 8); g.lineTo(x, 122); g.stroke();
    g.beginPath(); g.arc(x + 16, 46, 11, Math.PI * 0.2, Math.PI * 1.8); g.stroke();
    g.beginPath(); g.arc(x + 16, 84, 11, Math.PI * 1.2, Math.PI * 0.8); g.stroke();
    g.beginPath(); g.moveTo(x + 16, 57); g.lineTo(x + 16, 73); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t;
}

const AWNINGS = ['#8c1c23', '#2a2d33', '#1d2a44', '#6b1f2a', '#a8452a', '#3b3b3b'];

// Parisian shop fascias: name, panel paint, lettering colour
const SHOPS = [
  ['Bakery', '#6b1f2a', '#e8c983'], ['Pharmacy', '#f3efe6', '#8c1c23'], ['Corner Café', '#2a2d33', '#e8c983'],
  ['Bookshop', '#1d2a44', '#efe6d2'], ['Cheese Shop', '#7a5a1e', '#f6efe3'], ['Newsagent', '#8c1c23', '#f6efe3'],
  ['Pastry Shop', '#f1d9d2', '#6b1f2a'], ['Florist', '#6b4a2a', '#f6efe3'], ['Bistro', '#2b2b2b', '#e8c983'],
  ['Wine Shop', '#4a1f2a', '#e8c983'], ['Chocolates', '#3b2418', '#e8c983'], ['Brasserie', '#1d2a44', '#e8c983'],
] as const;

/** What you see through a shop window: warm light, shelves of goods, a counter and a few silhouettes. */
function shopInteriorTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 256); grd.addColorStop(0, '#6b4a33'); grd.addColorStop(0.5, '#a9784f'); grd.addColorStop(1, '#4a3324');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 4; i++) { // pendant lights
    const x = 64 + i * 128, rg = g.createRadialGradient(x, 30, 2, x, 30, 90);
    rg.addColorStop(0, 'rgba(255,230,180,.95)'); rg.addColorStop(1, 'rgba(255,200,140,0)'); g.fillStyle = rg; g.fillRect(x - 90, 0, 180, 140);
  }
  const goods = ['#c8322b', '#f2c14e', '#e9e3d5', '#2a5a8a', '#7a5a1e', '#efe6d2', '#8c1c23', '#d9b45a', '#3b2418'];
  for (let shelf = 0; shelf < 4; shelf++) {
    const y = 60 + shelf * 40;
    g.fillStyle = '#3a2a1e'; g.fillRect(20, y + 26, 472, 5);
    for (let x = 26; x < 486; x += 10 + Math.random() * 10) {
      const h = 10 + Math.random() * 16; g.fillStyle = goods[(Math.random() * goods.length) | 0];
      g.fillRect(x, y + 26 - h, 6 + Math.random() * 6, h);
    }
  }
  g.fillStyle = '#2b1d14'; g.fillRect(300, 196, 180, 60); g.fillStyle = '#d9b45a'; g.fillRect(300, 196, 180, 4);
  g.fillStyle = 'rgba(30,22,18,.75)'; // two shoppers
  for (const x of [120, 230]) { g.beginPath(); g.ellipse(x, 176, 14, 16, 0, 0, Math.PI * 2); g.fill(); g.fillRect(x - 18, 190, 36, 66); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function signTexture(name: string, bg: string, fg: string) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 112;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, 768, 112);
  g.strokeStyle = fg; g.globalAlpha = 0.6; g.lineWidth = 3; g.strokeRect(10, 10, 748, 92); g.globalAlpha = 1;
  g.fillStyle = fg; g.font = 'italic 700 64px "Playfair Display", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 384, 60);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function Buildings() {
  const stone = usePbr('white_sandstone_blocks_02', [5, 6], { normalScale: 0.9 });
  const stoneBase = usePbr('white_sandstone_blocks_02', [5, 1.4], { normalScale: 1.1 });
  const slate = usePbr('roof_slates_03', [10, 2], { normalScale: 1.0 });

  const { meshes, bodies } = useMemo(() => {
    let seed = 11; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const signs = SHOPS.map(() => batch());
    const glass = batch(), lit = batch(), surround = batch(), ledge = batch(), rail = batch(), shop = batch(), shopFrame = batch(),
      awning = batch(), crossGlow = batch(), dormer = batch(), dormerRoof = batch(), chimney = batch(), pot = batch();

    for (const b of CITY) {
      const sides: Side[] = b.far ? [b.front] : ['N', 'S', 'E', 'W'];
      const yTop = SLAB + b.h;
      for (const side of sides) {
        const f = facade(b, side);
        const isFront = side === b.front || (b.c === 0 && side === 'W');
        const usable = f.width - 3.2;
        const count = Math.max(3, Math.round(usable / 3.1));
        const step = usable / count;
        const us = Array.from({ length: count }, (_, i) => -usable / 2 + step * (i + 0.5));
        // upper floors: tall French windows
        for (let fl = 1; fl < b.floors; fl++) {
          const yc = SLAB + GROUND_H + (fl - 1) * FLOOR_H + FLOOR_H * 0.5 + 0.1;
          const continuous = fl === 1 || fl === b.floors - 1;
          for (const u of us) {
            put(surround, f, u, yc + 0.05, 0.0, 1.7, 2.75, 0.16, '#f6efe2');
            put(rand() < 0.32 ? lit : glass, f, u, yc, 0.085, 1.18, 2.35, 1); // a third of the flats are lit at blue hour
            put(surround, f, u, yc, 0.1, 0.06, 2.35, 0.04, '#e8dfd2');
            put(surround, f, u, yc + 0.55, 0.1, 1.18, 0.05, 0.04, '#e8dfd2');
            if (fl === 1) put(ledge, f, u, yc + 1.55, 0.2, 2.0, 0.2, 0.42, '#f3ebde'); // pediment on the étage noble
            if (!continuous) {
              put(ledge, f, u, yc - 1.2, 0.28, 1.75, 0.16, 0.6, '#f3ebde');
              put(rail, f, u, yc - 0.72, 0.56, 1.6, 0.9, 1);
            }
          }
          if (continuous) {
            put(ledge, f, 0, yc - 1.22, 0.55, f.width + 0.2, 0.2, 1.1, '#f3ebde');
            put(rail, f, 0, yc - 0.72, 1.07, f.width + 0.1, 0.92, 1);
          }
        }
        // ground floor
        if (isFront) {
          const panes = Math.max(2, Math.floor(usable / 4.6));
          const ps = usable / panes;
          for (let i = 0; i < panes; i++) {
            const u = -usable / 2 + ps * (i + 0.5);
            if (b.vault >= 0 && Math.abs(u) < 2.8) continue; // the vault door goes here
            const kind = Math.floor(rand() * SHOPS.length);
            put(shopFrame, f, u, SLAB + 1.75, 0.02, ps - 0.5, 3.2, 0.18, SHOPS[kind][1] === '#f3efe6' ? '#e9e2d4' : SHOPS[kind][1]);
            put(shop, f, u, SLAB + 1.6, 0.12, ps - 0.95, 2.55, 1);
            put(signs[kind], f, u, SLAB + 4.05, 0.14, ps - 0.6, 0.62, 1);
            if (rand() < 0.65) put(awning, f, u, SLAB + 3.55, 0.05, ps - 0.35, 0.75, 1.5, AWNINGS[Math.floor(rand() * AWNINGS.length)]);
            if (kind === 1) { put(crossGlow, f, u + ps / 2 - 0.2, SLAB + 3.3, 0.6, 0.7, 0.22, 0.12); put(crossGlow, f, u + ps / 2 - 0.2, SLAB + 3.3, 0.6, 0.22, 0.7, 0.12); }
          }
        } else if (!b.far) {
          for (const u of us) {
            put(surround, f, u, SLAB + 2.2, 0.0, 1.6, 2.7, 0.16, '#efe6d8');
            put(glass, f, u, SLAB + 2.15, 0.085, 1.15, 2.3, 1);
          }
        }
        // dormers on the mansard slope
        const inset = 1.35, yd = yTop + 0.65 + MANSARD_H * 0.42;
        for (const u of us) {
          if (Math.abs(u) > f.width / 2 - 2.6) continue;
          put(dormer, f, u, yd, -inset, 1.45, 1.9, 1.3, '#f1e8da');
          put(glass, f, u, yd - 0.12, -inset + 0.66, 0.9, 1.25, 1);
          put(dormerRoof, f, u, yd + 1.15, -inset, 1.7, 0.55, 1.5, '#5b6470');
        }
      }
      // chimney stacks along the ridge
      const stacks = b.far ? 2 : 2 + Math.floor(rand() * 2);
      for (let i = 0; i < stacks; i++) {
        const along = (i / (stacks - 1 || 1) - 0.5) * (b.w - 8);
        const x = b.front === 'E' ? b.x : b.x + along, z = b.front === 'E' ? b.z + along : b.z;
        const y = yTop + 0.65 + MANSARD_H + 1.1;
        putAt(chimney, x, y, z, 0, 2.6, 2.2, 0.9, '#b3735a');
        for (let k = 0; k < 3; k++) putAt(pot, x - 0.8 + k * 0.8, y + 1.35, z, 0, 1, 1, 1, '#a35d45');
      }
    }

    const box = new THREE.BoxGeometry(1, 1, 1);
    const plane = new THREE.PlaneGeometry(1, 1);
    const awningGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true, 0, Math.PI / 2).rotateZ(Math.PI / 2).translate(0, -1, 0);
    const prism = new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 1).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 0.25, 0);
    const potGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.55, 10);
    const railMat = new THREE.MeshStandardMaterial({ color: '#1b1c20', metalness: 0.7, roughness: 0.45, alphaMap: railingTexture(), alphaTest: 0.5, side: THREE.DoubleSide });
    railMat.alphaMap!.repeat.set(6, 1);
    const meshes = [
      instanced(box, new THREE.MeshStandardMaterial({ roughness: 0.75 }), surround),
      instanced(plane, new THREE.MeshStandardMaterial({ color: '#2f3d4c', metalness: 0.6, roughness: 0.08, envMapIntensity: 1.8 }), glass, false),
      instanced(plane, new THREE.MeshStandardMaterial({ color: '#ffe2b0', emissive: '#ffb45e', emissiveIntensity: 1.1, roughness: 0.4 }), lit, false),
      instanced(box, new THREE.MeshStandardMaterial({ roughness: 0.8 }), ledge),
      instanced(plane, railMat, rail),
      (() => {
        // the interior is emissive so it reads as lit from inside; a little gloss keeps the glass believable
        const interior = shopInteriorTexture();
        return instanced(plane, new THREE.MeshStandardMaterial({ map: interior, emissiveMap: interior, emissive: '#ffffff', emissiveIntensity: 0.55, color: '#9a8f86', metalness: 0.1, roughness: 0.12, envMapIntensity: 0.5 }), shop, false);
      })(),
      ...SHOPS.map(([name, bg, fg], i) => instanced(plane, new THREE.MeshStandardMaterial({ map: signTexture(name, bg, fg), roughness: 0.5 }), signs[i], false)),
      instanced(box, new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 2.5, toneMapped: false }), crossGlow, false),
      instanced(box, new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 }), shopFrame),
      instanced(awningGeo, new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), awning),
      instanced(box, new THREE.MeshStandardMaterial({ roughness: 0.8 }), dormer),
      instanced(prism, new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.6 }), dormerRoof),
      instanced(box, new THREE.MeshStandardMaterial({ roughness: 0.9 }), chimney),
      instanced(potGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), pot),
    ];

    const cache = new Map<string, THREE.MeshStandardMaterial>();
    const mat = (key: string, props: THREE.MeshStandardMaterialParameters) => {
      let m = cache.get(key); if (!m) { m = new THREE.MeshStandardMaterial(props); cache.set(key, m); } return m;
    };
    const roofMat = new THREE.MeshStandardMaterial({ ...slate, color: '#9aa3b0', metalness: 0.2 });
    const zincMat = new THREE.MeshStandardMaterial({ color: '#8a929c', metalness: 0.7, roughness: 0.4 });
    const corniceMat = mat('cornice', { ...stone, color: '#f7efe3' });

    // Building bodies merged per material: a handful of draw calls for the whole district instead of ~6 per building.
    // Merged per material *and* per 60 m area, so the camera can still cull whole areas it cannot see.
    const groups = new Map<string, { m: THREE.Material; list: THREE.BufferGeometry[] }>();
    const add = (m: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) => {
      if (ry) g.rotateY(ry);
      g.translate(x, y, z);
      // mergeGeometries needs every part indexed
      if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, k) => k));
      const key = `${m.uuid}:${Math.floor(x / 60)}:${Math.floor(z / 60)}`;
      let e = groups.get(key); if (!e) { e = { m, list: [] }; groups.set(key, e); } e.list.push(g);
    };
    const s2 = Math.SQRT2;
    for (const b of CITY) {
      const body = mat('s' + b.stone, { ...stone, color: b.stone });
      const base = mat('b' + b.stone, { ...stoneBase, color: new THREE.Color(b.stone).multiplyScalar(0.9).getStyle() });
      const yTop = SLAB + b.h;
      add(body, new RoundedBoxGeometry(b.w, b.h, b.d, 3, 0.7), b.x, SLAB + b.h / 2, b.z);
      add(base, new RoundedBoxGeometry(b.w + 0.2, GROUND_H, b.d + 0.2, 3, 0.75), b.x, SLAB + GROUND_H / 2, b.z);
      add(corniceMat, new RoundedBoxGeometry(b.w + 0.6, 0.42, b.d + 0.6, 2, 0.2), b.x, SLAB + GROUND_H + 0.05, b.z);
      add(corniceMat, new RoundedBoxGeometry(b.w + 1.2, 0.7, b.d + 1.2, 2, 0.3), b.x, yTop + 0.3, b.z);
      // mansard: a square frustum scaled to the footprint, with a zinc cap
      add(roofMat, new THREE.CylinderGeometry((Math.min(b.w, b.d) - 5.5) / s2, (Math.min(b.w, b.d) + 0.6) / s2, MANSARD_H, 4, 1), b.x, yTop + 0.65 + MANSARD_H / 2, b.z, Math.PI / 4);
      add(zincMat, new THREE.BoxGeometry(b.w - 5.7, 0.24, b.d - 5.7), b.x, yTop + 0.65 + MANSARD_H + 0.12, b.z);
    }
    const bodies = [...groups.values()].map(({ m, list }, i) => {
      const merged = mergeGeometries(list.map(g => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k); return g; }))!;
      list.forEach(g => g.dispose());
      return <mesh key={i} geometry={merged} material={m} castShadow receiveShadow />;
    });
    return { meshes, bodies };
  }, [stone, stoneBase, slate]);

  return (
    <group>
      {bodies}
      {meshes.map((m, i) => <primitive key={i} object={m} />)}
    </group>
  );
}
