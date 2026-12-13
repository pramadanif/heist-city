// Full-frame scenes for the pitch, drawn by Chrome in the game's look: the city as a public contract would show it
// (then encrypted, cell by cell), one real scan as the police receive it, the proof card with the contract's own
// scan(), and the closing card. Each returns HTML; moving ones define window.at(t) for renderSeqs (cards.mjs).
import { pathToFileURL } from 'node:url';

const VAULTS = [['Cipher Bank', 5, 0], ['Grand Casino', 1, 5], ['Mirage Jewelers', 2, 3], ['Old Clock Antiques', 1, 1], ['Opaque Gallery', 4, 6],
  ['Riverside Hotel', 2, 0], ['Secret Perfumery', 6, 3], ['Museum of Keys', 7, 6]];
const EXITS = [['North Station', 0, 0], ['Ring Road', 3, 7], ['Metro', 7, 2], ['Bridge', 4, 0]];
const PLAZA = new Set(['3-3', '3-4', '4-3', '4-4']);
const hex = n => Array.from({ length: n }, (_, i) => '0123456789abcdef'[(i * 7 + n * 3) % 16]).join('');

/**
 * The city map, as a public contract would hand it to the police: the targets, the gold, the roadblocks dropping in,
 * the getaway drawn and driven, and a patrol car heading straight for the gold. Then a sweep seals every cell: the
 * patrol stops and searches, and each move adds a roadblock nobody can see. Moving (9 s).
 */
export function encryptMap(f) {
  const blocks = f.roadblockList, route = f.routeList ?? [];
  const L = 990, T = 76, P = 100.75, C = 94.75;
  const at = k => [L + (k % 8) * P + C / 2, T + Math.floor(k / 8) * P + C / 2];
  const goldCell = VAULTS[f.gold][1] * 8 + VAULTS[f.gold][2];
  const exit = EXITS.find(e => e[1] * 8 + e[2] === route.at(-1));
  const [ex, ey] = at(route.at(-1) ?? 0), off = 70;
  const exitPt = !exit ? [ex, ey] : exit[2] === 0 && exit[1] > 0 ? [ex - off, ey] : exit[1] === 0 ? [ex, ey - off] : exit[2] === 7 ? [ex + off, ey] : [ex, ey + off];
  const routePts = [at(goldCell), ...route.map(at), exitPt];
  const police = [[L + 8 * P + 60, T + 7 * P + C / 2], ...[63, 55, 47, 39, 31, 23, 15, 14, 13, 12, 11].map(at), at(goldCell + 1)];
  const cells = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const k = r * 8 + c, v = VAULTS.findIndex(x => x[1] === r && x[2] === c), e = EXITS.findIndex(x => x[1] === r && x[2] === c);
    let cls = PLAZA.has(`${r}-${c}`) ? 'plaza' : '', label = '';
    if (v >= 0) { cls += v === f.gold ? ' gold' : ' target'; label = VAULTS[v][0].split(' ').at(-1); }
    if (e >= 0) { cls += ' exit'; label = EXITS[e][0]; }
    const bi = blocks.indexOf(k);
    cells.push(`<div class="c ${cls}" data-b="${bi}" data-v="${v}"><span class="l">${label}</span>${bi >= 0 ? '<i class="bar"></i>' : ''}<span class="h">0x${hex(4 + (k % 3))}…</span></div>`);
  }
  const car = (id, body, lights, edge = 'rgba(0,0,0,.6)') => `<g id="${id}"><g transform="scale(1.35)"><rect x="-17" y="-30" width="34" height="60" rx="9" fill="${body}" stroke="${edge}" stroke-width="3"/>
    <rect x="-13" y="-18" width="26" height="14" rx="3" fill="#1d2738"/><rect x="-13" y="10" width="26" height="10" rx="3" fill="#1d2738"/>
    ${lights ? '<rect class="lr" x="-13" y="-2" width="13" height="7" rx="2" fill="#ff3b3b"/><rect class="lb" x="0" y="-2" width="13" height="7" rx="2" fill="#3b7bff"/>' : ''}</g></g>`;
  return `<style>
    .bg { position:absolute; inset:0; background: radial-gradient(ellipse at 50% 30%, #18223a 0%, #070a12 70%); }
    .ttl { position:absolute; left:120px; top:88px; width:640px; }
    .ttl h1 { margin:0; font:400 92px/0.95 'Bebas Neue'; color:#fff; }
    .ttl h1 .r { color:#ff7a66; } .ttl h1 .y { color:#ffcf4a; }
    .ttl p { margin:22px 0 0; font:500 30px/1.4 'Inter'; color:rgba(255,255,255,.82); }
    .ttl ul { margin:28px 0 0; padding:0; list-style:none; font:600 30px/1.7 'Inter'; color:#fff; }
    .ttl li { opacity:0; } .ttl li b { color:#ff7a66; font-weight:700; }
    .move { margin-top:30px; display:inline-block; padding:10px 18px; border-radius:8px; background:rgba(255,207,74,.12); border-left:5px solid #ffcf4a; font:600 28px 'Inter'; color:#fff; opacity:0; }
    .grid { position:absolute; left:${L}px; top:${T}px; width:800px; height:800px; display:grid; grid-template-columns:repeat(8,1fr); gap:6px; }
    .c { position:relative; border-radius:6px; background:#1a2236; border:1px solid rgba(255,255,255,.08); overflow:hidden; display:flex; align-items:flex-end; padding:6px; box-sizing:border-box; }
    .c .l { position:relative; z-index:1; font:700 15px/1.1 'Inter'; color:rgba(255,255,255,.92); }
    .c .h { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font:400 15px 'JetBrains Mono'; color:#ffcf4a; opacity:0; background:#0d1220; z-index:3; }
    .plaza { background:#2a3550; } .target { background:#2b3a5c; } .exit { border:2px dashed #9ec5ff; }
    .gold { background:linear-gradient(135deg,#ffcf4a,#e0a012); } .gold .l { color:#1a1200; }
    .bar { position:absolute; left:10%; right:10%; top:38%; height:24%; border-radius:4px; z-index:2;
      background:repeating-linear-gradient(45deg,#ff5a4e 0 12px,#fff 12px 24px); box-shadow:0 4px 12px rgba(0,0,0,.5); opacity:0; }
    .c.lock { background:#0d1220 !important; border:1px solid rgba(255,207,74,.35) !important; box-shadow:none !important; }
    .c.lock .bar, .c.lock .l { opacity:0 !important; }
    .c.lock::before { content:'🔒'; position:absolute; top:6px; left:8px; font-size:18px; z-index:4; }
    .c.ping { box-shadow: 0 0 0 4px #ffcf4a, 0 0 30px rgba(255,207,74,.7) !important; }
    svg.ov { position:absolute; inset:0; width:1920px; height:1080px; overflow:visible; }
    .bub { position:absolute; padding:10px 16px; border-radius:12px; background:#fff; color:#0a0d14; font:700 24px 'Inter'; white-space:nowrap; opacity:0; box-shadow:0 8px 24px rgba(0,0,0,.5); transform:translate(-50%,-100%); }
    .bub::after { content:''; position:absolute; left:50%; bottom:-10px; margin-left:-10px; border:10px solid transparent; border-top-color:#fff; border-bottom:0; }
    .bub.q { font:800 48px 'Inter'; padding:4px 22px; }
    .tag1 { position:absolute; padding:6px 12px; border-radius:6px; background:#ffcf4a; color:#0a0d14; font:800 18px 'Inter'; opacity:0; transform:translate(-50%,-50%); white-space:nowrap; }
  </style>
  <div class="bg"></div>
  <div class="ttl" id="t1"><h1>A public contract would <span class="r">hand this to the police</span></h1>
    <ul><li>Gold: <b>${f.goldName}</b></li><li>Roadblocks: <b>${blocks.length} cells</b></li><li>Safe code: <b>${f.safeCode}</b></li><li>Your route: <b>${f.routeCells}</b></li></ul></div>
  <div class="ttl" id="t2" style="opacity:0"><h1>In Heist City, <span class="y">every secret is ciphertext</span></h1>
    <p>The gold, the roadblocks, every safe code and your route are encrypted with Zama's FHE. The contract still plays the whole game on them.</p>
    <div class="move" id="mv">Every move: one more roadblock nobody can see</div></div>
  <div class="grid">${cells.join('')}</div>
  <svg class="ov"><polyline id="route" points="${routePts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#ffcf4a" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>
    ${car('me', '#2a2f3c', false, '#ffcf4a')}${car('cop', '#f2f4f8', true)}</svg>
  <div class="bub" id="say">Gold at ${f.goldName.split(' ').at(-1)}. Easy.</div><div class="bub q" id="q">?</div>
  <div class="tag1" id="p1">🔒 +1 roadblock</div><div class="tag1" id="p2">🔒 +1 roadblock</div>
  <script>
    const cs = [...document.querySelectorAll('.c')], t1 = document.getElementById('t1'), t2 = document.getElementById('t2'), lis = [...t1.querySelectorAll('li')];
    const R = ${JSON.stringify(routePts)}, PO = ${JSON.stringify(police)};
    const ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x), cl = x => Math.max(0, Math.min(1, x));
    // a point a fraction u of the way along a polyline, with its heading
    const along = (pts, u) => {
      const seg = []; let tot = 0;
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); tot += d; }
      let d = cl(u) * tot, i = 0; while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
      const a = pts[i], b = pts[i + 1], k = seg[i] ? d / seg[i] : 0;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + 90];
    };
    const rlen = (() => { let s = 0; for (let i = 1; i < R.length; i++) s += Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]); return s; })();
    const route = document.getElementById('route'); route.setAttribute('stroke-dasharray', rlen); 
    const me = document.getElementById('me'), cop = document.getElementById('cop'), say = document.getElementById('say'), q = document.getElementById('q');
    const p1 = document.getElementById('p1'), p2 = document.getElementById('p2'), mv = document.getElementById('mv');
    const pings = [cs[19], cs[44]];
    window.at = t => {
      cs.forEach((el, i) => {
        const r = Math.floor(i / 8), c = i % 8, v = +el.dataset.v, b = +el.dataset.b;
        const pop = ease((t - (v >= 0 ? 0.6 + v * 0.07 : 0.05 + (r + c) * 0.025)) / 0.3);
        const due = 4.2 + (r + c) * 0.16, k = cl((t - due) / 0.25);
        el.style.opacity = pop; el.style.transform = 'scale(' + ((0.85 + 0.15 * pop) * (1 - 0.08 * Math.sin(Math.PI * k))) + ')';
        el.querySelector('.h').style.opacity = k; el.classList.toggle('lock', k > 0.5);
        if (el.classList.contains('gold')) el.style.boxShadow = k > 0.5 ? 'none' : '0 0 ' + (24 + 16 * Math.sin(t * 5)) + 'px rgba(255,207,74,.75)';
        const bar = el.querySelector('.bar');
        if (bar) { const d = ease((t - (1.5 + b * 0.18)) / 0.25); bar.style.opacity = d; bar.style.transform = 'translateY(' + (-40 * (1 - d)) + 'px)';
          el.style.background = k > 0.5 ? '' : (t > 1.5 + b * 0.18 && t < 1.8 + b * 0.18 ? '#7a2222' : ''); }
      });
      lis.forEach((li, i) => { li.style.opacity = ease((t - [0.8, 1.6, 2.2, 2.8][i]) / 0.3); });
      // the getaway, drawn and driven, while it can still be read
      const dr = ease((t - 2.4) / 1.0), hide = 1 - ease((t - 4.6) / 0.5);
      route.setAttribute('stroke-dashoffset', rlen * (1 - dr)); route.setAttribute('opacity', (t > 2.4 ? 0.9 : 0) * hide);
      const m = along(R, ease((t - 2.8) / 1.3)); me.setAttribute('transform', 'translate(' + m[0] + ',' + m[1] + ') rotate(' + m[2] + ')'); me.setAttribute('opacity', (t > 2.8 ? 1 : 0) * hide);
      // the patrol drives for the gold, then loses it when the city is sealed
      const cu = ease((t - 0.8) / 3.6) * 0.92 + (t > 6 ? 0.03 * Math.sin((t - 6) * 2) : 0), cp = along(PO, cu);
      const wob = t > 5.2 ? 25 * Math.sin((t - 5.2) * 3) : 0;
      cop.setAttribute('transform', 'translate(' + cp[0] + ',' + cp[1] + ') rotate(' + (cp[2] + wob) + ')');
      const on = Math.floor(t * 6) % 2 === 0, dim = t > 5.2 ? 0.35 : 1;
      cop.querySelector('.lr').setAttribute('opacity', (on ? 1 : 0.25) * dim); cop.querySelector('.lb').setAttribute('opacity', (on ? 0.25 : 1) * dim);
      say.style.left = cp[0] + 'px'; say.style.top = (cp[1] - 44) + 'px'; say.style.opacity = ease((t - 3.0) / 0.3) * (1 - ease((t - 4.5) / 0.3));
      q.style.left = cp[0] + 'px'; q.style.top = (cp[1] - 44) + 'px'; q.style.opacity = ease((t - 5.3) / 0.3);
      const s = cl((t - 5.4) / 0.6); t1.style.opacity = 1 - s; t2.style.opacity = s; mv.style.opacity = ease((t - 6.6) / 0.4);
      // each move adds a roadblock: the police see a cell change, never which one is a roadblock
      [[p1, pings[0], 7.0], [p2, pings[1], 7.8]].forEach(([tag, cell, t0]) => {
        const a = ease((t - t0) / 0.25) * (1 - ease((t - t0 - 0.9) / 0.3)), rc = cell.getBoundingClientRect();
        tag.style.left = (rc.left + rc.width / 2) + 'px'; tag.style.top = (rc.top - 6) + 'px'; tag.style.opacity = a; cell.classList.toggle('ping', a > 0.3);
      });
    };
  </script>`;
}

/** HeistGold, the ERC-7984 token: where it is used in the round, with this round's own mint as the chain shows it. */
export function heistGold(f, { seen = 'Everyone sees' } = {}) {
  const row = (where, what, chain) => `<div class="hrow"><div class="hw">${where}</div><div class="hx">${what}</div><div class="hc">${chain}</div></div>`;
  return `<style>
    .bg { position:absolute; inset:0; background: radial-gradient(ellipse at 70% 20%, #2a2410 0%, #0a0a0a 70%); }
    h1 { position:absolute; left:120px; top:84px; margin:0; font:400 92px/1 'Bebas Neue'; color:#fff; } h1 .y { color:#ffcf4a; }
    .sub { position:absolute; left:122px; top:188px; font:500 30px 'Inter'; color:rgba(255,255,255,.8); }
    .tbl { position:absolute; left:120px; right:120px; top:262px; border-radius:12px; background:rgba(10,10,12,.88); border:1px solid rgba(255,207,74,.25); padding:8px 32px; }
    .hrow { display:grid; grid-template-columns:300px 1fr 560px; gap:28px; align-items:center; padding:22px 0; border-top:1px solid rgba(255,255,255,.08); }
    .hrow:first-child { border-top:0; }
    .hw { font:700 20px 'Inter'; letter-spacing:.12em; text-transform:uppercase; color:#ffcf4a; }
    .hx { font:600 30px/1.3 'Inter'; color:#fff; }
    .hc { font:400 21px/1.45 'JetBrains Mono'; color:#9ec5ff; word-break:break-all; }
    .hc b { color:#ffcf4a; font-weight:400; }
    .pair { position:absolute; left:120px; right:120px; bottom:190px; display:flex; gap:24px; }
    .pair div { flex:1; padding:20px 28px; border-radius:10px; font:600 32px 'Inter'; color:#fff; }
    .pair .pol { background:rgba(255,122,102,.12); border-left:6px solid #ff7a66; } .pair .you { background:rgba(255,207,74,.12); border-left:6px solid #ffcf4a; }
    .pair small { display:block; margin-bottom:6px; font:700 16px 'Inter'; letter-spacing:.16em; text-transform:uppercase; }
    .pair .pol small { color:#ff9a8a; } .pair .you small { color:#ffcf4a; }
  </style>
  <div class="bg"></div>
  <h1>The haul: <span class="y">HeistGold, an ERC-7984 token</span></h1>
  <div class="sub">A confidential token: balances and amounts are ciphertext onchain</div>
  <div class="tbl">
    ${row('Paid out', 'resolve() mints your bars, still encrypted', `ConfidentialTransfer · ${f.resolveTx.slice(0, 10)}…${f.resolveTx.slice(-4)}`)}
    ${row('The amount', 'a ciphertext handle, not a number', `<b>${f.mintHandle.slice(0, 34)}…</b>`)}
    ${row('Caught?', 'an encrypted zero, minted the same way', 'the same path and the same gas as a win')}
    ${row('Your balance', 'only you can decrypt it, and send it privately', 'confidentialBalanceOf · confidentialTransfer')}
  </div>
  <div class="pair"><div class="pol"><small>${seen}</small>You got away</div><div class="you"><small>Only you see</small>${f.haul} bars of gold</div></div>`;
}

/** One real scan transaction, as the police receive it, split into what each part is. */
export function scanCalldata(f) {
  const row = (tag, val, note, cls = '') => `<div class="row ${cls}"><div class="otag">${tag}</div><div class="val">${val}</div><div class="note">${note}</div></div>`;
  return `<style>
    .bg { position:absolute; inset:0; background: radial-gradient(ellipse at 50% 20%, #18223a 0%, #070a12 72%); }
    h1 { position:absolute; left:120px; top:84px; margin:0; font:400 88px/1 'Bebas Neue'; color:#fff; }
    h1 .y { color:#ffcf4a; }
    .sub { position:absolute; left:122px; top:184px; font:500 28px 'Inter'; color:rgba(255,255,255,.75); }
    .tx { position:absolute; left:120px; right:120px; top:250px; border-radius:10px; background:rgba(8,11,20,.9); border:1px solid rgba(255,255,255,.1); padding:26px 34px; }
    .row { display:grid; grid-template-columns:260px 1fr 520px; gap:28px; align-items:center; padding:18px 0; border-top:1px solid rgba(255,255,255,.08); }
    .row:first-child { border-top:0; }
    .otag { font:700 18px 'Inter'; letter-spacing:.14em; text-transform:uppercase; color:rgba(255,255,255,.55); }
    .val { font:400 25px 'JetBrains Mono'; color:#9ec5ff; word-break:break-all; }
    .note { font:600 26px/1.3 'Inter'; color:#fff; }
    .row.key .val { color:#ffcf4a; }
    .miss { position:absolute; left:120px; right:120px; bottom:190px; display:flex; gap:24px; }
    .miss div { flex:1; padding:22px 28px; border-radius:10px; font:600 30px/1.3 'Inter'; }
    .miss .pol { background:rgba(255,122,102,.12); border-left:6px solid #ff7a66; color:#fff; }
    .miss .you { background:rgba(255,207,74,.1); border-left:6px solid #ffcf4a; color:#fff; }
    .miss small { display:block; font:700 16px 'Inter'; letter-spacing:.16em; text-transform:uppercase; margin-bottom:6px; }
    .miss .pol small { color:#ff9a8a; } .miss .you small { color:#ffcf4a; }
  </style>
  <div class="bg"></div>
  <h1>What the police get from <span class="y">your scan</span></h1>
  <div class="sub">One real transaction on Sepolia · ${f.scanBytes} bytes · ${f.scanTx.slice(0, 10)}…${f.scanTx.slice(-4)}</div>
  <div class="tx">
    ${row('Function', `${f.scanSelector}`, 'scan: so they know you scanned')}
    ${row('Your street', `${f.scanHandle.slice(0, 34)}<br>${f.scanHandle.slice(34)}`, 'encrypted in your browser: 32 bytes of ciphertext', 'key')}
    ${row('Proof', `${f.scanProof.slice(0, 50)}…`, `${f.scanProofBytes} bytes proving you encrypted it yourself`)}
  </div>
  <div class="miss"><div class="pol"><small>Not in it anywhere</small>Where you are, or whether the gold is near</div>
    <div class="you"><small>Comes back to you alone</small>${f.scan1Result === 'NEAR' ? 'NEAR: the gold is within 3 blocks' : 'FAR: the gold is 4+ blocks away'}</div></div>`;
}

/** The proof card: the contract's own scan(), its encrypted steps lit, and what backs the whole game. */
export function proofCard(code, first = 192) {
  const lit = /fromExternal|FHE\.(add|le|allow)\b|_reinforce/;
  const lines = code.split('\n').map((l, i) => `<div class="ln${lit.test(l) ? ' lit' : ''}"><i>${i + first}</i>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/(FHE\.\w+|_reinforce|_absDiff)/g, '<b>$1</b>').replace(/(\/\/.*)$/, '<em>$1</em>')}</div>`).join('');
  const chip = (big, small) => `<div class="pchip"><b>${big}</b><span>${small}</span></div>`;
  return `<style>
    .bg { position:absolute; inset:0; background: radial-gradient(ellipse at 30% 20%, #18223a 0%, #070a12 70%); }
    h1 { position:absolute; left:110px; top:76px; margin:0; font:400 92px/1 'Bebas Neue'; color:#fff; } h1 .y { color:#ffcf4a; }
    .sub { position:absolute; left:112px; top:176px; font:500 28px 'Inter'; color:rgba(255,255,255,.75); }
    .code { position:absolute; left:110px; top:250px; width:1180px; border-radius:10px; background:#0a0e18; border:1px solid rgba(255,255,255,.1); padding:20px 0; }
    .code .bar { padding:0 26px 14px; font:600 18px 'Inter'; color:rgba(255,255,255,.55); }
    .ln { font:400 18.5px/1.7 'JetBrains Mono'; color:#c9d4ea; white-space:pre; padding:0 26px; }
    .ln i { display:inline-block; width:46px; color:rgba(255,255,255,.28); font-style:normal; }
    .ln b { color:#ffcf4a; font-weight:400; } .ln em { color:#6f7f9f; font-style:normal; }
    .ln.lit { background:rgba(255,207,74,.09); box-shadow: inset 4px 0 0 #ffcf4a; }
    .pchips { position:absolute; left:1330px; right:110px; top:250px; display:grid; gap:18px; }
    .pchip { padding:20px 24px; border-radius:10px; background:rgba(8,11,20,.85); border:1px solid rgba(255,255,255,.1); }
    .pchip b { display:block; font:400 46px/1 'Bebas Neue'; color:#ffcf4a; letter-spacing:.01em; }
    .pchip span { display:block; margin-top:6px; font:500 22px/1.35 'Inter'; color:rgba(255,255,255,.85); }
  </style>
  <div class="bg"></div>
  <h1>The rules live <span class="y">in the contract</span></h1>
  <div class="sub">HeistCity.sol: the scanner, computed on ciphertext</div>
  <div class="code"><div class="bar">HeistCity.sol · scan()</div>${lines}</div>
  <div class="pchips">
    ${chip('Verified', 'both contracts on Sepolia Etherscan')}
    ${chip('71 tests · 100%', 'every line and every branch of both contracts')}
    ${chip('Same gas', 'a won and a lost heist cost exactly the same')}
    ${chip('Verify this round', 'every secret decrypted and recomputed in your browser')}
  </div>`;
}

/** The closing card: a real frame of Paris at night behind the name, the way in, and three moments of play. */
export function outroCard({ bg, shots, url }) {
  const src = f => pathToFileURL(f).href;
  return `<style>
    .bg { position:absolute; inset:0; background:url('${src(bg)}') center/cover; }
    .shade { position:absolute; inset:0; background: linear-gradient(90deg, rgba(5,7,13,.94) 0%, rgba(5,7,13,.8) 45%, rgba(5,7,13,.35) 100%); }
    .oname { position:absolute; left:120px; top:120px; margin:0; font:400 210px/0.86 'Bebas Neue'; color:#fff; text-shadow:0 8px 40px rgba(0,0,0,.6); }
    .otag { position:absolute; left:124px; top:330px; font:600 46px 'Inter'; color:#fff; } .otag .y { color:#ffcf4a; }
    .oplay { position:absolute; left:124px; top:430px; display:flex; align-items:center; gap:22px; }
    .obtn { padding:20px 36px; border-radius:10px; background:#ffcf4a; color:#0a0d14; font:800 34px 'Inter'; letter-spacing:.02em; box-shadow:0 10px 40px rgba(255,207,74,.35); }
    .ourl { font:600 32px 'Inter'; color:#fff; }
    .ofacts { position:absolute; left:124px; top:535px; font:500 26px/1.6 'Inter'; color:rgba(255,255,255,.82); }
    .oshots { position:absolute; left:120px; right:520px; bottom:180px; display:grid; grid-template-columns:repeat(3,1fr); gap:26px; }
    .oshot { border-radius:10px; overflow:hidden; border:2px solid rgba(255,255,255,.18); background:#000; aspect-ratio:16/9; position:relative; }
    .oshot img { width:100%; height:100%; object-fit:cover; }
    .oshot span { position:absolute; left:0; right:0; bottom:0; padding:8px 12px; background:linear-gradient(0deg,rgba(0,0,0,.85),rgba(0,0,0,0)); font:700 18px 'Inter'; color:#fff; }
    .ofoot { position:absolute; left:120px; right:120px; bottom:22px; display:flex; justify-content:space-between; font:500 22px 'Inter'; color:rgba(255,255,255,.6); }
  </style>
  <div class="bg"></div><div class="shade"></div>
  <h1 class="oname">Heist City</h1>
  <div class="otag">The police see every move. <span class="y">Not one answer.</span></div>
  <div class="oplay"><div class="obtn">▶ PLAY FREE</div><div class="ourl">${url}</div></div>
  <div class="ofacts">In your browser · no wallet to install · live on Sepolia<br>@zama · #ZamaDeveloperProgram</div>
  <div class="oshots">${shots.map(([f, label]) => `<div class="oshot"><img src="${src(f)}"><span>${label}</span></div>`).join('')}</div>
  <div class="ofoot"><span>Built with Zama's FHEVM · HeistGold is an ERC-7984 token</span><span>This project is not audited, endorsed or operated by Zama. Use at your own risk.</span></div>`;
}
