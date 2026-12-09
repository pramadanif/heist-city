import { useEffect, useRef } from 'react';
import { useGame } from '../game/store';
import { CoachInline } from './Tutorial';
import { focus, rt } from '../game/runtime';
import { gps } from '../game/gps';
import { objective } from '../game/objective';
import { vaultFeasible } from '../game/logic';
import { exitGate } from '../game/world';
import { ARC, BLOCK, CELL, COLS, EXITS, INFORMANTS, N, PARKS, PLAZA, QUAY_X, RIVER_W, VAULTS, W, cellCenter } from '../game/world';

// world area shown on the map, in metres
const X0 = QUAY_X - RIVER_W - 14, X1 = W + 24, Z0 = -30, Z1 = W + 30;

const STEPS = [
  { t: 'Find the gold', d: 'One of the 8 targets holds it. Walk up to a target and press Q to scan, or pay informants (E) for tips.' },
  { t: 'Open the safe', d: 'At the target\'s door press E and guess its 3-digit code. Each guess tells you how close you are. Only an opened safe can be robbed.' },
  { t: 'Plan the getaway', d: 'Pick the opened target and draw a route to one of the 4 exits, avoiding the hidden roadblocks.' },
  { t: 'Crack & escape', d: 'Your plan is encrypted and checked onchain. Right target and a clear route means you win.' },
];

/** Full-screen city map (M): where the vaults, exits and informants are, where you are, and how a heist works. */
export function CityMap() {
  const g = useGame();
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!g.mapOpen) return;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cv = canvas.current; if (!cv) return;
      const S = cv.width, k = S / Math.max(X1 - X0, Z1 - Z0);
      // centre the world area in the square canvas
      const ox = (S - (X1 - X0) * k) / 2, oz = (S - (Z1 - Z0) * k) / 2;
      const ctx = cv.getContext('2d')!;
      const st = useGame.getState();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#2b2e34'; ctx.fillRect(0, 0, S, S);
      ctx.setTransform(k, 0, 0, k, ox - X0 * k, oz - Z0 * k);
      // the Seine and its bridge
      ctx.fillStyle = '#2f4d6e'; ctx.fillRect(QUAY_X - RIVER_W, Z0, RIVER_W, Z1 - Z0);
      ctx.fillStyle = '#cfc6b4'; ctx.fillRect(QUAY_X - RIVER_W, cellCenter(4, 0).z - 6, RIVER_W, 12);
      // blocks
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        if (PLAZA.has(`${r}-${c}`)) continue;
        const p = cellCenter(r, c);
        ctx.fillStyle = PARKS.has(`${r}-${c}`) ? '#7c7766' : '#d8d1c3';
        ctx.fillRect(p.x - BLOCK / 2, p.z - BLOCK / 2, BLOCK, BLOCK);
      }
      // the Arc on its roundabout
      ctx.fillStyle = '#3a3d44'; ctx.beginPath(); ctx.arc(ARC.x, ARC.z, 31, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#cfc6b4'; ctx.beginPath(); ctx.arc(ARC.x, ARC.z, 17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b89a55'; ctx.fillRect(ARC.x - 9, ARC.z - 5, 18, 10);
      // vaults
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      VAULTS.forEach((v, vi) => {
        const p = cellCenter(v.r, v.c);
        const possible = vaultFeasible(vi, st.pings, st.intel);
        ctx.globalAlpha = possible ? 1 : 0.35;
        ctx.fillStyle = '#1f2f4f'; ctx.fillRect(p.x - BLOCK / 2, p.z - BLOCK / 2, BLOCK, BLOCK);
        ctx.strokeStyle = '#e3c06a'; ctx.lineWidth = 1.6; ctx.strokeRect(p.x - BLOCK / 2 + 0.8, p.z - BLOCK / 2 + 0.8, BLOCK - 1.6, BLOCK - 1.6);
        ctx.fillStyle = '#ffffff'; ctx.font = '700 6px "Barlow Condensed", sans-serif'; ctx.fillText(v.short, p.x, p.z - 2.5);
        const ping = st.pings.find(q => q.r === v.r && q.c === v.c);
        ctx.font = '600 5.4px "Barlow Condensed", sans-serif';
        ctx.fillStyle = ping ? (ping.result === 'NEAR' ? '#ff6a4d' : '#8fb4ee') : 'rgba(255,255,255,.6)';
        ctx.fillText(ping ? ping.result : possible ? 'TARGET' : 'RULED OUT', p.x, p.z + 5);
        ctx.globalAlpha = 1;
      });
      // exits
      EXITS.forEach(e => {
        const gt = exitGate(e), x = gt.x + (e.side === 'W' ? -8 : e.side === 'E' ? 6 : 0), z = gt.z + (e.side === 'N' ? -6 : e.side === 'S' ? 6 : 0);
        ctx.fillStyle = '#e3c06a'; ctx.beginPath(); ctx.arc(x, z, 6.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#120d02'; ctx.font = '800 7.4px "Barlow Condensed", sans-serif'; ctx.fillText('EXIT', x, z);
        ctx.fillStyle = '#ffffff'; ctx.font = '700 6.7px "Barlow Condensed", sans-serif';
        ctx.fillText(e.name.toUpperCase(), x + (e.side === 'W' ? 16 : e.side === 'E' ? -2 : 0), z + (e.side === 'N' ? -11 : e.side === 'S' ? 11 : -11));
      });
      // informants
      INFORMANTS.forEach(i => {
        const asked = st.askedInformants.includes(i.id);
        ctx.fillStyle = asked ? '#8d8f94' : '#ffe14d'; ctx.beginPath(); ctx.arc(i.x, i.z, 2.8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#120d02'; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.fillStyle = '#ffe14d'; ctx.font = '700 5.8px "Barlow Condensed", sans-serif'; ctx.fillText(i.name, i.x, i.z - 6.5);
      });
      // satnav route to the current objective
      const f = focus();
      if (gps.path.length > 1) {
        ctx.strokeStyle = '#e3c06a'; ctx.lineWidth = 2; ctx.setLineDash([3, 2]); ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(f.x, f.z); gps.path.slice(1).forEach(p => ctx.lineTo(p.x, p.z)); ctx.stroke(); ctx.setLineDash([]);
      }
      // you
      const h = rt.mode === 'drive' ? rt.ch : rt.ph;
      ctx.save(); ctx.translate(f.x, f.z); ctx.rotate(-h + Math.PI);
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#120d02'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4.4, 4.4); ctx.lineTo(0, 2); ctx.lineTo(-4.4, 4.4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      const pulse = 7 + Math.sin(performance.now() / 250) * 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(f.x, f.z, pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = '800 7.0px "Barlow Condensed", sans-serif'; ctx.fillText('YOU', f.x, f.z + 13);
      // grid references, so the map matches the planner board
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '700 6.4px "Barlow Condensed", sans-serif';
      for (let i = 0; i < N; i++) { ctx.fillText(COLS[i], i * CELL + CELL / 2, -8); ctx.fillText(String(i + 1), W + 9, i * CELL + CELL / 2); }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [g.mapOpen]);
  if (!g.mapOpen) return null;
  const o = objective(g);
  const stage = o?.keys === 'M' ? 2 : o?.title === 'Open the safe' ? 1 : 0;
  return (
    <div className="overlay map-overlay" role="dialog" aria-label="City map">
      <div className="citymap">
        <div className="map-canvas"><canvas ref={canvas} width={1100} height={1100} /></div>
        <aside className="map-side">
          <CoachInline />
          {g.mapIntro ? (
            <div className="map-intro"><small>Welcome to the job</small><b>This is your city</b><p>Eight targets, four exits, three informants. The gold and three police roadblocks are hidden{g.mode === 'onchain' ? ', encrypted onchain' : ' (in Practice, by your browser)'}. Press <kbd>M</kbd> any time to open this map again.</p></div>
          ) : (
            <div className="map-intro"><small>City map</small><b>Paris, tonight</b></div>
          )}
          <ol className="map-steps">
            {STEPS.map((s, i) => <li key={s.t} className={i < stage ? 'done' : i === stage ? 'now' : ''}><span>{i + 1}</span><div><b>{s.t}</b><p>{s.d}</p></div></li>)}
          </ol>
          {o && <div className="map-now"><small>Right now</small><b>{o.title}</b>{gps.path.length > 0 && <em>{gps.place} · {Math.round(gps.meters / 5) * 5} m · follow the gold line</em>}</div>}
          <div className="map-legend">
            <span><i className="you" />You</span><span><i className="vault" />Target</span><span><i className="exit" />Exit</span><span><i className="inf" />Informant</span><span><i className="route" />Your route</span>
          </div>
          <div className="map-actions">
            <button className="btn primary" onClick={g.closeMap}>{g.mapIntro ? 'Start the job' : 'Back to the street'} <kbd>M</kbd></button>
            {!g.mapIntro && !g.tutorial && <button className="btn" onClick={g.openPlan}>Plan the heist</button>}
            {g.tutorial && g.tutStep >= 5 && <button className="btn" onClick={g.openPlan}>Plan the heist</button>}
          </div>
        </aside>
      </div>
    </div>
  );
}
