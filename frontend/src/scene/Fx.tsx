// Ping sonar, exit beacons and the reveal cutscene overlay.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { CELL, EXITS, N, VAULTS, W, cellCenter, cellOf, cname, exitAt, exitGate } from '../game/world';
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

function gateSign(name: string) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#111316'; g.fillRect(0, 0, 1024, 160);
  g.fillStyle = '#e3c06a'; g.fillRect(0, 0, 1024, 10); g.fillRect(0, 150, 1024, 10);
  g.fillStyle = '#ffffff'; g.font = '400 104px "Bebas Neue", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(`EXIT  ·  ${name.toUpperCase()}`, 512, 86);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const STONE = new THREE.MeshStandardMaterial({ color: '#d9ccb4', roughness: 0.85 });
const STEEL = new THREE.MeshStandardMaterial({ color: '#1d1f23', metalness: 0.7, roughness: 0.4 });

/** A gate over the road at each exit: stone piers, a steel gantry with a lit sign, and a gold ring on the road. */
export function ExitBeacons() {
  const phase = useGame(s => s.phase);
  const cutscene = useGame(s => (s.camMode === 'heist' || s.camMode === 'chase'));
  const signs = useMemo(() => EXITS.map(e => gateSign(e.name)), []);
  const span = 11; // road plus kerbs
  return (
    <>
      {EXITS.map((e, i) => {
        const gt = exitGate(e);
        return (
          <group key={e.name} position={[gt.x, 0, gt.z]} rotation-y={gt.yaw}>
            {[-1, 1].map(sx => (
              <group key={sx} position={[sx * span / 2, 0, 0]}>
                <mesh material={STONE} position={[0, 3.2, 0]} castShadow><boxGeometry args={[1.3, 6.4, 1.3]} /></mesh>
                <mesh material={STONE} position={[0, 6.6, 0]}><boxGeometry args={[1.6, 0.4, 1.6]} /></mesh>
                <mesh position={[0, 7.1, 0]}><sphereGeometry args={[0.32, 12, 8]} /><meshBasicMaterial color={[2.4, 1.9, 0.8]} toneMapped={false} /></mesh>
              </group>
            ))}
            <mesh material={STEEL} position={[0, 6.1, 0]}><boxGeometry args={[span, 0.35, 0.35]} /></mesh>
            {[1, -1].map(sz => (
              <mesh key={sz} position={[0, 5.15, sz * 0.2]} rotation-y={sz < 0 ? Math.PI : 0}>
                <planeGeometry args={[7.2, 1.1]} /><meshBasicMaterial map={signs[i]} toneMapped={false} color={new THREE.Color(1.2, 1.2, 1.2)} />
              </mesh>
            ))}
            <mesh material={STEEL} position={[0, 5.15, 0]}><boxGeometry args={[7.4, 1.25, 0.3]} /></mesh>
            {/* the game's markers (ring and beam) stay out of the cinematics, where the gate is just a gate */}
            <mesh visible={!cutscene} rotation-x={-Math.PI / 2} position={[0, 0.05, 0]}><ringGeometry args={[2.6, 3.2, 48]} /><meshBasicMaterial color={[2.2, 1.7, 0.6]} toneMapped={false} transparent opacity={0.8} /></mesh>
            <mesh visible={!cutscene} position={[0, 12, 0]}><cylinderGeometry args={[0.35, 0.35, 24, 12, 1, true]} /><meshBasicMaterial color={[2.2, 1.7, 0.6]} toneMapped={false} transparent opacity={0.3} depthWrite={false} /></mesh>
            {phase !== 'start' && phase !== 'explore' && !cutscene && <Html position={[0, 44, 0]} center distanceFactor={240} zIndexRange={[3, 0]}><div className="exittag">EXIT · {e.name.toUpperCase()}</div></Html>}
          </group>
        );
      })}
    </>
  );
}

const HOLO_Y = 42;

/** Pursuing cruisers: how far behind the getaway car (in route cells), side offset, and where they stop on a bust. */
const CHASE = [{ lag: 0.55, offset: -3, side: 2.2 }, { lag: 0.95, offset: 3, side: -2.2 }, { lag: 1.35, offset: 0, side: Math.PI }];

export function RevealFx() {
  const revealed = useGame(s => s.revealed)!;
  const finishReveal = useGame(s => s.finishReveal);
  const [t, setT] = useState(0);
  const fired = useRef(new Set<string>());
  const runner = useRef<THREE.Group>(null);
  const cops = useRef<(THREE.Group | null)[]>([]);
  const block = useRef<THREE.Group>(null);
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
    // skipped (Enter during the cinematics): jump to the finished picture without replaying every cue at once
    if (useGame.getState().phase === 'done' && !fired.current.has('done')) {
      ['chase', 'outcome', 'done', ...revealed.roadblocks.map((_, j) => 'rb' + j)].forEach(k => fired.current.add(k));
      rt.revealT = Math.max(rt.revealT, end + REVEAL.tail);
    }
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
      // one tick per segment the runner enters. Use the unclamped progress: `prog` is held at 0 before the route
      // starts, and comparing it with a negative previous value fired a click every frame (heard as a buzz)
      const raw = (T - REVEAL.routeStart) / REVEAL.segDur, before = raw - dt / REVEAL.segDur;
      if (raw >= 0 && before >= 0 && raw <= path.segCount && Math.floor(raw) !== Math.floor(before)) sfx.step();
    }
    // the police give chase along the same streets, a few car lengths behind; on a bust they box the car in
    const at = (q: number) => {
      const i = Math.max(0, Math.min(path.segCount - 1, Math.floor(q))), a = path.pts[i], b = path.pts[i + 1];
      const f = Math.max(0, Math.min(1, q - i));
      return { p: a.clone().lerp(b, f), h: Math.atan2(b.x - a.x, b.z - a.z) };
    };
    const busted = revealed.outcome === 'busted' && T > end;
    const runAt = at(Math.min(prog, path.segCount));
    CHASE.forEach((c, k) => {
      const g = cops.current[k]; if (!g) return;
      const q = Math.min(prog, path.segCount) - c.lag;
      g.visible = T > REVEAL.routeStart && q > -0.2;
      const { p, h } = at(Math.max(0, q));
      if (busted) {
        // close in around the getaway car
        const target = runAt.p.clone().add(new THREE.Vector3(Math.sin(runAt.h + c.side) * 16, 0, Math.cos(runAt.h + c.side) * 16));
        g.position.lerp(target, Math.min(1, dt * 3)); g.rotation.y = Math.atan2(runAt.p.x - g.position.x, runAt.p.z - g.position.z);
      } else {
        g.position.copy(p).add(new THREE.Vector3(Math.cos(h) * c.offset, 0, -Math.sin(h) * c.offset));
        g.rotation.y = h;
      }
    });
    if (block.current) {
      block.current.visible = busted;
      if (busted) { block.current.position.copy(at(path.segCount + 0.35).p); block.current.rotation.y = runAt.h + Math.PI / 2; }
    }
    if (T > REVEAL.routeStart) once('chase', () => sfx.siren());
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
      {CHASE.map((_, k) => (
        <group key={k} ref={el => { cops.current[k] = el; }} visible={false} scale={3.2}><CarModel kind="hatch" livery="police" flashing /></group>
      ))}
      {/* the roadblock the route ran into: two cruisers across the street */}
      <group ref={block} visible={false}>
        {[-1, 1].map(sx => <group key={sx} position={[sx * 8, 0, 0]} rotation-y={sx * 0.35} scale={3.2}><CarModel kind="hatch" livery="police" flashing /></group>)}
      </group>
    </group>
  );
}
