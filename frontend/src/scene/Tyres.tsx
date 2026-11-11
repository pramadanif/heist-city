// Tyre smoke and skid marks for the cinematics: any scene calls `tyres.slide(...)` for a sliding wheel each
// frame, and this one component draws the smoke puffs and the black streaks they leave on the road.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { cine } from '../game/reveal';

const PUFFS = 220, MARKS = 900;

/** Shared emitter. `squeal` (0..1) is the loudest slide this frame, for the tyre sound. */
export const tyres = {
  squeal: 0,
  puffs: [] as { x: number; y: number; z: number; vx: number; vz: number; age: number; life: number; size: number }[],
  marks: [] as { x: number; z: number; y: number; yaw: number; len: number }[],
  dirty: false,
  last: new Map<string, { x: number; z: number }>(),
  /** one sliding wheel at (x, z) on a surface at height y; `amount` 0..1; `key` names the wheel for its streak */
  slide(key: string, x: number, y: number, z: number, amount: number, smoke = true) {
    this.squeal = Math.max(this.squeal, amount);
    if (smoke && Math.random() < amount * 0.9 && this.puffs.length < PUFFS)
      this.puffs.push({ x, y: y + 0.25, z, vx: (Math.random() - 0.5) * 1.2, vz: (Math.random() - 0.5) * 1.2, age: 0, life: 1.6 + Math.random() * 1.2, size: 0.9 + Math.random() * 0.6 });
    const p = this.last.get(key);
    if (p) {
      const len = Math.hypot(x - p.x, z - p.z);
      if (len > 0.05 && len < 3) {
        if (this.marks.length >= MARKS) this.marks.shift();
        this.marks.push({ x: (x + p.x) / 2, z: (z + p.z) / 2, y: y + 0.025, yaw: Math.atan2(x - p.x, z - p.z), len });
        this.dirty = true;
      }
    }
    this.last.set(key, { x, z });
  },
  /** the wheel stopped sliding: its next streak starts fresh */
  lift(key: string) { this.last.delete(key); },
  clear() { this.puffs.length = 0; this.marks.length = 0; this.last.clear(); this.dirty = true; },
};

/** Rear-wheel positions of a car at (x, z) facing yaw, for emitting. */
export const rearWheels = (x: number, z: number, yaw: number) => {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
  return [-1, 1].map(s => ({ x: x - fx * 1.35 + rx * 0.8 * s, z: z - fz * 1.35 + rz * 0.8 * s }));
};

function puffTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function TyreFx() {
  const smoke = useRef<THREE.Points>(null);
  const marks = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PUFFS * 3), 3));
    g.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(PUFFS * 2), 2)); // age 0..1, size
    return g;
  }, []);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uMap: { value: puffTexture() }, uScale: { value: 600 } },
    vertexShader: /* glsl */ `
      attribute vec2 aLife; varying float vA;
      uniform float uScale;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aLife.y * (1.0 + aLife.x * 3.5) * uScale / max(1.0, -mv.z);
        // fade in, fade out with age, and thin out right in front of the lens
        vA = (1.0 - aLife.x) * smoothstep(0.0, 0.08, aLife.x) * smoothstep(2.0, 7.0, -mv.z);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; varying float vA;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a * vA * 0.3;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.66, 0.67, 0.7), a);
      }`,
  }), []);
  const markMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#0b0b0c', transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), []);

  useFrame(({ size }, frameDt) => {
    const dt = frameDt * cine.slow;
    // a fresh game starts with clean roads
    if (!useGame.getState().revealed && (tyres.marks.length || tyres.puffs.length)) tyres.clear();
    const pos = geo.attributes.position as THREE.BufferAttribute, life = geo.attributes.aLife as THREE.BufferAttribute;
    const ps = tyres.puffs;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]; p.age += dt / p.life;
      if (p.age >= 1) { ps.splice(i, 1); continue; }
      p.x += p.vx * dt; p.z += p.vz * dt; p.y += dt * 0.5; p.vx *= 0.98; p.vz *= 0.98;
    }
    for (let i = 0; i < ps.length; i++) { pos.setXYZ(i, ps[i].x, ps[i].y, ps[i].z); life.setXY(i, ps[i].age, ps[i].size); }
    geo.setDrawRange(0, ps.length);
    pos.needsUpdate = true; life.needsUpdate = true;
    mat.uniforms.uScale.value = size.height * 0.5;
    if (smoke.current) smoke.current.visible = ps.length > 0;
    if (tyres.dirty && marks.current) {
      tyres.dirty = false;
      tyres.marks.forEach((m, i) => {
        tmp.position.set(m.x, m.y, m.z); tmp.rotation.set(-Math.PI / 2, m.yaw, 0, 'YXZ'); tmp.scale.set(0.3, m.len + 0.05, 1);
        tmp.updateMatrix(); marks.current!.setMatrixAt(i, tmp.matrix);
      });
      marks.current.count = tyres.marks.length;
      marks.current.instanceMatrix.needsUpdate = true;
    }
    tyres.squeal = 0; // emitters raise it again next frame
  }, -1);

  return (
    <>
      <points ref={smoke} geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />
      <instancedMesh ref={marks} args={[undefined, undefined, MARKS]} material={markMat} frustumCulled={false} count={0}>
        <planeGeometry args={[1, 1]} />
      </instancedMesh>
    </>
  );
}
