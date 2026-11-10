// Procedural canvas textures, generated once and cached.
import * as THREE from 'three';

const cache = new Map<string, THREE.CanvasTexture>();

function make(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  cache.set(key, t);
  return t;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, colors: string[], size = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(Math.random() * colors.length) | 0];
    g.globalAlpha = 0.25 + Math.random() * 0.5;
    const s = Math.random() * size + 0.5;
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
  g.globalAlpha = 1;
}

export const asphaltTexture = () => make('asphalt', 1024, 1024, (g, w, h) => {
  g.fillStyle = '#56535c'; g.fillRect(0, 0, w, h);
  // large tonal patches
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = 60 + Math.random() * 180;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, Math.random() < 0.5 ? 'rgba(80,72,86,.35)' : 'rgba(120,112,118,.25)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(g, w, h, 60000, ['#3d3a42', '#6c6873', '#7d7983', '#46434c'], 1.4);
  // cracks
  g.strokeStyle = 'rgba(30,26,34,.75)'; g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    let x = Math.random() * w, y = Math.random() * h;
    g.lineWidth = 1 + Math.random() * 1.6;
    g.beginPath(); g.moveTo(x, y);
    const steps = 6 + Math.random() * 14;
    for (let k = 0; k < steps; k++) { x += (Math.random() - 0.5) * 60; y += (Math.random() - 0.5) * 60; g.lineTo(x, y); }
    g.stroke();
  }
});

export const paverTexture = () => make('pavers', 512, 512, (g, w, h) => {
  g.fillStyle = '#e8d2bd'; g.fillRect(0, 0, w, h);
  const s = 64;
  for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
    const v = Math.random() * 18 - 9;
    g.fillStyle = `rgb(${232 + v},${210 + v},${189 + v})`;
    g.fillRect(x + 2, y + 2, s - 4, s - 4);
  }
  g.strokeStyle = 'rgba(150,120,110,.55)'; g.lineWidth = 3;
  for (let i = 0; i <= w; i += s) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  speckle(g, w, h, 5000, ['#c8b09c', '#f6e6d6', '#b89c8a'], 1.6);
});

export const sandTexture = () => make('sand', 512, 512, (g, w, h) => {
  g.fillStyle = '#efcb9f'; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 30000, ['#e2b98a', '#f8dcb6', '#d8aa7c', '#fff0d8'], 1.8);
  g.strokeStyle = 'rgba(200,160,120,.25)'; g.lineWidth = 2;
  for (let i = 0; i < 30; i++) { const y = Math.random() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * .3, y + 10, w * .6, y - 10, w, y + 4); g.stroke(); }
});

export const frondTexture = () => make('frond', 256, 1024, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  const cx = w / 2;
  // rib
  g.strokeStyle = '#6f7d34'; g.lineWidth = 7; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, h); g.stroke();
  // leaflets angled toward the tip
  for (let y = 30; y < h - 10; y += 11) {
    const t = y / h, len = (w / 2 - 6) * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08));
    for (const s of [-1, 1]) {
      const grd = g.createLinearGradient(cx, y, cx + s * len, y + 40);
      grd.addColorStop(0, '#3f7a2c'); grd.addColorStop(1, '#8fbf4a');
      g.strokeStyle = grd; g.lineWidth = 6 - t * 3;
      g.beginPath(); g.moveTo(cx, y); g.quadraticCurveTo(cx + s * len * 0.6, y + 12, cx + s * len, y + 34 + t * 20); g.stroke();
    }
  }
});

export function neonSignTexture(text: string, neon: string) {
  return make('neon-' + text, 1024, 300, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = '700 190px Quicksand, "Arial Rounded MT Bold", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const [blur, lw, col] of [[40, 22, neon], [18, 14, neon], [0, 8, '#ffffff']] as const) {
      g.shadowColor = neon; g.shadowBlur = blur; g.strokeStyle = col; g.lineWidth = lw;
      g.strokeText(text, w / 2, h / 2 + 8);
    }
  });
}

export function decalTexture(text: string, color: string, bg = 'transparent') {
  return make(`decal-${text}-${color}-${bg}`, 512, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.font = '700 84px "DM Sans", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = color; g.fillText(text, w / 2, h / 2 + 6);
  });
}
