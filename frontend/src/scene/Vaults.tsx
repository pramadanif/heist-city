// Vault storefronts: arched door, neon sign, floating padlock and the "cipher fog" over the door.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { CITY, GROUND_H, SLAB } from '../game/cityGen';
import { VAULTS } from '../game/world';
import { rt } from '../game/runtime';
import { REVEAL } from '../game/reveal';
import { useGame } from '../game/store';
import { sfx } from '../game/sfx';
import { facade } from './Buildings';
import { neonSignTexture } from './textures';

export function cipherMaterial(color = '#8fb4ee', strength = 1) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { t: { value: 0 }, col: { value: new THREE.Color(color) }, a: { value: strength } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */`
      uniform float t; uniform vec3 col; uniform float a; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){
        vec2 g = vUv * vec2(10.0, 14.0); vec2 id = floor(g); vec2 f = fract(g);
        float tick = floor(t * 3.0 + h(id) * 7.0);
        float on = step(0.45, h(id + tick));
        float glyph = step(0.42, h(id * 3.1 + floor(f * 3.0) + tick));
        float m = step(0.1, f.x) * step(f.x, 0.9) * step(0.1, f.y) * step(f.y, 0.9);
        float scan = 0.5 + 0.5 * sin(vUv.y * 70.0 - t * 7.0);
        float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x) * smoothstep(0.0, 0.08, vUv.y);
        float al = (on * glyph * m * 0.7 + 0.1 * scan) * edge;
        gl_FragColor = vec4(col * (0.8 + 0.9 * glyph) * 1.6, al * a);
      }`,
  });
}

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,240,200,1)'); grd.addColorStop(0.35, 'rgba(255,200,120,.45)'); grd.addColorStop(1, 'rgba(255,160,80,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const archShape = (w: number, h: number) => {
  const s = new THREE.Shape(), r = w / 2;
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.lineTo(-r, 0);
  return s;
};

export function Padlock({ glow = true }: { glow?: boolean }) {
  const gold = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffcf5a', metalness: 0.85, roughness: 0.25, emissive: '#ff9d2e', emissiveIntensity: 0.35 }), []);
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f4efe9', metalness: 0.9, roughness: 0.2 }), []);
  const glowTex = useMemo(glowTexture, []);
  return (
    <group>
      {glow && <sprite scale={[3.2, 3.2, 1]}><spriteMaterial map={glowTex} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0.75} /></sprite>}
      <RoundedBox args={[0.92, 0.78, 0.42]} radius={0.12} smoothness={4} material={gold} castShadow />
      <mesh position={[0, 0.39, 0]} material={steel} castShadow><torusGeometry args={[0.29, 0.075, 12, 24, Math.PI]} /></mesh>
      <mesh position={[0, 0.06, 0.215]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.09, 0.09, 0.02, 16]} /><meshStandardMaterial color="#2a1a20" /></mesh>
      <mesh position={[0, -0.1, 0.215]}><boxGeometry args={[0.07, 0.2, 0.02]} /><meshStandardMaterial color="#2a1a20" /></mesh>
    </group>
  );
}

function VaultFront({ vi }: { vi: number }) {
  const v = VAULTS[vi];
  const b = CITY.find(x => x.vault === vi)!;
  const f = facade(b, v.front);
  const at = (u: number, out: number) => f.o.clone().addScaledVector(f.t, u).addScaledVector(f.n, out);
  const sign = useMemo(() => neonSignTexture(v.short, v.neon), [v]);
  const cipher = useMemo(() => cipherMaterial('#8fb4ee', 0.9), []);
  const doorGeo = useMemo(() => new THREE.ShapeGeometry(archShape(2.3, 3.0), 24), []);
  const frameGeo = useMemo(() => {
    const outer = archShape(2.9, 3.35);
    outer.holes.push(archShape(2.3, 3.0));
    return new THREE.ExtrudeGeometry(outer, { depth: 0.25, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 24 });
  }, []);
  const lockRef = useRef<THREE.Group>(null);
  const doorRef = useRef<THREE.Mesh>(null);
  const stripRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const shardRef = useRef<THREE.InstancedMesh>(null);
  const state = useRef({ shattered: false, at: 0 });
  const shards = useMemo(() => Array.from({ length: 22 }, () => new THREE.Vector3((Math.random() - 0.5) * 8, 4 + Math.random() * 7, (Math.random() - 0.5) * 8)), []);
  const lockPos = at(0, 2.6); lockPos.y = SLAB + 6.2;
  const signPos = at(0, 0.3); signPos.y = SLAB + GROUND_H - 0.72;
  const doorPos = at(0, 0.03);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }, dt) => {
    cipher.uniforms.t.value = clock.elapsedTime;
    const lock = lockRef.current; if (!lock) return;
    const T = rt.revealT, st = state.current;
    // during the cutscene the chosen vault's door is replaced by the one that swings open
    const opening = T >= 0 && useGame.getState().revealed?.target === vi;
    if (doorRef.current) doorRef.current.visible = !opening;
    if (stripRef.current) stripRef.current.visible = !opening;
    if (opening && !st.shattered) cipher.uniforms.a.value = Math.max(0, cipher.uniforms.a.value - dt * 1.4);
    const tShatter = REVEAL.lockStart + vi * REVEAL.lockGap;
    if (T < 0) {
      if (st.shattered) { st.shattered = false; cipher.uniforms.a.value = 0.9; if (beamRef.current) beamRef.current.visible = false; }
      lock.visible = true;
      lock.position.y = lockPos.y + Math.sin(clock.elapsedTime * 2 + vi) * 0.18;
      lock.rotation.y = Math.sin(clock.elapsedTime * 0.8 + vi) * 0.5;
      if (shardRef.current) shardRef.current.visible = false;
      return;
    }
    if (T >= tShatter && !st.shattered) {
      st.shattered = true; st.at = T; lock.visible = false;
      if (useGame.getState().phase === 'reveal') sfx.shatter(); // silent when the reveal was skipped
      const rev = useGame.getState().revealed;
      if (beamRef.current) beamRef.current.visible = rev?.gold === vi;
    }
    if (st.shattered) {
      cipher.uniforms.a.value = Math.max(0, cipher.uniforms.a.value - dt * 1.5);
      const s = T - st.at, sm = shardRef.current;
      if (sm) {
        sm.visible = s < 1.8;
        shards.forEach((vel, i) => {
          dummy.position.set(lockPos.x + vel.x * s, lockPos.y + vel.y * s - 9 * s * s, lockPos.z + vel.z * s);
          dummy.rotation.set(s * 6 + i, s * 4, 0);
          dummy.scale.setScalar(Math.max(0.001, 1 - s / 1.8) * 0.28);
          dummy.updateMatrix(); sm.setMatrixAt(i, dummy.matrix);
        });
        sm.instanceMatrix.needsUpdate = true;
      }
      if (beamRef.current?.visible) (beamRef.current.material as THREE.MeshBasicMaterial).opacity = 0.32 + Math.sin(clock.elapsedTime * 3) * 0.08;
    }
  });

  return (
    <group>
      {/* arched entrance */}
      <mesh geometry={frameGeo} position={[doorPos.x - f.n.x * 0.2, SLAB, doorPos.z - f.n.z * 0.2]} rotation-y={f.rot} castShadow>
        <meshStandardMaterial color="#fff6ec" roughness={0.6} />
      </mesh>
      <mesh ref={doorRef} geometry={doorGeo} position={[doorPos.x, SLAB + 0.02, doorPos.z]} rotation-y={f.rot}>
        <meshStandardMaterial color="#c4c7cc" metalness={0.6} roughness={0.12} envMapIntensity={2} />
      </mesh>
      <mesh ref={stripRef} position={[doorPos.x + f.n.x * 0.09, SLAB + 1.4, doorPos.z + f.n.z * 0.09]} rotation-y={f.rot}><boxGeometry args={[0.06, 2.8, 0.03]} /><meshStandardMaterial color="#d9c7a4" metalness={0.8} roughness={0.3} /></mesh>
      <mesh position={[doorPos.x + f.n.x * 0.12, SLAB + 1.55, doorPos.z + f.n.z * 0.12]} rotation-y={f.rot} material={cipher}><planeGeometry args={[2.3, 3.1]} /></mesh>
      {/* neon sign in a dark box */}
      <group position={signPos} rotation-y={f.rot}>
        <RoundedBox args={[6.6, 1.15, 0.26]} radius={0.08} smoothness={3} castShadow><meshStandardMaterial color="#23262c" roughness={0.4} metalness={0.2} /></RoundedBox>
        <mesh position={[0, 0, 0.165]}><planeGeometry args={[6.3, 0.9]} /><meshStandardMaterial color="#18120f" roughness={0.5} /></mesh>
        <mesh position={[0, 0, 0.18]}><planeGeometry args={[3.6, 1.05]} /><meshBasicMaterial map={sign} transparent toneMapped={false} color={[2.2, 2.2, 2.2]} /></mesh>
      </group>
      {/* floating padlock */}
      <group ref={lockRef} position={lockPos}><group rotation-y={f.rot} scale={1.7}><Padlock /></group></group>
      <instancedMesh ref={shardRef} args={[undefined, undefined, shards.length]} visible={false}>
        <tetrahedronGeometry args={[1]} />
        <meshStandardMaterial color="#ffd36a" emissive="#ffb02e" emissiveIntensity={1.5} metalness={0.6} roughness={0.3} />
      </instancedMesh>
      <mesh ref={beamRef} position={[b.x, 70, b.z]} visible={false}>
        <cylinderGeometry args={[7, 7, 140, 32, 1, true]} />
        <meshBasicMaterial color="#ffc94a" transparent opacity={0.35} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function Vaults() {
  return <>{VAULTS.map((_, i) => <VaultFront key={i} vi={i} />)}</>;
}
