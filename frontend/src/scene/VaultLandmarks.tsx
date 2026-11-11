// What makes a vault building read as a vault from anywhere in the city: a giant slowly turning icon on
// its roof (coin for the bank, dice for the casino, a diamond for the jeweler...) and a coloured light
// wash up its facade.
import { useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { VAULTS } from '../game/world';
import { CITY, GROUND_H, MANSARD_H, SLAB } from '../game/cityGen';
import { facade } from './Buildings';
import { useGame } from '../game/store';
import { possibleVaults } from '../game/clues';

const canvasTex = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};

function useMaterials() {
  return useMemo(() => {
    const gold = new THREE.MeshStandardMaterial({ color: '#ffcf5a', metalness: 0.9, roughness: 0.25, emissive: '#b8741c', emissiveIntensity: 0.55 });
    const coinFace = new THREE.MeshStandardMaterial({ metalness: 0.85, roughness: 0.3, emissive: '#b8741c', emissiveIntensity: 0.5, map: canvasTex(256, 256, g => {
      const r = g.createRadialGradient(128, 110, 10, 128, 128, 128); r.addColorStop(0, '#fff0b0'); r.addColorStop(1, '#d9a23a');
      g.fillStyle = r; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = '#9a6a1c'; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 108, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#8a5a14'; g.font = '700 150px "Bebas Neue", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('€', 128, 136);
    }) });
    const die = new THREE.MeshStandardMaterial({ roughness: 0.35, emissive: '#ffffff', emissiveIntensity: 0.15, map: canvasTex(128, 128, g => {
      g.fillStyle = '#f6f2ea'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#c8322b';
      for (const [x, y] of [[32, 32], [96, 32], [64, 64], [32, 96], [96, 96]]) { g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.fill(); }
    }) });
    const ice = new THREE.MeshStandardMaterial({ color: '#cfe6ff', metalness: 0.3, roughness: 0.05, emissive: '#5b8cff', emissiveIntensity: 0.6, flatShading: true, envMapIntensity: 2.5 });
    const clockFace = new THREE.MeshStandardMaterial({ roughness: 0.5, emissive: '#fff4d8', emissiveIntensity: 0.35, map: canvasTex(256, 256, g => {
      g.fillStyle = '#f6efe0'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#2a2420'; g.font = '700 30px "Playfair Display", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      ['XII', 'III', 'VI', 'IX'].forEach((t, i) => { const a = i * Math.PI / 2 - Math.PI / 2; g.fillText(t, 128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92); });
      g.strokeStyle = '#2a2420'; g.lineCap = 'round'; g.lineWidth = 8; g.beginPath(); g.moveTo(128, 128); g.lineTo(128, 62); g.stroke();
      g.lineWidth = 6; g.beginPath(); g.moveTo(128, 128); g.lineTo(178, 150); g.stroke();
    }) });
    const painting = new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.25, map: canvasTex(256, 192, g => {
      g.fillStyle = '#1d2a44'; g.fillRect(0, 0, 256, 192);
      g.fillStyle = '#e8c983'; g.beginPath(); g.arc(180, 60, 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#c8322b'; g.fillRect(30, 90, 90, 70);
      g.fillStyle = '#f2ede6'; g.beginPath(); g.moveTo(110, 170); g.lineTo(170, 80); g.lineTo(230, 170); g.closePath(); g.fill();
    }) });
    const glass = new THREE.MeshStandardMaterial({ color: '#ff7a8a', metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.75, emissive: '#ff3d5a', emissiveIntensity: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: '#23262c', metalness: 0.6, roughness: 0.4 });
    return { gold, coinFace, die, ice, clockFace, painting, glass, dark };
  }, []);
}

function Icon({ kind, m }: { kind: string; m: ReturnType<typeof useMaterials> }): ReactNode {
  switch (kind) {
    case 'BANK': return ( // a giant euro coin
      <mesh rotation-x={Math.PI / 2} material={[m.gold, m.coinFace, m.coinFace]}><cylinderGeometry args={[2.3, 2.3, 0.45, 48]} /></mesh>
    );
    case 'CASINO': return (
      <group>
        <RoundedBox args={[2, 2, 2]} radius={0.3} smoothness={3} material={m.die} position={[-1.2, 0, 0]} rotation={[0.4, 0.3, 0.2]} />
        <RoundedBox args={[2, 2, 2]} radius={0.3} smoothness={3} material={m.die} position={[1.3, 0.4, 0]} rotation={[-0.3, 0.8, 0.5]} />
      </group>
    );
    case 'JEWELER': return ( // brilliant-cut diamond: crown on top, pavilion below
      <group>
        <mesh material={m.ice} position={[0, 0.55, 0]}><cylinderGeometry args={[1.4, 2.3, 1.1, 8]} /></mesh>
        <mesh material={m.ice} position={[0, -1.2, 0]} rotation-x={Math.PI}><coneGeometry args={[2.3, 2.4, 8]} /></mesh>
      </group>
    );
    case 'ANTIQUES': return ( // pocket watch
      <group>
        <mesh rotation-x={Math.PI / 2} material={[m.gold, m.clockFace, m.clockFace]}><cylinderGeometry args={[2, 2, 0.4, 40]} /></mesh>
        <mesh material={m.gold}><torusGeometry args={[2.05, 0.2, 10, 40]} /></mesh>
        <mesh material={m.gold} position={[0, 2.45, 0]}><torusGeometry args={[0.4, 0.12, 8, 20]} /></mesh>
      </group>
    );
    case 'GALLERY': return ( // gilt picture frame
      <group>
        <mesh material={m.painting}><planeGeometry args={[3.6, 2.7]} /></mesh>
        <mesh material={m.painting} rotation-y={Math.PI}><planeGeometry args={[3.6, 2.7]} /></mesh>
        {[[0, 1.5, 4.2, 0.35], [0, -1.5, 4.2, 0.35], [-1.95, 0, 0.35, 3.3], [1.95, 0, 0.35, 3.3]].map(([x, y, w, h], i) => (
          <mesh key={i} material={m.gold} position={[x, y, 0]}><boxGeometry args={[w, h, 0.3]} /></mesh>
        ))}
      </group>
    );
    case 'HOTEL': return ( // reception bell
      <group>
        <mesh material={m.gold} position={[0, -0.2, 0]}><sphereGeometry args={[1.8, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
        <mesh material={m.dark} position={[0, -0.35, 0]}><cylinderGeometry args={[2.3, 2.3, 0.3, 40]} /></mesh>
        <mesh material={m.gold} position={[0, 1.75, 0]}><cylinderGeometry args={[0.12, 0.12, 0.5, 12]} /></mesh>
        <mesh material={m.gold} position={[0, 2.05, 0]}><sphereGeometry args={[0.28, 16, 12]} /></mesh>
      </group>
    );
    case 'PERFUME': return (
      <group>
        <RoundedBox args={[2.4, 2.6, 1.3]} radius={0.45} smoothness={4} material={m.glass} />
        <mesh material={m.gold} position={[0, 1.6, 0]}><cylinderGeometry args={[0.35, 0.45, 0.6, 16]} /></mesh>
        <mesh material={m.glass} position={[0, 2.25, 0]}><sphereGeometry args={[0.55, 20, 14]} /></mesh>
      </group>
    );
    case 'MUSEUM': return ( // an old key
      <group rotation-z={Math.PI / 2}>
        <mesh material={m.gold} position={[0, 1.6, 0]}><torusGeometry args={[0.9, 0.28, 12, 32]} /></mesh>
        <mesh material={m.gold} position={[0, -0.6, 0]}><cylinderGeometry args={[0.22, 0.22, 3.4, 16]} /></mesh>
        <mesh material={m.gold} position={[0.45, -1.8, 0]}><boxGeometry args={[0.7, 0.3, 0.3]} /></mesh>
        <mesh material={m.gold} position={[0.4, -2.2, 0]}><boxGeometry args={[0.6, 0.3, 0.3]} /></mesh>
      </group>
    );
    default: return null;
  }
}

/** Soft coloured light thrown up the vault's facade from the pavement. */
function washTexture() {
  return canvasTex(64, 256, g => {
    const gr = g.createLinearGradient(0, 256, 0, 0);
    gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  });
}

export function VaultLandmarks() {
  const m = useMaterials();
  const wash = useMemo(washTexture, []);
  const spinners = useRef<(THREE.Group | null)[]>([]);
  const holders = useRef<(THREE.Group | null)[]>([]);
  const washes = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  // 0 = still a suspect, 1 = ruled out by the player's clues (eased, so icons settle rather than snap)
  const out = useRef(VAULTS.map(() => 0));
  const spots = useMemo(() => VAULTS.map((v, i) => {
    const b = CITY.find(x => x.vault === i)!;
    const f = facade(b, v.front);
    const roof = SLAB + b.h + 0.65 + MANSARD_H + 0.24;
    const washAt = f.o.clone().addScaledVector(f.n, 0.35).setY(SLAB + GROUND_H + 4);
    return { v, x: b.x, z: b.z, roof, f, washAt };
  }), []);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime, g = useGame.getState();
    // the city answers the clues: a ruled-out target's icon sinks, shrinks and stops; the last suspect pulses
    const possible = g.phase === 'explore' ? possibleVaults(g.pings, g.intel) : VAULTS.map(() => true);
    const left = possible.filter(Boolean).length;
    spinners.current.forEach((s, i) => {
      const k = (out.current[i] += ((possible[i] ? 0 : 1) - out.current[i]) * Math.min(1, dt * 3));
      const last = left === 1 && possible[i];
      if (s) { s.rotation.y += dt * 0.5 * (1 - k) * (last ? 2.2 : 1); s.position.y = Math.sin(t * 1.2 + i) * 0.25 * (1 - k); }
      const h = holders.current[i];
      if (h) { const pulse = last ? 1 + Math.sin(t * 4) * 0.12 : 1; h.scale.setScalar(2.1 * (1 - 0.55 * k) * pulse); h.position.y = spots[i].roof + 7.5 - 4 * k; }
      const w = washes.current[i]; if (w) w.opacity = 0.5 * (1 - 0.85 * k);
    });
  });
  return (
    <>
      {spots.map((s, i) => (
        <group key={s.v.short}>
          <group ref={el => { holders.current[i] = el; }} position={[s.x, s.roof + 7.5, s.z]} scale={2.1}>
            <group ref={el => { spinners.current[i] = el; }}><Icon kind={s.v.short} m={m} /></group>
            {/* plinth on the roof */}
            <mesh material={m.dark} position={[0, -3.3, 0]}><cylinderGeometry args={[1.2, 1.5, 0.6, 24]} /></mesh>
          </group>
          <mesh position={s.washAt} rotation-y={s.f.rot}>
            <planeGeometry args={[s.f.width - 1.5, 8]} />
            <meshBasicMaterial ref={el => { washes.current[i] = el; }} map={wash} color={new THREE.Color(s.v.neon).multiplyScalar(1.2)} transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </>
  );
}
