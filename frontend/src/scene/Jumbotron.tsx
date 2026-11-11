// A giant LED screen on the block north of the Étoile, facing the Arc: a looping Zama spot about confidential
// computing, with a scrolling ticker, and a narrator who reads it out when the player walks or drives close.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CITY, MANSARD_H, SLAB } from '../game/cityGen';
import { QUAY_X, RIVER_W, TITLE_HERO, cellCenter } from '../game/world';
import { BRIDGE_Z } from './Landscape';
import { focus } from '../game/runtime';
import { useGame } from '../game/store';
import { play } from '../game/audio';

const W = 1024, H = 576, SLIDE = 5; // canvas pixels, seconds per slide
const YELLOW = '#ffd208';

type Slide = { kicker: string; title: string; body: string; say: string; logo?: boolean };
const SLIDES: Slide[] = [
  { kicker: '', title: '', body: 'Confidential by design', say: 'Zama. Confidential, by design.', logo: true },
  { kicker: 'Fully homomorphic encryption', title: 'Compute on encrypted data', body: 'Your data stays encrypted, even while it is being used.', say: 'Imagine using your data… without ever revealing it. With fully homomorphic encryption, it stays encrypted, even while it’s being used.' },
  { kicker: 'The Zama Protocol', title: 'Confidential smart contracts', body: 'Private balances, sealed bids, hidden game state. On public blockchains.', say: 'Private balances. Sealed bids. Hidden game moves. All on a public blockchain.' },
  { kicker: 'Tonight in Paris', title: 'The gold is encrypted onchain', body: 'Nobody can read it. Not the police. Not even the deployer.', say: 'Tonight, even the police can’t see where the gold is.' },
  { kicker: 'Build with Zama', title: 'docs.zama.ai', body: 'Solidity + FHE. No cryptography PhD required.', say: 'Build it yourself, at docs dot zama dot ai. Zama.', logo: true },
];
const TICKER = '   POWERED BY ZAMA  ·  FULLY HOMOMORPHIC ENCRYPTION  ·  CONFIDENTIAL BY DEFAULT  ·  ENCRYPTED ONCHAIN, VERIFIABLE BY ANYONE  ·  DOCS.ZAMA.AI  ·';

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  const words = text.split(' '); let line = '', yy = y;
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (g.measureText(t).width > maxW && line) { g.fillText(line, x, yy); line = w; yy += lh; } else line = t;
  }
  g.fillText(line, x, yy);
}

export function Jumbotron() {
  const { canvas, tex, logo } = useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const logo = new Image(); logo.src = '/brand/zama-logo.png';
    return { canvas, tex, logo };
  }, []);
  const sites = useMemo(() => SITES(), []);
  const clockTex = useMemo(() => { const c = document.createElement('canvas'); c.width = c.height = 256; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }, []);
  const lastSec = useRef(-1);
  const last = useRef(-1), spoken = useRef(-1e9), slideRef = useRef(-1);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    // redraw at ~12 fps: plenty for a billboard and cheap to upload
    const frame = Math.floor(t * 12); if (frame === last.current) return; last.current = frame;
    const g = canvas.getContext('2d')!;
    const i = Math.floor(t / SLIDE) % SLIDES.length, s = SLIDES[i], k = (t % SLIDE) / SLIDE;
    const fade = Math.min(1, k * 6, (1 - k) * 8);
    if (s.logo) {
      g.fillStyle = YELLOW; g.fillRect(0, 0, W, H);
      g.globalAlpha = fade;
      if (logo.complete && logo.naturalWidth) {
        // the official mark: crop the wordmark out of the square avatar
        const sw = logo.naturalWidth * 0.84, sh = logo.naturalHeight * 0.22, sx = logo.naturalWidth * 0.08, sy = logo.naturalHeight * 0.39;
        const dw = 720, dh = dw * sh / sw;
        g.drawImage(logo, sx, sy, sw, sh, (W - dw) / 2, 150, dw, dh);
      }
      g.fillStyle = '#111111'; g.font = '600 46px "Barlow Condensed", sans-serif'; g.textAlign = 'center';
      g.fillText(s.body.toUpperCase(), W / 2, 400);
      g.globalAlpha = 1;
    } else {
      const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0d0f14'); bg.addColorStop(1, '#1a1c22');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      // a field of cipher digits drifting behind the copy
      g.font = '500 20px "JetBrains Mono", monospace'; g.textAlign = 'left';
      for (let r = 0; r < 18; r++) for (let c = 0; c < 26; c++) {
        const n = Math.sin((r * 31 + c * 17) * 12.9898 + Math.floor(t * 3 + r)) * 43758.5453;
        if ((n - Math.floor(n)) > 0.72) { g.fillStyle = 'rgba(255,210,8,0.10)'; g.fillText(((n * 16) & 15).toString(16), 20 + c * 39, 30 + r * 30); }
      }
      g.globalAlpha = fade;
      g.fillStyle = YELLOW; g.fillRect(70, 110, 10, 230);
      g.font = '700 30px "Barlow Condensed", sans-serif'; g.fillText(s.kicker.toUpperCase(), 105, 140);
      g.fillStyle = '#ffffff'; g.font = '400 92px "Bebas Neue", Impact, sans-serif'; wrap(g, s.title.toUpperCase(), 105, 235, 860, 88);
      g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = '500 34px "Barlow Condensed", sans-serif'; wrap(g, s.body, 105, 380, 820, 40);
      g.globalAlpha = 1;
      // small wordmark in the corner
      g.fillStyle = YELLOW; g.fillRect(W - 170, 40, 120, 44);
      g.fillStyle = '#111'; g.font = '700 30px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.fillText('ZAMA', W - 110, 72);
    }
    // ticker
    g.fillStyle = '#000'; g.fillRect(0, H - 64, W, 64);
    g.fillStyle = YELLOW; g.font = '700 30px "Barlow Condensed", sans-serif'; g.textAlign = 'left';
    const tw = g.measureText(TICKER).width, off = (t * 140) % tw;
    g.fillText(TICKER, -off, H - 22); g.fillText(TICKER, tw - off, H - 22);
    // LED scanlines
    g.fillStyle = 'rgba(0,0,0,0.16)'; for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
    tex.needsUpdate = true;

    // the street clock under each screen shows the player's real local time
    const now = new Date(), sec = now.getSeconds();
    if (sec !== lastSec.current) {
      lastSec.current = sec;
      const cg = (clockTex.image as HTMLCanvasElement).getContext('2d')!;
      cg.clearRect(0, 0, 256, 256);
      cg.fillStyle = '#f4ecd8'; cg.beginPath(); cg.arc(128, 128, 120, 0, Math.PI * 2); cg.fill();
      cg.strokeStyle = '#1d1f23'; cg.lineWidth = 10; cg.stroke();
      cg.fillStyle = '#1d1f23'; cg.font = '600 30px "Playfair Display", serif'; cg.textAlign = 'center'; cg.textBaseline = 'middle';
      ['XII', 'III', 'VI', 'IX'].forEach((n, j) => { const an = j * Math.PI / 2 - Math.PI / 2; cg.fillText(n, 128 + Math.cos(an) * 88, 128 + Math.sin(an) * 88); });
      for (let m = 0; m < 60; m++) { const an = m * Math.PI / 30; const r0 = m % 5 ? 106 : 100; cg.lineWidth = m % 5 ? 2 : 4; cg.beginPath(); cg.moveTo(128 + Math.cos(an) * r0, 128 + Math.sin(an) * r0); cg.lineTo(128 + Math.cos(an) * 112, 128 + Math.sin(an) * 112); cg.stroke(); }
      const hand = (an: number, len: number, w: number, col: string) => { cg.strokeStyle = col; cg.lineWidth = w; cg.lineCap = 'round'; cg.beginPath(); cg.moveTo(128, 128); cg.lineTo(128 + Math.cos(an - Math.PI / 2) * len, 128 + Math.sin(an - Math.PI / 2) * len); cg.stroke(); };
      hand(((now.getHours() % 12) + now.getMinutes() / 60) * Math.PI / 6, 58, 9, '#1d1f23');
      hand((now.getMinutes() + sec / 60) * Math.PI / 30, 84, 6, '#1d1f23');
      hand(sec * Math.PI / 30, 92, 2, '#b8741c');
      cg.fillStyle = '#b8741c'; cg.beginPath(); cg.arc(128, 128, 7, 0, Math.PI * 2); cg.fill();
      clockTex.needsUpdate = true;
    }

    // narrator: reads the current slide when the player is near, at most once a minute, never in menus
    const st = useGame.getState();
    if (i !== slideRef.current) {
      slideRef.current = i;
      const f = focus(), d = Math.min(...sites.map(p => Math.hypot(f.x - p.x, f.z - p.z)));
      const playing = st.phase === 'explore' && st.camMode === 'follow' && !st.muted;
      if (playing && d < 55 && i === 0 && t - spoken.current > 60) {
        spoken.current = t;
        const vol = Math.max(0.3, 1 - d / 60);
        // the recorded spot (scripts/gen-voices.mjs); the browser's own voice only if it is missing
        if (play('zama_spot', { vol: vol * 0.9 }) || !('speechSynthesis' in window)) return;
        speechSynthesis.cancel();
        const voice = bestVoice();
        SLIDES.forEach((sl, n) => {
          // short sentences with a breath in between read like a spot, not a list
          sl.say.split(/(?<=[.?!…])\s+/).forEach((line, j) => {
            const u = new SpeechSynthesisUtterance(line);
            if (voice) u.voice = voice;
            u.lang = voice?.lang ?? 'en-US'; u.volume = vol;
            u.rate = voice && /natural|neural|premium|enhanced|online/i.test(voice.name) ? 1 : 0.94;
            u.pitch = n === 0 || n === SLIDES.length - 1 ? 0.9 : 1;
            speechSynthesis.speak(u);
            if (j === 0 && n < SLIDES.length - 1) { const gap = new SpeechSynthesisUtterance(' '); gap.volume = 0; gap.rate = 0.5; speechSynthesis.speak(gap); }
          });
        });
      }
    }
  });

  return (
    <>
      {sites.map((p, n) => {
        const w = p.width, h = w * 9 / 16;
        return (
          <group key={n} position={[p.x, p.y, p.z]} rotation-y={p.yaw}>
            {/* steel legs (two on a roof, one mast in the street) */}
            {(p.mast ? [0] : [-w * 0.3, w * 0.3]).map(x => (
              <mesh key={x} position={[x, p.legH / 2, -0.4]} material={STEEL}><cylinderGeometry args={[p.mast ? 0.45 : 0.25, p.mast ? 0.6 : 0.3, p.legH, 12]} /></mesh>
            ))}
            <mesh position={[0, p.legH - 0.25, -0.4]} material={STEEL}><boxGeometry args={[w * 0.75, 0.35, 0.35]} /></mesh>
            <group position={[0, p.legH + h / 2, 0]}>
              <mesh position={[0, 0, -0.2]} material={STEEL}><boxGeometry args={[w + 0.5, h + 0.5, 0.35]} /></mesh>
              <mesh><planeGeometry args={[w, h]} /><meshBasicMaterial map={tex} toneMapped={false} color={new THREE.Color(1.25, 1.25, 1.25)} /></mesh>
              <mesh position={[0, 0, -0.39]} rotation-y={Math.PI}><planeGeometry args={[w, h]} /><meshBasicMaterial map={tex} toneMapped={false} color={new THREE.Color(1.1, 1.1, 1.1)} /></mesh>
            </group>
            {/* Parisian street clock on the mast, both faces */}
            <group position={[0, p.mast ? p.legH * 0.55 : p.legH + h + 1.6, p.mast ? -0.4 : -0.2]}>
              <mesh rotation-x={Math.PI / 2} material={STEEL}><cylinderGeometry args={[1.25, 1.25, 0.45, 32]} /></mesh>
              {[0.24, -0.24].map(z => (
                <mesh key={z} position={[0, 0, z]} rotation-y={z < 0 ? Math.PI : 0}><circleGeometry args={[1.1, 40]} /><meshBasicMaterial map={clockTex} toneMapped={false} color={new THREE.Color(1.15, 1.1, 1)} /></mesh>
              ))}
            </group>
          </group>
        );
      })}
    </>
  );
}

const STEEL = new THREE.MeshStandardMaterial({ color: '#1d1f23', metalness: 0.7, roughness: 0.4 });

/** Where the screens stand: one on the roof of the jeweler's block, in view of the title screen, and one on a
 * mast on the far quay of the Seine, behind the Boss in the bridge briefing. */
function SITES() {
  const out: { x: number; y: number; z: number; yaw: number; width: number; legH: number; mast?: boolean }[] = [];
  const c = cellCenter(2, 3);
  const b = CITY.find(x => !x.far && Math.abs(x.x - c.x) < 8 && Math.abs(x.z - c.z) < 8);
  if (b) {
    const roof = SLAB + b.h + 0.65 + MANSARD_H;
    const x = b.x - 3, z = b.z + b.d / 2 - 4;
    out.push({ x, y: roof, z, yaw: Math.atan2(TITLE_HERO.x - x, TITLE_HERO.z - z), width: 12, legH: 1.2 });
  }
  const qx = QUAY_X - RIVER_W - 8, qz = BRIDGE_Z + 18;
  out.push({ x: qx, y: 0, z: qz, yaw: Math.atan2(-80 - qx, BRIDGE_Z - qz), width: 11, legH: 7.5, mast: true });
  return out;
}

/**
 * The most natural English voice the browser offers: neural "Natural"/"Online" voices (Edge, Windows),
 * Apple "Premium"/"Enhanced" voices, then Google's, then any English voice.
 */
function bestVoice(): SpeechSynthesisVoice | null {
  const all = speechSynthesis.getVoices().filter(v => /^en(-|_)/i.test(v.lang));
  const rank = (v: SpeechSynthesisVoice) =>
    /natural|neural/i.test(v.name) ? 0 : /premium/i.test(v.name) ? 1 : /enhanced/i.test(v.name) ? 2 : /online/i.test(v.name) ? 3
    : /google (us|uk) english/i.test(v.name) ? 4 : /^(ava|samantha|allison|zoe|evan|nathan|serena|daniel)\b/i.test(v.name) ? 5 : /en-us/i.test(v.lang) ? 7 : 8;
  return all.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
// voices load asynchronously in Chrome; ask early so the list is ready when the screen first speaks
if (typeof window !== 'undefined' && 'speechSynthesis' in window) speechSynthesis.getVoices();
