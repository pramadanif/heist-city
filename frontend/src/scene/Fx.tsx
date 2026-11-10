// Ping sonar, exit beacons and the reveal cutscene overlay.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { CELL, EXITS, N, QUAY_X, VAULTS, W, cellCenter, cellOf, cname, exitAt } from '../game/world';
import { focus, rt } from '../game/runtime';
import { REVEAL } from '../game/reveal';
import { useGame } from '../game/store';
import { camShake } from '../game/actions';
import { sfx } from '../game/sfx';
import { CarModel } from './Vehicles';

const HEAT_COLOR = { HOT: '#ff5d73', WARM: '#ffa24a', COLD: '#7cc8ff' } as const;
const HEAT_TEXT: Record<string, string> = { HOT: 'gold within 2 blocks', WARM: 'gold 3–4 blocks away', COLD: 'gold 5+ blocks away' };

export function PingFx() {
  const [pings, setPings] = useState<{ id: number; x: number; z: number; color: string; label?: string; born: number }[]>([]);
  useEffect(() => {
    let id = 0;
    const start = () => { const f = focus(); setPings(p => [...p, { id: ++id, x: f.x, z: f.z, color: '#8fb4ee', born: performance.now() }]); };
    const result = (e: Event) => {
      const res = (e as CustomEvent<keyof typeof HEAT_COLOR>).detail;
      setPings(p => p.map((q, i) => (i === p.length - 1 ? { ...q, color: HEAT_COLOR[res], label: res, born: performance.now() } : q)));
    };
    const reset = () => setPings([]);
    addEventListener('heist:ping-start', start); addEventListener('heist:ping-result', result); addEventListener('heist:reset', reset);
    return () => { removeEventListener('heist:ping-start', start); removeEventListener('heist:ping-result', result); removeEventListener('heist:reset', reset); };
  }, []);
  return <>{pings.map(p => <PingRing key={p.id} {...p} />)}</>;
}

function PingRing({ x, z, color, label, born }: { x: number; z: number; color: string; label?: string; born: number }) {
  const ring = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), [color]);
  useFrame(() => {
    const t = ((performance.now() - born) / 1000) % 2.2;
    if (ring.current) { const s = 1.5 + t * 10; ring.current.scale.set(s, s, s); }
    mat.opacity = Math.max(0, 0.85 - t / 2.2) * (label ? 0.7 : 1);
    mat.color.set(color).multiplyScalar(2);
  });
  return (
    <group position={[x, 0.32, z]}>
      <mesh ref={ring} rotation-x={-Math.PI / 2} material={mat}><ringGeometry args={[0.95, 1.0, 96]} /></mesh>
      {label && (
        <>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, 0]}><circleGeometry args={[2.2, 40]} /><meshBasicMaterial color={color} transparent opacity={0.55} toneMapped={false} depthWrite={false} /></mesh>
          <Html position={[0, 3.2, 0]} center distanceFactor={14} zIndexRange={[4, 0]}><div className={`pingtag ${label}`}>{label} <small>· {HEAT_TEXT[label]}</small></div></Html>
        </>
      )}
    </group>
  );
}

export function ExitBeacons() {
  const phase = useGame(s => s.phase);
  const cutscene = useGame(s => s.camMode === 'heist');
  return (
    <>
      {EXITS.map(e => {
        const c = cellCenter(e.r, e.c);
        const off = { N: [0, -CELL / 2], S: [0, CELL / 2], E: [CELL / 2, 0], W: [QUAY_X - 10 - c.x, 0] }[e.side];
        return (
          <group key={e.name} position={[c.x + off[0], 0, c.z + off[1]]}>
            <mesh rotation-x={-Math.PI / 2} position={[0, 0.05, 0]}><ringGeometry args={[2.6, 3.2, 48]} /><meshBasicMaterial color={[2.2, 1.7, 0.6]} toneMapped={false} transparent opacity={0.8} /></mesh>
            <mesh position={[0, 12, 0]}><cylinderGeometry args={[0.35, 0.35, 24, 12, 1, true]} /><meshBasicMaterial color={[2.2, 1.7, 0.6]} toneMapped={false} transparent opacity={0.35} depthWrite={false} /></mesh>
            {phase !== 'start' && !cutscene && <Html position={[0, phase === 'explore' ? 6 : 44, 0]} center distanceFactor={phase === 'explore' ? 18 : 240} zIndexRange={[3, 0]}><div className="exittag">EXIT · {e.name.toUpperCase()}</div></Html>}
          </group>
        );
      })}
    </>
  );
}

const HOLO_Y = 42;

export function RevealFx() {
  const revealed = useGame(s => s.revealed)!;
  const finishReveal = useGame(s => s.finishReveal);
  const [t, setT] = useState(0);
  const fired = useRef(new Set<string>());
  const runner = useRef<THREE.Group>(null);
  const segs = useRef<THREE.Group>(null);

  const path = useMemo(() => {
    const tv = VAULTS[revealed.target];
    const pts = [cellCenter(tv.r, tv.c), ...revealed.route.map(i => { const { r, c } = cellOf(i); return cellCenter(r, c); })];
    const caught = revealed.caughtAt >= 0;
    if (!caught && revealed.route.length) {
      const last = cellOf(revealed.route[revealed.route.length - 1]);
      const e = EXITS[exitAt(last.r, last.c)];
      const lc = cellCenter(last.r, last.c);
      const o = { N: [0, -CELL], S: [0, CELL], E: [CELL, 0], W: [-CELL, 0] }[e.side];
      pts.push({ x: lc.x + o[0], z: lc.z + o[1] });
    }
    const segCount = caught ? revealed.caughtAt + 1 : pts.length - 1;
    return { pts: pts.map(p => new THREE.Vector3(p.x, HOLO_Y + 0.5, p.z)), segCount };
  }, [revealed]);
  const end = REVEAL.routeStart + path.segCount * REVEAL.segDur;

  useEffect(() => { rt.revealT = 0; fired.current.clear(); }, [revealed]);

  useFrame((_, dt) => {
    rt.revealT += Math.min(dt, 0.05);
    const T = rt.revealT;
    if (Math.floor(T * 20) !== Math.floor((T - dt) * 20)) setT(T);
    const once = (k: string, fn: () => void) => { if (!fired.current.has(k)) { fired.current.add(k); fn(); } };
    revealed.roadblocks.forEach((_, j) => { if (T > REVEAL.rbStart + j * REVEAL.rbGap) once('rb' + j, () => sfx.roadblock()); });
    // route growth and the getaway car
    const prog = Math.max(0, (T - REVEAL.routeStart) / REVEAL.segDur);
    if (segs.current) segs.current.children.forEach((s, i) => {
      const a = path.pts[i], b = path.pts[i + 1];
      const f = Math.max(0, Math.min(1, prog - i));
      s.visible = f > 0;
      const p = a.clone().lerp(b, f);
      s.position.copy(a).lerp(p, 0.5);
      s.scale.z = Math.max(0.01, a.distanceTo(p));
    });
    if (runner.current) {
      const i = Math.min(path.segCount - 1, Math.floor(prog));
      const f = Math.min(1, prog - i);
      const a = path.pts[i], b = path.pts[i + 1];
      runner.current.visible = T > REVEAL.routeStart;
      if (a && b) {
        runner.current.position.copy(a).lerp(b, f);
        runner.current.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      }
      if (prog >= 0 && Math.floor(prog) !== Math.floor(prog - dt / REVEAL.segDur)) sfx.step();
    }
    if (T > end) once('outcome', () => {
      if (revealed.outcome === 'busted') { camShake.v = 1; sfx.siren(); }
      else if (revealed.outcome === 'escape') sfx.win(); else sfx.lose();
    });
    if (T > end + REVEAL.tail) once('done', finishReveal);
  });

  const lines = useMemo(() => {
    const pts: number[] = [];
    for (let k = 0; k <= N; k++) { pts.push(k * CELL, HOLO_Y, 0, k * CELL, HOLO_Y, W, 0, HOLO_Y, k * CELL, W, HOLO_Y, k * CELL); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return g;
  }, []);
  const holoIn = Math.min(1, Math.max(0, (t - REVEAL.heist - 1.0) / 0.8));
  const caughtCell = revealed.caughtAt >= 0 ? revealed.route[revealed.caughtAt] : -1;

  return (
    <group>
      <lineSegments geometry={lines}><lineBasicMaterial color={[1.4, 1.3, 1.1]} transparent opacity={0.22 * holoIn} toneMapped={false} /></lineSegments>
      {VAULTS.map((v, i) => {
        if (t < REVEAL.lockStart + i * REVEAL.lockGap) return null;
        const c = cellCenter(v.r, v.c), gold = i === revealed.gold;
        return (
          <group key={v.short} position={[c.x, HOLO_Y, c.z]}>
            <mesh rotation-x={-Math.PI / 2}><planeGeometry args={[CELL - 6, CELL - 6]} /><meshBasicMaterial color={gold ? [2.4, 1.8, 0.5] : [0.06, 0.07, 0.09]} transparent opacity={gold ? 0.55 : 0.55} toneMapped={false} depthWrite={false} /></mesh>
            <Html center distanceFactor={240} zIndexRange={[6, 0]}><div className={`holotag ${gold ? 'gold' : ''}`}>{gold ? `GOLD · ${v.short}` : `EMPTY · ${v.short}`}</div></Html>
          </group>
        );
      })}
      {revealed.roadblocks.map((cell, j) => {
        if (t < REVEAL.rbStart + j * REVEAL.rbGap) return null;
        const { r, c } = cellOf(cell); const p = cellCenter(r, c);
        const hit = cell === caughtCell && t > end;
        return (
          <group key={cell} position={[p.x, HOLO_Y, p.z]}>
            <mesh rotation-x={-Math.PI / 2}><planeGeometry args={[CELL - 3, CELL - 3]} /><meshBasicMaterial color={[2.2, 0.22, 0.16]} transparent opacity={hit ? 0.45 + 0.3 * Math.sin(t * 18) : 0.42} toneMapped={false} depthWrite={false} /></mesh>
            <Html center distanceFactor={240} zIndexRange={[6, 0]}><div className="holotag rb">ROADBLOCK {cname(r, c)}</div></Html>
          </group>
        );
      })}
      <group ref={segs}>
        {path.pts.slice(0, path.segCount).map((_, i) => (
          <mesh key={i} rotation-y={Math.atan2(path.pts[i + 1].x - path.pts[i].x, path.pts[i + 1].z - path.pts[i].z)} visible={false}>
            <boxGeometry args={[2.2, 0.6, 1]} />
            <meshBasicMaterial color={[2.4, 1.8, 0.6]} toneMapped={false} />
          </mesh>
        ))}
      </group>
      <group ref={runner} visible={false} scale={3.2}><CarModel kind="sedan" paint="#d9b45a" /></group>
    </group>
  );
}
