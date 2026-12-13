// The pitch edit: picks shots out of one take's clips, adds the full-frame cards, and lays the narration over it
// as subtitles, so the video can be dubbed line by line. One EDL makes both cuts: the YouTube one, and with --x the
// X one (≤ 2:20: beats and shots marked skipX dropped whole, x* fields override). Both at 60 fps.
//   node cut.mjs <take> [edl.json] [--x]   → work/<take>/pitch-yt.mp4 (or pitch-x.mp4), .srt, script and chapters
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { renderStills, renderSeqs } from './cards.mjs';
import { encryptMap, scanCalldata, proofCard, outroCard, heistGold } from './scenes.mjs';

const args = process.argv.slice(2), X = args.includes('--x'), [take = 'take5.noindex', edlArg] = args.filter(a => !a.startsWith('--'));
const cutName = X ? 'x' : 'yt';
const root = join('work', take), clipsDir = join(root, 'clips'), out = join(root, `edit-${cutName}`);
rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'seg'), { recursive: true }); mkdirSync(join(out, 'png'), { recursive: true });
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a]);
const probe = f => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString();
const clipIds = readdirSync(clipsDir).filter(f => f.endsWith('.mp4')).map(f => f.slice(0, -4));
const clipFile = name => {
  const id = clipIds.find(i => i === name || i.endsWith(`-${name}`));
  if (!id) throw new Error(`no clip "${name}" in ${clipsDir}`);
  return join(clipsDir, `${id}.mp4`);
};
const round = JSON.parse(readFileSync(join(root, 'round.json'), 'utf8'));
const facts = existsSync(join(root, 'facts.json')) ? JSON.parse(readFileSync(join(root, 'facts.json'), 'utf8')) : {};
const short = h => `${h.slice(0, 8)}…${h.slice(-4)}`;
const plainText = s => s.replace(/<[^>]+>/g, '');
/** Subtitle rules: at most two lines of 42 characters, cut after punctuation, a sentence end starts a new subtitle. */
const MAX = 84; // two lines of 42
function splitCue(text) {
  if (text.length <= MAX) return [text];
  // whole sentences first (merged while they fit), so a subtitle never ends in the middle of a list
  const sents = (text.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? []).map(x => x.trim());
  if (sents.length > 1 && sents.join(' ').length === text.length) {
    const out = [];
    for (const x of sents) { if (out.length && `${out.at(-1)} ${x}`.length <= MAX) out[out.length - 1] += ` ${x}`; else out.push(x); }
    return out.flatMap(splitCue);
  }
  // halve it at the space nearest the middle, preferring a break right after punctuation, then recurse
  const mid = text.length / 2;
  let best = -1, score = Infinity;
  for (let i = 1; i < text.length - 1; i++) {
    if (text[i] !== ' ') continue;
    const s = Math.abs(i - mid) - (/[.!?]/.test(text[i - 1]) ? 14 : /[,:;]/.test(text[i - 1]) ? 9 : 0) + (WEAK.test(text.slice(0, i)) ? 30 : 0);
    if (s < score) { score = s; best = i; }
  }
  return [...splitCue(text.slice(0, best)), ...splitCue(text.slice(best + 1))];
}
/** never end a line on a word that leans on the next one */
const WEAK = /\b(the|a|an|of|to|and|or|in|on|at|by|for|with|your|its|is|that)$/i;
/** The words a judge should catch even with the sound off. */
const KEYS = ['never what you learned', 'never decrypted', 'the same gas', 'the amount is yours', 'onchain randomness', 'refused onchain', 'Never what I learned.', 'never decrypted.', 'Nothing leaks.', 'Only I see how much.', 'on ciphertext', 'Not one answer.', 'never decrypted', 'encrypted randomness', 'startSolo', 'HeistGold', 'ERC-7984',
  'only I see how much', 'only I can decrypt', 'same gas', 'caught onchain', 'verified on Sepolia', "Zama's FHE", 'resolve', 'finalize', 'No wallet needed.'];
const highlight = s => KEYS.reduce((a, k) => a.replace(k, `<b>${k}</b>`), s);
/** Two balanced lines: break at the space nearest the middle, preferring one right after punctuation. */
function twoLines(text) {
  if (text.length <= 42) return highlight(text);
  const mid = text.length / 2;
  let best = -1, score = Infinity;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== ' ') continue;
    const s = Math.abs(i - mid) - (/[,.:;!?]/.test(text[i - 1]) ? 9 : 0) + (WEAK.test(text.slice(0, i)) ? 30 : 0);
    if (s < score) { score = s; best = i; }
  }
  return highlight(text.slice(0, best) + '\u0001' + text.slice(best + 1)).replace('\u0001', '<br>');
}
const vars = { ...facts, URL: process.env.SITE_URL ?? facts.URL ?? (X ? 'link in the post' : 'link in the description') };
const fill = v => (typeof v === 'string' ? v.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`) : Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);
let EDL = fill(JSON.parse(readFileSync(edlArg ?? 'edl.json', 'utf8')));
const unfilled = JSON.stringify(EDL).match(/\{\{\w+\}\}/g);
if (unfilled) console.warn('  unfilled:', [...new Set(unfilled)].join(' '));
const forCut = o => (X ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, o[`x${k[0].toUpperCase()}${k.slice(1)}`] ?? v])) : o);
EDL = EDL.filter(b => !(X && b.skipX)).map(b => ({ ...forCut(b), shots: b.shots.filter(s => !(X && s.skipX)).map(forCut) }));
let stepNo = 0;
for (const b of EDL) if (b.chapter) b.chapter.n = `Step ${++stepNo}`;

// ------------------------------------------------------------------ cards
const CARDS = {
  compare: `<div class="card">
    <h1 style="font-size:88px">On a public chain, this heist is over <span class="y">in one block.</span></h1>
    <table><tr><th>The secret</th><th>On a public chain</th><th>In Heist City</th></tr>
    <tr><td>Where the gold is</td><td class="r">anyone reads it</td><td class="y">encrypted, placed by onchain randomness</td></tr>
    <tr><td>Police roadblocks</td><td class="r">visible, so you drive around them</td><td class="y">encrypted, one more after every move</td></tr>
    <tr><td>The safe code</td><td class="r">read it, open it first try</td><td class="y">never decrypted</td></tr>
    <tr><td>Your getaway route</td><td class="r">copied before you leave</td><td class="y">encrypted until the heist is over</td></tr>
    <tr><td>Your haul</td><td class="r">everyone sees your balance</td><td class="y">only you can read it</td></tr></table>
    <p class="note">Every secret is encrypted with Zama's FHE, and the contract still plays the game on it.</p></div>`,
  proof: `<div class="card" style="display:grid;align-content:center">
    <h1>Proof, <span class="y">not promises</span></h1>
    <table style="max-width:1400px">
      <tr><td>Both contracts verified on Sepolia Etherscan</td><td class="y" style="text-align:right">HeistCity · HeistGold</td></tr>
      <tr><td>Contract tests, every line and every branch covered</td><td class="y" style="text-align:right">71 passing · 100%</td></tr>
      <tr><td>A won heist and a lost heist cost exactly the same gas</td><td class="y" style="text-align:right">nothing leaks</td></tr>
      <tr><td>A route that cheats, like one under the map</td><td class="r" style="text-align:right">caught onchain</td></tr>
      <tr><td>This round: ${round.txs.length} real transactions on Sepolia</td><td class="y" style="text-align:right">recomputed in the browser</td></tr>
    </table></div>`,
  outro: `<div class="card" style="display:grid;align-content:center;justify-items:start">
    <h1 style="font-size:200px;margin:0">Heist City</h1>
    <h2 style="font-size:48px;margin:10px 0 56px;color:#fff">The police see every move. <span class="y">Not one answer.</span></h2>
    <h2 style="margin:0 0 12px;color:#fff;font-weight:600">Play free in your browser · ${vars.URL}</h2>
    <h2 style="margin:0;font-size:30px" class="b">@zama · #ZamaDeveloperProgram · Sepolia</h2>
    <p class="note" style="margin-top:56px">This project is not audited, endorsed or operated by Zama. Use at your own risk.</p></div>`,
};

// ------------------------------------------------------------------ segments
const W = 1920, H = 1080, FPS = 60; // both cuts: a true 60 fps
const norm = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,fps=${FPS},format=yuv420p`;
const enc = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-r', String(FPS), '-an'];
let n = 0, t = 0;
const segs = [], cues = [], shotsAt = [], beatsAt = [], callouts = [];
const stills = Object.entries(CARDS).map(([k, html]) => ({ file: resolve(out, 'png', `card-${k}.png`), html: `<div style="position:absolute;inset:0;background:#070a12"></div>${html}` }));
// the scenes: the city sealed (moving), one real scan's calldata, the contract's scan(), the closing card
const frameOf = (clip, t, crop) => {
  const f = resolve(out, 'png', `frame-${clip}-${t}.png`);
  ff('-ss', String(t < 0 ? probe(clipFile(clip)) + t : t), '-i', clipFile(clip), '-frames:v', '1', ...(crop ? ['-vf', `crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]},scale=1920:1080`] : []), f);
  return f;
};
const lastSafe = clipIds.filter(i => /-safe-\d+-answer$/.test(i)).sort().at(-1).replace(/^\d+-/, '');
const scanCode = readFileSync('../contracts/contracts/HeistCity.sol', 'utf8').split('\n');
const scanStart = scanCode.findIndex(l => l.includes('function scan(')), scanEnd = scanCode.findIndex((l, i) => i > scanStart && /^    }/.test(l));
const SCENES = {
  calldata: () => scanCalldata(facts),
  heistGold: () => heistGold(facts),
  proofCode: () => proofCard(scanCode.slice(scanStart, scanEnd + 1).join('\n'), scanStart + 1),
  outro: () => outroCard({ bg: frameOf('heist', 14.0, [0, 118, 1240, 698]), url: vars.URL,
    shots: [[frameOf('scan-1-answer', 1.2), 'Scan on encrypted data'], [frameOf(lastSafe, 1.5), 'Crack a safe that is never decrypted'], [frameOf('verify', 5), 'Verify every secret yourself']] }),
};
for (const b of EDL) for (const sh of b.shots) if (sh.scene && SCENES[sh.scene]) stills.push({ file: resolve(out, 'png', `scene-${sh.scene}.png`), html: `<div style="position:absolute;inset:0;background:#070a12"></div>${SCENES[sh.scene]()}` });
await renderStills(stills); // the cards first: the segments below are cut from them
stills.length = 0;
const moving = EDL.flatMap(b => b.shots).filter(sh => sh.scene === 'encryptMap');
await renderSeqs(moving.map(sh => ({ dir: resolve(out, 'seq', sh.scene), html: encryptMap(facts), dur: sh.dur })), { fps: FPS });

/** Spread lines over [a, b] in proportion to their length; each line becomes subtitles of at most two lines. */
function place(lines, a, b, beat, first, pos = '') {
  lines = lines.map(plainText);
  const chars = lines.map(l => l.length), total = chars.reduce((x, y) => x + y, 0), span = b - a;
  if (total / span > 17) console.warn(`  "${beat.tag}" ${a.toFixed(1)}–${b.toFixed(1)}s: ${total} chars in ${span.toFixed(1)}s = ${(total / span).toFixed(1)} chars/s (too fast to read and dub)`);
  let c = a;
  lines.forEach((l, i) => {
    const d = (span * chars[i]) / total, parts = splitCue(l), pc = parts.reduce((x, p) => x + p.length, 0);
    let pcur = c;
    parts.forEach(p => {
      const pd = (d * p.length) / pc;
      cues.push({ from: pcur, to: pcur + pd - (p === parts.at(-1) ? 0.15 : 0.04), text: p, tag: beat.tag, first: first && i === 0 && p === parts[0], pos });
      pcur += pd;
    });
    c += d;
  });
}

for (const beat of EDL) {
  const start = t, at = [];
  for (const s of beat.shots) {
    at.push([t, t + s.dur]);
    const f = join(out, 'seg', `${String(n++).padStart(3, '0')}.mp4`);
    if (s.scene === 'encryptMap') {
      ff('-framerate', String(FPS), '-i', resolve(out, 'seq', s.scene, '%04d.png'), '-vf', `${norm},fade=t=in:st=0:d=0.35`, '-t', String(s.dur), ...enc, f);
    } else if (s.scene) {
      ff('-loop', '1', '-i', resolve(out, 'png', `scene-${s.scene}.png`), '-t', String(s.dur), '-vf', `${norm},fade=t=in:st=0:d=0.35,fade=t=out:st=${s.dur - 0.35}:d=0.35`, ...enc, f);
    } else if (s.card) {
      ff('-loop', '1', '-i', join(out, 'png', `card-${s.card}.png`), '-t', String(s.dur), '-vf', `${norm},fade=t=in:st=0:d=0.35,fade=t=out:st=${s.dur - 0.35}:d=0.35`, ...enc, f);
    } else {
      const src = clipFile(s.clip), len = probe(src);
      const from = Math.min((s.from ?? 0) < 0 ? Math.max(0, len + s.from) : s.from ?? 0, Math.max(0, len - 0.5)), dur = Math.min(s.dur, len - from); // a negative from counts back from the end
      if (dur < s.dur - 0.05) console.warn(`  ${s.clip}: wanted ${s.dur}s from ${from}, clip has ${len.toFixed(1)}s; holding the last frame`);
      const vf = [s.crop ? `crop=${s.crop[2]}:${s.crop[3]}:${s.crop[0]}:${s.crop[1]}` : '', norm, s.speed ? `setpts=PTS/${s.speed}` : '', `tpad=stop_mode=clone:stop_duration=${Math.max(0, s.dur - dur / (s.speed ?? 1)).toFixed(3)}`].filter(Boolean).join(',');
      ff('-ss', String(from), '-i', src, '-t', String(s.dur * (s.speed ?? 1)), '-vf', vf, '-t', String(s.dur), ...enc, f);
    }
    segs.push(f);
    shotsAt.push({ s, a: t, b: t + s.dur });
    for (const c of s.callouts ?? []) callouts.push({ ...c, from: t + (c.at ?? 0), to: t + Math.min(s.dur, (c.at ?? 0) + (c.dur ?? s.dur)) });
    t += s.dur;
  }
  if (beat.chapter) callouts.push({ kind: 'chapter', ...beat.chapter, from: start + (beat.chapter.at ?? 0.15), to: start + (beat.chapter.at ?? 0.15) + (beat.chapter.dur ?? 3.4) });
  beatsAt.push({ music: beat.music === undefined ? beatsAt.at(-1)?.music : beat.music, a: start, b: t, beat });
  // a shot with "say" owns those lines: they start just after it starts and end before the next "say" shot begins,
  // so a sentence never runs into a scene it doesn't describe. Without "say", the beat's lines share the beat.
  if (beat.shots.some(s => s.say)) {
    let g = null, k = 0;
    const flush = () => { if (g) place(g.lines, g.a + 0.2, g.b - 0.25, beat, k++ === 0, g.pos); };
    beat.shots.forEach((s, i) => {
      if (s.say) { flush(); g = { lines: s.say, a: at[i][0], b: at[i][1], pos: s.pos ?? beat.pos ?? '' }; } else if (g) g.b = at[i][1];
    });
    flush();
  } else place(beat.lines, start + 0.2, t - 0.25, beat, true);
}
let problems = 0;
cues.forEach((q, i) => {
  const d = q.to - q.from, words = q.text.split(/\s+/).length;
  if (d < Math.max(1.2, 0.3 * words)) { problems++; console.warn(`  subtitle ${i + 1}: ${d.toFixed(2)}s for ${words} words: "${q.text}"`); }
  if (q.text.length / d > 17) { problems++; console.warn(`  subtitle ${i + 1}: ${(q.text.length / d).toFixed(1)} chars/s: "${q.text}"`); }
});
console.log(`subtitle audit: ${problems} problem(s)`);

// subtitles as PNGs, laid over the cut
const PNG = (kind, i) => resolve(out, 'png', `${kind}-${String(i).padStart(3, '0')}.png`);
const subHtml = q => `<div class="subwrap ${q.pos}">
  <div class="sub" id="sub">${twoLines(q.text)}</div>
</div>`;
cues.forEach((q, i) => {
  stills.push({ file: PNG('sub', i), html: subHtml(q) });
});
/** Callouts: the hook, chapter titles, and "the police see / only you see" cards. */
const calloutHtml = c => {
  if (c.kind === 'hook') return `<div class="hookwrap">${c.lines.map((l, i) => `<h1${i ? ' class="y"' : ''}>${l}</h1>`).join('')}${c.sub ? `<p>${c.sub}</p>` : ''}</div>`;
  if (c.kind === 'chapter') return `<div class="chap"><small>${c.n}</small><h3>${c.title}</h3>${c.code ? `<code>${c.code}</code>` : ''}${c.line ? `<p>${c.line}</p>` : ''}</div>`;
  if (c.kind === 'see') return `<div class="see${c.left ? ' left' : ''}"><div class="pol"><small>The police see</small>${c.police}</div><div class="you"><small>Only you see</small>${c.you}</div></div>`;
  if (c.kind === 'chip') return `<div class="chip">${c.text}</div>`;
  if (c.kind === 'label') return `<div class="label" style="left:${c.x}px;top:${c.y}px">${c.text}</div>`;
  throw new Error('callout kind ' + c.kind);
};
callouts.forEach((c, i) => stills.push({ file: c.png = resolve(out, 'png', `call-${String(i).padStart(3, '0')}.png`), html: calloutHtml(c) }));
await renderStills(stills);

writeFileSync(join(out, 'concat.txt'), segs.map(f => `file '${resolve(f)}'`).join('\n'));
ff('-f', 'concat', '-safe', '0', '-i', join(out, 'concat.txt'), '-c', 'copy', join(out, 'base.mp4'));

// ------------------------------------------------------------------ sound
// The game's own music and effects (frontend/public/audio, licences there), laid under the cut: music per beat,
// the night-city ambience under the footage, and each shot's effects at their moments. Kept low enough to talk over.
const AUDIO = resolve('../frontend/public/audio');
const audioFile = name => ['sfx', 'music'].flatMap(d => [`${d}/${name}.mp3`, `${d}/${name}.wav`]).map(f => join(AUDIO, f)).find(existsSync);
const MUSIC_VOL = { title_theme: 0.2, briefing: 0.3, explore_loop: 0.17, heist_action: 0.24 };
function mixAudio(file) {
  const ins = [], chains = [];
  const add = (name, at, dur, { vol = 1, loop = false, fin = 0.01, fout = 0.05, from = 0 } = {}) => {
    const f = audioFile(name);
    if (!f) { console.warn(`  no sound "${name}"`); return; }
    const k = chains.length; // one input per chain
    ins.push(...(loop ? ['-stream_loop', '-1'] : []), '-i', f);
    const ms = Math.round(at * 1000);
    chains.push(`[${k}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=start=${from}:duration=${dur.toFixed(3)},asetpts=PTS-STARTPTS,` +
      `volume=${vol},afade=t=in:d=${fin},afade=t=out:st=${Math.max(0, dur - fout).toFixed(3)}:d=${fout},adelay=delays=${ms}:all=1[a${k}]`);
  };
  // music: one region per run of beats with the same track, overlapping the next by a second for a crossfade
  const runs = [];
  for (const b of beatsAt) { if (runs.at(-1)?.music === b.music) runs.at(-1).b = b.b; else runs.push({ ...b }); }
  runs.forEach((r, i) => {
    if (!r.music) return;
    const last = i === runs.length - 1, dur = r.b - r.a + (last ? 0 : 1.2);
    add(r.music, r.a, dur, { vol: MUSIC_VOL[r.music] ?? 0.2, loop: true, fin: r.a < 0.1 ? 0.4 : 1.2, fout: last ? 1.5 : 1.4 });
  });
  // ambience under every run of footage (not the cards)
  let amb = null;
  const flushAmb = () => { if (amb) add('city_night_ambience_loop', amb.a, amb.b - amb.a, { vol: 0.32, loop: true, fin: 0.6, fout: 0.6 }); amb = null; };
  for (const x of shotsAt) {
    if (x.s.card || x.s.scene || x.s.quiet) { flushAmb(); if (x.s.card || x.s.scene) add('whoosh', Math.max(0, x.a - 0.15), 1, { vol: 0.35 }); continue; }
    if (amb) amb.b = x.b; else amb = { a: x.a, b: x.b };
  }
  flushAmb();
  // effects: [name, seconds into the shot, volume?, seconds long?, looped?]
  for (const x of shotsAt) for (const [name, at, vol = 0.7, len = 6, loop = false] of x.s.sfx ?? []) add(name, x.a + at, Math.min(len, t - x.a - at), { vol, loop, fout: loop ? 1 : 0.3, fin: loop ? 0.6 : 0.01 });
  const graph = chains.join(';') + `;${chains.map((_, k) => `[a${k}]`).join('')}amix=inputs=${chains.length}:normalize=0:dropout_transition=0,` +
    `alimiter=limit=0.7:level=false,afade=t=out:st=${(t - 0.8).toFixed(2)}:d=0.8,atrim=duration=${t.toFixed(3)}[out]`;
  ff(...ins, '-filter_complex', graph, '-map', '[out]', '-ar', '48000', '-c:a', 'pcm_s16le', file);
}
const bed = join(out, 'sound.wav'); // the mix, muxed into the pitch
mixAudio(bed);

/** Lay the callouts and every subtitle over the base cut, each fading in and out. */
function burn(kind, file) {
  const inputs = ['-i', join(out, 'base.mp4')];
  const layers = [...callouts.map(c => ({ ...c, fade: 0.3 })), ...cues.map((q, i) => ({ from: q.from, to: q.to, png: PNG(kind, i), fade: 0.14 }))];
  let graph = '', last = '0:v';
  layers.forEach((q, i) => {
    const d = q.to - q.from;
    inputs.push('-loop', '1', '-framerate', String(FPS), '-t', d.toFixed(3), '-i', q.png);
    graph += `[${i + 1}:v]format=rgba,fade=t=in:st=0:d=${q.fade}:alpha=1,fade=t=out:st=${(d - q.fade).toFixed(3)}:d=${q.fade}:alpha=1,setpts=PTS-STARTPTS+${q.from.toFixed(3)}/TB[s${i}];`;
    graph += `[${last}][s${i}]overlay=0:0:eof_action=pass:enable='between(t,${q.from.toFixed(3)},${q.to.toFixed(3)})'[v${i}];`;
    last = `v${i}`;
  });
  graph += `[${last}]fade=t=in:st=0:d=0.6,fade=t=out:st=${(t - 0.8).toFixed(2)}:d=0.8[out]`;
  const a = inputs.filter(x => x === '-i').length;
  inputs.push('-i', bed);
  ff(...inputs, '-filter_complex', graph, '-map', '[out]', '-map', `${a}:a`, '-t', t.toFixed(3), '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', file);
}
const final = join(root, `pitch-${cutName}.mp4`);
burn('sub', final);

// the same narration as an .srt and a dubbing script
const ts = s => { const ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
writeFileSync(join(root, `pitch-${cutName}.srt`), cues.map((q, i) => `${i + 1}\n${ts(q.from)} --> ${ts(q.to)}\n${q.text}\n`).join('\n'));
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let md = `# Heist City pitch (${X ? 'X' : 'YouTube'} cut): voice script\n\nLength ${mmss(t)} (${t.toFixed(1)} s), ${cues.reduce((a, q) => a + q.text.split(/\s+/).length, 0)} words. Read each line while its subtitle is on screen.\n\n`;
let lastTag = null;
for (const q of cues) {
  if (q.tag !== lastTag) { md += `\n## ${q.tag || (q.from < 1 ? 'Opening' : 'Closing')}\n\n`; lastTag = q.tag; }
  md += `- **${mmss(q.from)}–${mmss(q.to)}** ${q.text}\n`;
}
writeFileSync(join(root, `script-${cutName}.md`), md);
// YouTube chapters: from 0:00, one per step, each at least 10 s
const yt = [{ at: 0, title: 'Heist City: why it needs FHE' }, ...beatsAt.filter(x => x.beat.chapter && x.beat.chapter.yt !== false).map(x => ({ at: x.a, title: x.beat.chapter.yt ?? `${x.beat.chapter.n}: ${x.beat.chapter.title}` }))];
writeFileSync(join(root, `chapters-${cutName}.txt`), yt.map(c => `${mmss(c.at).padStart(5, '0')} ${c.title}`).join('\n') + '\n');
yt.forEach((c, i) => { const next = yt[i + 1]?.at ?? t; if (next - c.at < 10) console.warn(`  chapter "${c.title}" is ${(next - c.at).toFixed(1)}s (YouTube needs 10)`); });
console.log(`pitch ${t.toFixed(1)} s, ${cues.length} subtitles → ${final}`);
