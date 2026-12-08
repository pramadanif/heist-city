// Generates the spoken audio with ElevenLabs, once: the briefing dialogue (one MP3 per line, a voice per speaker)
// and the Zama spot on the jumbotron. The MP3s are committed and the game only plays the files; this script
// calls the API again only for a clip whose text, voice or model changed (see scripts/voices.lock.json),
// so re-running it costs no credits.
// Usage (the key is read from the environment and never written anywhere):
//   ELEVENLABS_API_KEY=... node scripts/gen-voices.mjs
// Writes public/audio/voice/*.mp3 and src/game/voices.json (line index → duration in seconds).
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const KEY = process.env.ELEVENLABS_API_KEY;
const MODEL = 'eleven_v3'; // v3 reads the [bracketed] delivery directions below
// default ElevenLabs voices (usable on the free plan): George, deep and mature, for the Boss; Liam, younger, for
// the thief; Sarah, warm and assured, for the advert
const VOICES = { 'THE BOSS': process.env.BOSS_VOICE ?? 'JBFqnCBsd6RMkjVDRZzb', YOU: process.env.THIEF_VOICE ?? 'TX3LPaxmHKxFdv7VOQHJ', NARRATOR: process.env.NARRATOR_VOICE ?? 'EXAVITQu4vr4xnSDxMaL' };

/** How each line is delivered: the subtitle's words with acting directions and pauses. Keyed by the subtitle. */
const DIRECTION = {
  'You’re late.': '[low, unimpressed] You’re late.',
  'You said it couldn’t wait.': '[slightly out of breath] You said it couldn’t wait.',
  'Tonight the mayor’s friends emptied the city’s emergency fund. Forty million euros, in gold.': '[quietly, bitter] Tonight the mayor’s friends emptied the city’s emergency fund. [pause] Forty million euros… in gold.',
  'They hid it in one of eight buildings in this quarter. A bank, a casino, a hotel, a museum, a few shops.': '[matter-of-fact] They hid it in one of eight buildings in this quarter. A bank, a casino, a hotel, a museum… a few shops.',
  'Then we search all eight.': '[determined] Then we search all eight.',
  'No time. They sealed which one onchain, encrypted. Nobody can read it, not even the police they paid to guard it.': '[serious] No time. They sealed which one onchain, encrypted. [lower voice] Nobody can read it… not even the police they paid to guard it.',
  'The police set three roadblocks the same way. Hidden. Encrypted. Waiting for you.': '[grim] The police set three roadblocks the same way. Hidden. Encrypted. [quietly] Waiting for you.',
  'So how do I find it?': '[uneasy] So how do I find it?',
  'Encryption cuts both ways. Your scanner and my informants can ask the encrypted city questions, and only you can read the answers.': '[slyly] Encryption cuts both ways. Your scanner and my informants can ask the encrypted city questions… [pause] and only you can read the answers.',
  'Find the gold. Pick a clean way out. Give it back to the people it was stolen from.': '[firm] Find the gold. Pick a clean way out. [softer, sincere] Give it back to the people it was stolen from.',
  'And if I pick wrong?': '[nervous half-laugh] And if I pick wrong?',
  'Then the police win. You have five minutes. Go.': '[cold] Then the police win. [pause] You have five minutes. [urgent] Go.',
};

/** The jumbotron advert, read as one spot. */
const SPOT = '[warm, confident] Zama. Confidential, by design. [pause] Imagine using your data… without ever revealing it. With fully homomorphic encryption, it stays encrypted, even while it’s being used. [pause] Private balances. Sealed bids. Hidden game moves. All on a public blockchain. [playful] Tonight, even the police can’t see where the gold is. [pause] [warm] Build it yourself, at docs dot zama dot ai. [softly] Zama.';

const root = new URL('../', import.meta.url);
const outDir = new URL('public/audio/voice/', root);
const lockFile = new URL('scripts/voices.lock.json', root);
fs.mkdirSync(outDir, { recursive: true });
const lock = fs.existsSync(lockFile) ? JSON.parse(fs.readFileSync(lockFile, 'utf8')) : {};
const duration = file => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file.pathname]).toString().trim();

/** Makes `name`.mp3 unless an identical clip already exists. */
async function clip(name, voice, text) {
  const file = new URL(`${name}.mp3`, outDir);
  const hash = crypto.createHash('sha1').update(`${MODEL}|${voice}|${text}`).digest('hex').slice(0, 16);
  if (fs.existsSync(file) && lock[name] === hash) return file;
  if (!KEY) { console.error(`${name} needs (re)generating: set ELEVENLABS_API_KEY.`); process.exit(1); }
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: MODEL, voice_settings: { stability: 0.5 } }), // v3: 0.5 = "natural"
  });
  if (!r.ok) { console.error(`${name}: ${r.status} ${await r.text()}`); process.exit(1); }
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  lock[name] = hash;
  fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2) + '\n');
  console.log(`${name} generated`);
  return file;
}

const src = fs.readFileSync(new URL('src/game/prologue.ts', root), 'utf8');
const lines = [...src.matchAll(/\{ (?:who: '([^']+)', )?text: '((?:[^'\\]|\\.)*)', shot: '(\w+)'/g)].map(m => ({ who: m[1], text: m[2].replace(/\\'/g, "'") }));
const durations = {};
for (const [i, l] of lines.entries()) {
  if (!l.who) continue;
  durations[i] = duration(await clip(`line-${i}`, VOICES[l.who], DIRECTION[l.text] ?? l.text));
}
fs.writeFileSync(new URL('src/game/voices.json', root), JSON.stringify(durations, null, 2) + '\n');
await clip('zama-spot', VOICES.NARRATOR, SPOT);
console.log('done:', Object.keys(durations).length, 'lines and the spot');
