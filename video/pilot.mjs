// Autopilot for the pitch footage: walks the thief to his car, drives the right-hand lane through the street grid
// and parks by a destination, then walks him to a door or an informant. It drives through the game's own touch
// stick, so the physics, animations and camera are exactly what a player gets. Installed into the page (dev
// server modules); each game step of film() advances it by 1/60 s.
export async function installPilot(page) {
  await page.evaluate(async () => {
    const [world, input, actions, npcs] = await Promise.all([import('/src/game/world.ts'), import('/src/game/input.ts'), import('/src/game/actions.ts'), import('/src/scene/Npcs.tsx')]);
    const { CELL, N, ARC, PARKED, PARKED_CIVILIAN } = world;
    const rt = window.__rt, g = () => window.__game.getState();
    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    const nodeXY = ([i, j]) => ({ x: j * CELL, z: i * CELL });
    const right = (dx, dz) => ({ x: -dz, z: dx }); // heading (dx, dz) → its right-hand side
    const LANE = 2;
    const nearArc = (x, z) => Math.hypot(x - ARC.x, z - ARC.z) < 36;
    const parked = [...PARKED_CIVILIAN, PARKED.police, PARKED.taxi];
    /** a directed street edge is usable when it isn't on the roundabout and no parked car sits in its lane */
    function edgeOk(a, b) {
      const A = nodeXY(a), B = nodeXY(b);
      if (nearArc((A.x + B.x) / 2, (A.z + B.z) / 2)) return false;
      const l = Math.hypot(B.x - A.x, B.z - A.z), dx = (B.x - A.x) / l, dz = (B.z - A.z) / l, r = right(dx, dz);
      return !parked.some(p => {
        const u = (p.x - A.x) * dx + (p.z - A.z) * dz, v = (p.x - A.x) * r.x + (p.z - A.z) * r.z;
        return u > -4 && u < l + 4 && v > 0.3 && v < 4;
      });
    }
    function bfs(from, to, heading) {
      const key = n => n.join(','), prev = new Map([[key(from), null]]), q = [from];
      while (q.length) {
        const n = q.shift();
        if (key(n) === key(to)) break;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          // never straight back the way the car came (it can't turn on the spot)
          if (n === from && heading && dj * heading.x + di * heading.z < -0.5) continue;
          const m = [n[0] + di, n[1] + dj];
          if (m[0] < 0 || m[0] > N || m[1] < 0 || m[1] > N || prev.has(key(m)) || !edgeOk(n, m)) continue;
          prev.set(key(m), n); q.push(m);
        }
      }
      if (!prev.has(key(to))) return null;
      const path = []; for (let n = to; n; n = prev.get(key(n))) path.unshift(n);
      return path;
    }
    /** node path → lane points: offset to the right of travel, corners offset by both streets */
    function lanePoints(nodes) {
      return nodes.map((n, k) => {
        const P = nodeXY(n), a = nodes[k - 1] && nodeXY(nodes[k - 1]), b = nodes[k + 1] && nodeXY(nodes[k + 1]);
        const d = (p, q) => { const l = Math.hypot(q.x - p.x, q.z - p.z) || 1; return { x: (q.x - p.x) / l, z: (q.z - p.z) / l }; };
        const d1 = a ? d(a, P) : null, d2 = b ? d(P, b) : null;
        let off = { x: 0, z: 0 };
        if (d1 && d2 && Math.abs(d1.x * d2.x + d1.z * d2.z) < 0.5) { const r1 = right(d1.x, d1.z), r2 = right(d2.x, d2.z); off = { x: (r1.x + r2.x) * LANE, z: (r1.z + r2.z) * LANE }; }
        else { const dd = d2 ?? d1, r = right(dd.x, dd.z); off = { x: r.x * LANE, z: r.z * LANE }; }
        return { x: P.x + off.x, z: P.z + off.z, turn: !!(d1 && d2 && Math.abs(d1.x * d2.x + d1.z * d2.z) < 0.5) };
      });
    }
    /** the grid node ahead of the car, to plan from */
    function nodeAhead() {
      const hx = Math.sin(rt.ch), hz = Math.cos(rt.ch);
      let best = null;
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
        const P = nodeXY([i, j]), dx = P.x - rt.cx, dz = P.z - rt.cz, d = Math.hypot(dx, dz);
        if (d < 3 || (dx * hx + dz * hz) / d < 0.7 || nearArc(P.x, P.z) && d > 40) continue;
        if (!best || d < best.d) best = { n: [i, j], d };
      }
      return best.n;
    }

    /** directed lane stop by a pavement point: every side of its block, both directions, nearest reachable first */
    function planDrive(x, z, before) {
      const r = Math.max(0, Math.min(N - 1, Math.floor(z / CELL))), c = Math.max(0, Math.min(N - 1, Math.floor(x / CELL)));
      const corners = [[r, c], [r, c + 1], [r + 1, c + 1], [r + 1, c]];
      const sideDist = [z - r * CELL, (c + 1) * CELL - x, (r + 1) * CELL - z, x - c * CELL].map(Math.abs);
      const heading = { x: Math.sin(rt.ch), z: Math.cos(rt.ch) };
      // plan from the node ahead without turning back; failing that, from any nearby node (the car turns round)
      const starts = [[nodeAhead(), heading, 0]];
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
        const P0 = nodeXY([i, j]), d = Math.hypot(P0.x - rt.cx, P0.z - rt.cz);
        if (d < 50 && !(nearArc(P0.x, P0.z) && d > 40)) starts.push([[i, j], null, d / 4 + 20]);
      }
      const opts = [];
      for (const [start, hd, penalty] of starts) for (let k = 0; k < 4; k++) for (const [a, b] of [[corners[k], corners[(k + 1) % 4]], [corners[(k + 1) % 4], corners[k]]]) {
        if (!start || !edgeOk(a, b)) continue;
        const A = nodeXY(a), B = nodeXY(b), l = Math.hypot(B.x - A.x, B.z - A.z), dx = (B.x - A.x) / l, dz = (B.z - A.z) / l, rr = right(dx, dz);
        const proj = (x - A.x) * dx + (z - A.z) * dz, u = Math.max(9, Math.min(l - 4, proj - before));
        const stop = { x: A.x + dx * u + rr.x * LANE, z: A.z + dz * u + rr.z * LANE };
        const nodes = bfs(start, a, hd);
        if (!nodes) continue;
        const all = [...nodes, b];
        if (all.some((n, i) => i > 1 && n.join() === all[i - 2].join())) continue; // no U-turns on the way
        const farSide = (x - A.x) * rr.x + (z - A.z) * rr.z < 0;
        opts.push({ stop, nodes: all, cost: sideDist[k] * 10 + Math.hypot(stop.x - x, stop.z - z) * 2 + nodes.length + (farSide ? 25 : 0) + penalty });
      }
      opts.sort((p, q) => p.cost - q.cost);
      if (!opts.length) throw new Error(`no route to ${x},${z} from car at ${rt.cx.toFixed(0)},${rt.cz.toFixed(0)}`);
      return opts[0];
    }

    const P = window.__pilot = {
      task: null, queue: [], log: [], left: 0,
      get done() { return !P.task && !P.queue.length; },
      /** tasks: {walk: [{x, z}…], face?, within?} · {enterCar: true} · {drive: {x, z}, before?} · {exitCar: true} · {press: code} · {wait: frames} */
      run(...tasks) { P.queue.push(...tasks); },
      /** a walk from beside the parked car to (x, z): round its tail or nose when the point is on its far side */
      aroundCar(p) {
        const fx = Math.sin(rt.ch), fz = Math.cos(rt.ch), lx = Math.cos(rt.ch), lz = -Math.sin(rt.ch);
        const dx = p.x - rt.cx, dz = p.z - rt.cz;
        if (rt.mode !== 'drive' && Math.hypot(rt.px - rt.cx, rt.pz - rt.cz) > 4) return [p];
        if (dx * lx + dz * lz > 0) return [p];
        const s = dx * fx + dz * fz < 0 ? -3.6 : 3.6;
        return [{ x: rt.cx + fx * s + lx * 1.5, z: rt.cz + fz * s + lz * 1.5 }, p];
      },
      carDoor() { return { x: rt.cx + Math.cos(rt.ch) * 1.9, z: rt.cz - Math.sin(rt.ch) * 1.9 }; },
      stop() { input.input.stick.x = 0; input.input.stick.y = 0; input.input.held.delete('brake'); P.task = null; },
      start(t) {
        if (t.drive) {
          const plan = planDrive(t.drive.x, t.drive.z, t.before ?? 6);
          const pts = [...lanePoints(plan.nodes).slice(0, -1), { ...plan.stop, end: true }];
          // the first corner counts as a turn when the car isn't already pointing down the street after it
          if (pts.length > 1) { const B = pts[0], C = pts[1], l = Math.hypot(C.x - B.x, C.z - B.z) || 1; pts[0].turn = Math.abs(Math.sin(rt.ch) * (C.x - B.x) / l + Math.cos(rt.ch) * (C.z - B.z) / l) < 0.5; }
          P.log.push({ drive: pts.map(p => [Math.round(p.x), Math.round(p.z)]) });
          return { kind: 'drive', pts, seg: 0, stuck: 0, back: 0 };
        }
        if (t.walk) return { kind: 'walk', pts: t.round ? P.aroundCar(t.walk.at(-1)) : [...t.walk], face: t.face, within: t.within ?? 0.45, stuck: 0 };
        if (t.enterCar) return { kind: 'walk', pts: [P.carDoor()], within: 0.6, car: true, stuck: 0 };
        if (t.exitCar) { actions.doAction('KeyF'); return { kind: 'wait', frames: 40 }; }
        if (t.press) { actions.doAction(t.press); return { kind: 'wait', frames: t.after ?? 20 }; }
        if (t.wait) return { kind: 'wait', frames: t.wait };
        throw new Error('unknown task ' + JSON.stringify(t));
      },
      tick(dt) {
        if (!P.task && P.queue.length) P.task = P.start(P.queue.shift());
        const t = P.task, st = input.input.stick;
        if (!t || t.kind !== 'drive') P.left = 0;
        if (!t) return;
        if (t.kind === 'wait') { if (--t.frames <= 0) P.task = null; return; }
        if (t.kind === 'walk') {
          const goal = t.pts[0], dx = goal.x - rt.px, dz = goal.z - rt.pz, d = Math.hypot(dx, dz);
          const arrived = d < (t.pts.length > 1 ? 1.2 : t.within) || (t.car && actions.near.car && d < 3);
          if (arrived && t.pts.length > 1) { t.pts.shift(); return; }
          if (arrived || t.stuck > 1.2) {
            st.x = 0; st.y = 0;
            if (t.car) { actions.doAction('KeyF'); P.task = { kind: 'wait', frames: 45 }; return; }
            if (t.face !== undefined) rt.ph = rt.ph + wrap(t.face - rt.ph) * Math.min(1, dt * 6);
            rt.camYaw = rt.camYaw + wrap(rt.ph - rt.camYaw) * Math.min(1, dt * 3);
            if (rt.pSpeed < 0.15 && (t.face === undefined || Math.abs(wrap(t.face - rt.ph)) < 0.05)) P.stop();
            return;
          }
          // held by something (a car, a wall): give up on this point after a moment
          const moved = t.last ? Math.hypot(rt.px - t.last.x, rt.pz - t.last.z) : 1;
          t.last = { x: rt.px, z: rt.pz };
          if (moved < 0.5 * 2.9 * dt) t.stuck += dt; else t.stuck = 0;
          const wx = dx / d, wz = dz / d, fx = Math.sin(rt.camYaw), fz = Math.cos(rt.camYaw), k = Math.min(1, d / 1.2 + 0.25);
          st.y = (wx * fx + wz * fz) * k; st.x = (wz * fx - wx * fz) * k;
          rt.camYaw = rt.camYaw + wrap(rt.ph - rt.camYaw) * Math.min(1, dt * 2.2);
          return;
        }
        // drive: pure pursuit along the lane polyline (from where the car started), so after any bump it steers back
        // onto the lane instead of cutting a corner through a building
        const poly = t.poly ?? (t.poly = [{ x: rt.cx, z: rt.cz }, ...t.pts]);
        const segLen = i => Math.hypot(poly[i + 1].x - poly[i].x, poly[i + 1].z - poly[i].z) || 1;
        const proj = i => ((rt.cx - poly[i].x) * (poly[i + 1].x - poly[i].x) + (rt.cz - poly[i].z) * (poly[i + 1].z - poly[i].z)) / segLen(i);
        while (t.seg < poly.length - 2 && proj(t.seg) > segLen(t.seg) - 2.5) t.seg++;
        const pts = t.pts, last = poly[poly.length - 1], toEnd = Math.hypot(last.x - rt.cx, last.z - rt.cz);
        // metres still to drive along the lane, for film()'s skim: the middle of a long drive needn't be filmed
        P.left = Math.hypot(poly[t.seg + 1].x - rt.cx, poly[t.seg + 1].z - rt.cz);
        for (let k = t.seg + 1; k < poly.length - 1; k++) P.left += segLen(k);
        const look = 5 + Math.abs(rt.cv) * 0.35;
        let i = t.seg, u = Math.max(0, proj(i)) + look;
        while (u > segLen(i) && i < poly.length - 2) { u -= segLen(i); i++; }
        u = Math.min(u, segLen(i));
        const target = { x: poly[i].x + (poly[i + 1].x - poly[i].x) * u / segLen(i), z: poly[i].z + (poly[i + 1].z - poly[i].z) * u / segLen(i) };
        const B = poly[t.seg + 1];
        const err = wrap(Math.atan2(target.x - rt.cx, target.z - rt.cz) - rt.ch);
        // slow for the next corner and for the stop
        let vt = 11; // under the patrols' speeding limit (12.5 m/s)
        for (let k = t.seg; k < pts.length; k++) if (pts[k].turn) { const d = Math.hypot(pts[k].x - rt.cx, pts[k].z - rt.cz); vt = Math.min(vt, 5.5 + Math.max(0, d - 7) * 0.5); break; }
        vt = Math.min(vt, Math.sqrt(2 * 3.2 * Math.max(0, toEnd - 0.6)));
        if (Math.abs(err) > 0.9) vt = Math.min(vt, 3.5);
        // give way: a car in the lane ahead (traffic, a patrol) and we wait behind it
        const hx = Math.sin(rt.ch), hz = Math.cos(rt.ch);
        let yieldTo = false;
        for (const b of t.waited > 5 ? [] : npcs.trafficBoxes) {
          if (!b) continue;
          const bx = (b[0] + b[1]) / 2 - rt.cx, bz = (b[2] + b[3]) / 2 - rt.cz, ahead = bx * hx + bz * hz, side = bx * hz - bz * hx;
          if (ahead > 1.5 && ahead < 12 && Math.abs(side) < 3.2) { vt = Math.min(vt, Math.max(0, (ahead - 5.5) * 0.8)); yieldTo = true; }
        }
        t.waited = yieldTo && Math.abs(rt.cv) < 0.5 ? (t.waited ?? 0) + dt : 0;
        if (t.seg >= poly.length - 2 && (toEnd < 1.6 || (toEnd < 4 && Math.abs(rt.cv) < 0.6))) {
          st.x = 0; st.y = 0; input.input.held.add('brake');
          if (Math.abs(rt.cv) < 0.3) { P.stop(); }
          return;
        }
        // reverse out when something holds the car
        if (t.back > 0) { t.back -= dt; st.y = -0.8; st.x = Math.sign(err); input.input.held.delete('brake'); return; }
        if (Math.abs(rt.cv) < 1 && vt > 2) { t.stuck += dt; if (t.stuck > 1.4) { t.stuck = 0; t.back = 1.7; } } else t.stuck = 0;
        st.x = Math.max(-1, Math.min(1, -err * 2.6));
        st.y = Math.max(-1, Math.min(1, (vt - rt.cv) * 0.35));
        input.input.held.delete('brake');
      },
    };
    // film() steps the game 1/60 s at a time: advance the pilot with it
    const step = window.__step;
    window.__step = (n = 1) => { for (let i = 0; i < n; i++) { P.tick(1 / 60); step(1); } };
    window.__near = actions.near;
    return true;
  });
}
