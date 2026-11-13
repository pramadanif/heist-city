// Rotating circular radar centered on the player, north marker riding the ring.
import { useEffect, useRef } from 'react';
import { focus, rt } from '../game/runtime';
import { useGame } from '../game/store';
import { gps } from '../game/gps';
import { PATROL_SIGHT, patrols } from '../game/patrols';
import { vaultFeasible } from '../game/logic';
import { exitGate } from '../game/world';
import { ARC, BLOCK, CELL, EXITS, INFORMANTS, N, PARKS, PLAZA, QUAY_X, RIVER_W, VAULTS, cellCenter } from '../game/world';

const RANGE = 95; // meters from center to ring

export function Minimap() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const north = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cv = canvas.current; if (!cv) return;
      const g = cv.getContext('2d')!;
      const S = cv.width, R = S / 2, k = R / RANGE;
      const f = focus();
      const heading = rt.mode === 'drive' ? rt.ch : rt.camYaw;
      const st = useGame.getState();
      g.save();
      g.clearRect(0, 0, S, S);
      g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip();
      g.fillStyle = '#5b5f66'; g.fillRect(0, 0, S, S);
      g.translate(R, R);
      // north-up map (x right, z down), rotated so the view direction points up
      const th = heading - Math.PI;
      g.rotate(th);
      g.scale(k, k);
      g.translate(-f.x, -f.z);
      // sea and beach
      g.fillStyle = '#3d5a78'; g.fillRect(QUAY_X - RIVER_W, -2000, RIVER_W, 4400);
      g.fillStyle = '#d8ccb9'; g.fillRect(QUAY_X - RIVER_W, cellCenter(4, 0).z - 7, RIVER_W, 14);
      
      // blocks
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        if (PLAZA.has(`${r}-${c}`)) continue;
        const p = cellCenter(r, c), park = PARKS.has(`${r}-${c}`);
        g.fillStyle = park ? '#b9b29c' : '#f2ede6';
        g.fillRect(p.x - BLOCK / 2, p.z - BLOCK / 2, BLOCK, BLOCK);
      }
      // the Étoile roundabout with the Arc on its island
      g.fillStyle = '#5b5f66'; g.beginPath(); g.arc(ARC.x, ARC.z, 31, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#d8ccb9'; g.beginPath(); g.arc(ARC.x, ARC.z, 17, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#d9b45a'; g.fillRect(ARC.x - 14, ARC.z - 7, 28, 14);
      VAULTS.forEach((v, i) => {
        const p = cellCenter(v.r, v.c);
        const gold = st.revealed && st.phase !== 'explore' && st.revealed.gold === i;
        const possible = vaultFeasible(i, st.pings, st.intel);
        g.fillStyle = gold ? '#d9b45a' : possible ? '#2c4570' : '#6b6e74';
        g.fillRect(p.x - 7, p.z - 7, 14, 14);
        if (!possible && !gold) { g.strokeStyle = '#2b2e34'; g.lineWidth = 2; g.beginPath(); g.moveTo(p.x - 6, p.z - 6); g.lineTo(p.x + 6, p.z + 6); g.moveTo(p.x + 6, p.z - 6); g.lineTo(p.x - 6, p.z + 6); g.stroke(); }
      });
      EXITS.forEach(e => {
        const p = exitGate(e);
        g.fillStyle = '#8fb4ee'; g.beginPath(); g.arc(p.x, p.z, 4.5, 0, Math.PI * 2); g.fill();
      });
      st.pings.forEach(p => {
        const c = cellCenter(p.r, p.c);
        g.fillStyle = p.result === 'NEAR' ? '#ff5d73' : '#7cc8ff';
        g.globalAlpha = 0.55; g.fillRect(c.x - CELL / 2, c.z - CELL / 2, CELL, CELL); g.globalAlpha = 1;
      });
      // satnav line to the current objective
      if (gps.path.length > 1) {
        g.strokeStyle = '#e3c06a'; g.lineWidth = 5; g.lineJoin = 'round'; g.lineCap = 'round';
        g.beginPath(); g.moveTo(f.x, f.z); gps.path.slice(1).forEach(p => g.lineTo(p.x, p.z)); g.stroke();
        const t = gps.path[gps.path.length - 1];
        g.fillStyle = '#e3c06a'; g.strokeStyle = '#120d02'; g.lineWidth = 1.5;
        g.save(); g.translate(t.x, t.z); g.rotate(Math.PI / 4); g.fillRect(-5, -5, 10, 10); g.strokeRect(-5, -5, 10, 10); g.restore();
      }
      // police patrols and how far they see: keep clear, or drive slowly past
      patrols.forEach(pt => {
        if (pt.x < -9000) return;
        g.fillStyle = pt.alert > 0 ? 'rgba(229, 83, 61, .28)' : 'rgba(127, 178, 229, .16)';
        g.beginPath(); g.arc(pt.x, pt.z, PATROL_SIGHT, 0, Math.PI * 2); g.fill();
        g.fillStyle = (Math.floor(performance.now() / 250) % 2) && pt.alert > 0 ? '#e5533d' : '#2a5bd7';
        g.strokeStyle = '#ffffff'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(pt.x, pt.z, 4.2, 0, Math.PI * 2); g.fill(); g.stroke();
      });
      INFORMANTS.forEach(i => {
        g.fillStyle = st.askedInformants.includes(i.id) ? '#8d8f94' : '#ffe14d';
        g.beginPath(); g.arc(i.x, i.z, 3.6, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#13213a'; g.lineWidth = 1.2; g.stroke();
      });
      g.restore();
      // player arrow (always pointing up)
      g.save(); g.translate(R, R);
      g.fillStyle = '#ffffff'; g.strokeStyle = '#13213a'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, -14); g.lineTo(10, 10); g.lineTo(0, 4); g.lineTo(-10, 10); g.closePath(); g.stroke(); g.fill();
      g.restore();
      // north marker rides the ring
      if (north.current) {
        const rr = cv.clientWidth / 2, th = heading - Math.PI;
        north.current.style.transform = `translate(-50%,-50%) translate(${Math.sin(th) * rr}px, ${-Math.cos(th) * rr}px)`;
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="radar">
      <canvas ref={canvas} width={320} height={320} />
      <div className="radar-n" ref={north}>N</div>
    </div>
  );
}
