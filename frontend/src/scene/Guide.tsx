// Satnav for the current objective: glowing chevrons along the streets and a light column at the destination.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { focus } from '../game/runtime';
import { objective, type Point } from '../game/objective';
import { gps, length, route } from '../game/gps';
import { BLOCK, CELL } from '../game/world';

const MAX = 260, GAP = 2.6;
const GOLD = new THREE.Color(2.6, 1.9, 0.6);

/** Chevrons sit on the pavement slab inside a block and on the asphalt everywhere else. */
const groundY = (x: number, z: number) => {
  const m = (v: number) => Math.abs((((v % CELL) + CELL) % CELL) - CELL / 2);
  return m(x) < BLOCK / 2 && m(z) < BLOCK / 2 ? 0.33 : 0.05;
};

export function Guide() {
  const chevrons = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.55); s.lineTo(0.75, -0.15); s.lineTo(0.42, -0.15); s.lineTo(0, 0.25); s.lineTo(-0.42, -0.15); s.lineTo(-0.75, -0.15); s.closePath();
    const geo = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).rotateY(Math.PI); // flat, tip toward +z
    const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: GOLD, toneMapped: false, transparent: true, opacity: 0.85, depthWrite: false }), MAX);
    m.count = 0; m.frustumCulled = false; m.renderOrder = 2;
    return m;
  }, []);
  const beacon = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const timer = useRef(0);
  const target = useRef<Point | null>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }, dt) => {
    const g = useGame.getState();
    const show = g.phase === 'explore' && g.camMode === 'follow' && !g.planOpen && !g.mapOpen && !g.dialog;
    timer.current -= dt;
    if (timer.current <= 0) {
      timer.current = 0.25;
      // keep the route fresh while the map is open too, so the map can draw it
      const o = show || (g.phase === 'explore' && g.mapOpen) ? objective(g) : null;
      target.current = o?.target ?? null;
      gps.place = o?.place ?? 'Marker';
      const f = focus();
      gps.path = target.current ? route({ x: f.x, z: f.z }, target.current) : [];
      gps.meters = length(gps.path);
    }
    const t = target.current;
    if (beacon.current) {
      beacon.current.visible = !!t && show;
      if (t) beacon.current.position.set(t.x, groundY(t.x, t.z), t.z);
      if (ring.current) { const k = 1 + Math.sin(clock.elapsedTime * 3) * 0.1; ring.current.scale.set(k, k, k); }
    }
    // lay chevrons along the path, sliding forward so the line reads as moving toward the goal
    let n = 0;
    const path = gps.path;
    if (show && path.length > 1 && gps.meters > 6) {
      const f = focus(); path[0] = { x: f.x, z: f.z };
      let along = 1.6 + ((clock.elapsedTime * 2.2) % GAP);
      let seg = 0, segStart = 0;
      const total = length(path) - 2;
      while (n < MAX && along < total) {
        while (seg < path.length - 2) {
          const l = Math.hypot(path[seg + 1].x - path[seg].x, path[seg + 1].z - path[seg].z);
          if (along <= segStart + l) break;
          segStart += l; seg++;
        }
        const a = path[seg], b = path[seg + 1];
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const k = (along - segStart) / l;
        const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
        tmp.position.set(x, groundY(x, z), z);
        tmp.rotation.set(0, Math.atan2(b.x - a.x, b.z - a.z), 0);
        const fade = Math.min(1, (along - 1.6) / 3);
        tmp.scale.setScalar(0.6 + 0.4 * fade);
        tmp.updateMatrix(); chevrons.setMatrixAt(n++, tmp.matrix);
        along += GAP;
      }
    }
    chevrons.count = n;
    chevrons.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={chevrons} />
      <group ref={beacon} visible={false}>
        <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.02}><ringGeometry args={[1.1, 1.45, 48]} /><meshBasicMaterial color={GOLD} toneMapped={false} transparent opacity={0.9} /></mesh>
        <mesh position={[0, 7, 0]}><cylinderGeometry args={[0.22, 0.22, 14, 12, 1, true]} /><meshBasicMaterial color={GOLD} toneMapped={false} transparent opacity={0.3} depthWrite={false} /></mesh>
      </group>
    </>
  );
}
