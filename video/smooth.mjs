// How smooth is the footage really: for each clip (or a finished cut), the share of frames identical to the one
// before. A 60 fps file can still hold ~25 fps of motion with every other frame repeated; this catches that.
//   node smooth.mjs <take> [file.mp4 …]   (clips of moving shots should repeat almost nothing)
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, basename } from 'node:path';

const [take, ...files] = process.argv.slice(2);
const list = files.length ? files : readdirSync(join('work', take, 'clips')).filter(f => f.endsWith('.mp4')).sort().map(f => join('work', take, 'clips', f));
for (const f of list) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-vf', 'tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const d = [...stderr.matchAll(/YAVG=([\d.]+)/g)].map(m => +m[1]);
  const still = d.filter(x => x < 0.05).length;
  // the longest run of moving frames tells a moving shot from a static one
  let run = 0, best = 0;
  for (const x of d) { run = x >= 0.05 ? run + 1 : 0; best = Math.max(best, run); }
  console.log(`${basename(f).padEnd(24)} ${String(d.length + 1).padStart(5)} frames  ${((100 * still) / Math.max(1, d.length)).toFixed(0).padStart(3)}% repeated  longest motion run ${best}`);
}
