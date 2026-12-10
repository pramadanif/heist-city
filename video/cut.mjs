// The pitch edit: picks shots out of one take's clips, adds the full-frame cards, and lays the narration over it
// as subtitles, so the video can be dubbed line by line. Writes work/<take>/pitch.mp4, pitch.srt and script.md.
//   node cut.mjs <take>
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { renderStills } from './cards.mjs';

const take = process.argv[2] ?? 'take1';
const root = join('work', take), clipsDir = join(root, 'clips'), out = join(root, 'edit');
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
    const s = Math.abs(i - mid) - (/[.!?]/.test(text[i - 1]) ? 14 : /[,:;]/.test(text[i - 1]) ? 9 : 0);
    if (s < score) { score = s; best = i; }
  }
  return [...splitCue(text.slice(0, best)), ...splitCue(text.slice(best + 1))];
}
/** The words a judge should catch even with the sound off. */
const KEYS = ['Never what I learned.', 'never decrypted.', 'Nothing leaks.', 'Only I see how much.', 'on ciphertext', 'Not one answer.', 'never decrypted', 'encrypted randomness', 'startSolo', 'HeistGold', 'ERC-7984',
  'only I see how much', 'only I can decrypt', 'same gas', 'caught onchain', 'verified on Sepolia', "Zama's FHE", 'resolve', 'finalize', 'No wallet needed.'];
const highlight = s => KEYS.reduce((a, k) => a.replace(k, `<b>${k}</b>`), s);
/** Two balanced lines: break at the space nearest the middle, preferring one right after punctuation. */
function twoLines(text) {
  if (text.length <= 42) return highlight(text);
  const mid = text.length / 2;
  let best = -1, score = Infinity;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== ' ') continue;
    const s = Math.abs(i - mid) - (/[,.:;!?]/.test(text[i - 1]) ? 9 : 0);
    if (s < score) { score = s; best = i; }
  }
  return highlight(text.slice(0, best) + '\u0001' + text.slice(best + 1)).replace('\u0001', '<br>');
}
const EDL = JSON.parse(readFileSync(existsSync(join(root, 'edl.json')) ? join(root, 'edl.json') : 'edl.json', 'utf8'));

// ------------------------------------------------------------------ cards
const VAULT = ['Cipher Bank', 'Grand Casino', 'Mirage Jewelers', 'Old Clock Antiques', 'Opaque Gallery', 'Riverside Hotel', 'Secret Perfumery', 'Museum of Keys'];
const txRows = round.txs.map(t => t.split(' ')).map(([fn, ...r]) => `<tr><td>${fn.replace(/\(.*/, '()')}</td><td class="mono b">${short(r.at(-1))}</td></tr>`).join('');
const CARDS = {
  compare: `<div class="card">
    <h1 style="font-size:84px">On a public chain, this game is over <span class="y">in one block.</span></h1>
    <table><tr><th>The secret</th><th>On a public chain</th><th>In Heist City (Zama FHE)</th></tr>
    <tr><td>Where the gold is</td><td class="r">read it from storage</td><td class="y">encrypted, <span class="mono">FHE.randEuint8</span></td></tr>
    <tr><td>Police roadblocks</td><td class="r">visible: drive around them</td><td class="y">encrypted, and more with every move</td></tr>
    <tr><td>The safe code</td><td class="r">read it, open on try one</td><td class="y">never decrypted, scored on ciphertext</td></tr>
    <tr><td>Your getaway route</td><td class="r">copied or front-run</td><td class="y">encrypted, padded to 8 cells</td></tr>
    <tr><td>Your haul</td><td class="r">everyone sees your balance</td><td class="y">ERC-7984: only you can read it</td></tr></table>
    <p class="note">Commit-reveal can't do this: the city has to compute on secrets that no player holds.</p></div>`,
  proof: `<div class="card" style="display:grid;grid-template-columns:1.25fr 1fr;gap:80px;align-content:start">
    <div><h1>Proof, <span class="y">not promises</span></h1>
    <table>
      <tr><td><b>HeistCity</b> <span class="mono b">0x45F6…C5E5</span><br><span class="y">verified on Sepolia Etherscan</span></td></tr>
      <tr><td><b>HeistGold</b> ERC-7984 <span class="mono b">0x7d5c…B7fB</span><br><span class="y">verified on Sepolia Etherscan</span></td></tr>
      <tr><td>69 contract tests · 100% line coverage · CI on every push</td></tr>
      <tr><td>A won and a lost heist cost the same gas: <span class="y">1,983,536</span></td></tr>
      <tr><td>A route under the map → <span class="r">caught onchain</span> <span class="mono b">0x74b1f729…800f</span></td></tr>
    </table></div>
    <div><h2 style="margin:20px 0 10px">This round, on Sepolia</h2><table class="tx">${txRows}</table></div></div>`,
  outro: `<div class="card" style="display:grid;align-content:start;justify-items:start;padding-top:150px">
    <h1 style="font-size:190px">Heist City</h1>
    <h2 style="font-size:52px;margin-bottom:56px">The police see every move. <span class="y">Not one answer.</span></h2>
    <h2 style="margin:0 0 14px;color:#fff">Play free in your browser · no wallet · on Sepolia</h2>
    <h2 style="margin:0" class="b">Link in the post · @zama · #ZamaDeveloperProgram</h2>
    <p class="note" style="margin-top:44px">This project is not audited, endorsed or operated by Zama. Use at your own risk.</p></div>`,
};

// ------------------------------------------------------------------ segments
const W = 1920, H = 1080, FPS = 60;
const norm = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,fps=${FPS},format=yuv420p`;
const enc = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-r', String(FPS), '-an'];
let n = 0, t = 0;
const segs = [], cues = [], shotsAt = [], beatsAt = [], callouts = [];
const stills = Object.entries(CARDS).map(([k, html]) => ({ file: resolve(out, 'png', `card-${k}.png`), html: `<div style="position:absolute;inset:0;background:#070a12"></div>${html}` }));
await renderStills(stills); // the cards first: the segments below are cut from them
stills.length = 0;

/** Spread lines over [a, b] in proportion to their length; each line becomes subtitles of at most two lines. */
function place(lines, a, b, beat, first, top = false) {
  lines = lines.map(plainText);
  const chars = lines.map(l => l.length), total = chars.reduce((x, y) => x + y, 0), span = b - a;
  if (total / span > 17) console.warn(`  "${beat.tag}" ${a.toFixed(1)}–${b.toFixed(1)}s: ${total} chars in ${span.toFixed(1)}s = ${(total / span).toFixed(1)} chars/s (too fast to read and dub)`);
  let c = a;
  lines.forEach((l, i) => {
    const d = (span * chars[i]) / total, parts = splitCue(l), pc = parts.reduce((x, p) => x + p.length, 0);
    let pcur = c;
    parts.forEach(p => {
      const pd = (d * p.length) / pc;
      cues.push({ from: pcur, to: pcur + pd - (p === parts.at(-1) ? 0.15 : 0.04), text: p, tag: beat.tag, code: beat.code, first: first && i === 0 && p === parts[0], top });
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
    if (s.card) {
      ff('-loop', '1', '-i', join(out, 'png', `card-${s.card}.png`), '-t', String(s.dur), '-vf', `${norm},fade=t=in:st=0:d=0.35,fade=t=out:st=${s.dur - 0.35}:d=0.35`, ...enc, f);
    } else {
      const src = clipFile(s.clip), len = probe(src);
      const from = Math.min(s.from ?? 0, Math.max(0, len - 0.5)), dur = Math.min(s.dur, len - from);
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
  beatsAt.push({ music: beat.music === undefined ? beatsAt.at(-1)?.music : beat.music, a: start, b: t });
  // a shot with "say" owns those lines: they start just after it starts and end before the next "say" shot begins,
  // so a sentence never runs into a scene it doesn't describe. Without "say", the beat's lines share the beat.
  if (beat.shots.some(s => s.say)) {
    let g = null, k = 0;
    const flush = () => { if (g) place(g.lines, g.a + 0.2, g.b - 0.25, beat, k++ === 0, g.top); };
    beat.shots.forEach((s, i) => {
      if (s.say) { flush(); g = { lines: s.say, a: at[i][0], b: at[i][1], top: s.pos === 'top' }; } else if (g) g.b = at[i][1];
    });
    flush();
  } else place(beat.lines, start + 0.2, t - 0.25, beat, true);
}
cues.forEach((q, i) => { if (q.to - q.from < 1.2) console.warn(`  subtitle ${i + 1} is on screen only ${(q.to - q.from).toFixed(2)}s: "${q.text}"`); });

// subtitles as PNGs, laid over the cut
const PNG = (kind, i) => resolve(out, 'png', `${kind}-${String(i).padStart(3, '0')}.png`);
const subHtml = q => `<div class="subwrap${q.top ? ' top' : ''}">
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
    if (x.s.card || x.s.quiet) { flushAmb(); if (x.s.card) add('whoosh', Math.max(0, x.a - 0.15), 1, { vol: 0.35 }); continue; }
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
const final = join(root, 'pitch.mp4');
burn('sub', final);

// the same narration as an .srt and a dubbing script
const ts = s => { const ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
writeFileSync(join(root, 'pitch.srt'), cues.map((q, i) => `${i + 1}\n${ts(q.from)} --> ${ts(q.to)}\n${q.text}\n`).join('\n'));
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let md = `# Heist City pitch: dubbing script\n\nLength ${mmss(t)} (${t.toFixed(1)} s). Read each line while its subtitle is on screen.\n\n`;
let lastTag = null;
for (const q of cues) {
  if (q.tag !== lastTag) { md += `\n## ${q.tag || (q.from < 1 ? 'Opening' : 'Closing')}\n\n`; lastTag = q.tag; }
  md += `- **${mmss(q.from)}–${mmss(q.to)}** ${q.text}\n`;
}
writeFileSync(join(root, 'script.md'), md);
console.log(`pitch ${t.toFixed(1)} s, ${cues.length} subtitles → ${final}`);
