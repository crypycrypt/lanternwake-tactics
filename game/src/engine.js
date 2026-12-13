// Lanternwake: the rules. A battle is a plain object; every rule is a function of it. Nothing here
// draws or waits: each action returns a list of events (move, hit, heal, push, death, text) that
// main.js plays back as animation, so the same rules drive play, the AI and the screenshot scenes.
// Combat is deterministic, so the forecast the player sees is exactly what happens.
(function (LW) {
  'use strict';

  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const key = (x, y) => x + y * 64;
  const dist = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
  LW.key = key;
  LW.dist = dist;
  LW.DIRS = DIRS;

  function makeUnit(id, cls, x, y, name) {
    const c = LW.CLASSES[cls];
    return {
      id, cls, side: c.side, name: name || c.name, x, y,
      hp: c.hp, maxHp: c.hp, atk: c.atk, def: c.def, mov: c.mov, rmin: c.rmin, rmax: c.rmax, spd: c.spd,
      pierce: !!c.pierce, boss: !!c.boss, cd: 0, alive: true,
      kills: 0, dealt: 0, taken: 0, healed: 0,
    };
  }

  /** A fresh battle for mission `index`. */
  LW.newBattle = function (index) {
    const m = LW.MISSIONS[index];
    const units = [];
    LW.HEROES.forEach((h, i) => units.push(makeUnit(units.length + 1, h.cls, m.heroes[i][0], m.heroes[i][1], h.name)));
    m.foes.forEach((f) => units.push(makeUnit(units.length + 1, f[0], f[1], f[2])));
    const s = {
      mission: index, m, map: m.map, w: LW.MAP_W, h: LW.MAP_H, units,
      round: 0, queue: [], activeId: 0, phase: 'move', moved: false, acted: false,
      origin: null, log: [], result: null, activations: 0,
    };
    addLog(s, `${m.chapter}: ${m.name}.`, 'sys');
    LW.advance(s);
    return s;
  };

  function addLog(s, text, kind) {
    s.log.push({ text, kind: kind || 'info', round: s.round });
    if (s.log.length > 60) s.log.shift();
  }
  LW.addLog = addLog;

  LW.unitById = (s, id) => s.units.find((u) => u.id === id);
  LW.active = (s) => LW.unitById(s, s.activeId);
  LW.unitAt = (s, x, y) => s.units.find((u) => u.alive && u.x === x && u.y === y) || null;
  LW.inBounds = (s, x, y) => x >= 0 && y >= 0 && x < s.w && y < s.h;
  LW.tile = (s, x, y) => LW.TERRAIN[s.map[y][x]];
  LW.foesOf = (s, u) => s.units.filter((o) => o.alive && o.side !== u.side);
  LW.alliesOf = (s, u) => s.units.filter((o) => o.alive && o.side === u.side);

  /** Initiative: everyone alive, fastest first; on a tie the Order before the Hollow, then by id. */
  function roundOrder(s) {
    return s.units.filter((u) => u.alive)
      .sort((a, b) => b.spd - a.spd || (a.side === 'order' ? -1 : 1) - (b.side === 'order' ? -1 : 1) || a.id - b.id)
      .map((u) => u.id);
  }

  /** The next `n` activations after the current one, with a marker where a new round starts. */
  LW.upcoming = function (s, n) {
    const out = [];
    let q = s.queue.filter((id) => LW.unitById(s, id).alive);
    let round = s.round;
    while (out.length < n) {
      if (q.length === 0) {
        round += 1;
        out.push({ marker: round });
        q = roundOrder(s);
        if (q.length === 0) break;
      }
      out.push({ id: q.shift(), round });
    }
    return out;
  };

  /** Place in this round's remaining order (1 = acts next), or 0 for the active unit / done. */
  LW.queuePos = function (s, id) {
    const q = s.queue.filter((qid) => LW.unitById(s, qid).alive);
    const i = q.indexOf(id);
    return i < 0 ? 0 : i + 1;
  };

  /** End the current activation and hand the turn to the next living unit. */
  LW.advance = function (s) {
    if (s.result) return [];
    const events = [];
    for (;;) {
      if (s.queue.length === 0) {
        s.round += 1;
        s.queue = roundOrder(s);
        addLog(s, `Round ${s.round} begins.`, 'round');
        events.push({ type: 'round', round: s.round });
      }
      const id = s.queue.shift();
      const u = LW.unitById(s, id);
      if (!u || !u.alive) continue;
      s.activeId = id;
      s.phase = 'move';
      s.moved = false;
      s.acted = false;
      s.origin = { x: u.x, y: u.y };
      s.activations += 1;
      if (u.cd > 0) u.cd -= 1;
      const regen = LW.CLASSES[u.cls].regen;
      if (regen && u.hp < u.maxHp) {
        const amt = Math.min(regen, u.maxHp - u.hp);
        u.hp += amt;
        addLog(s, `${u.name} drinks the dark water: +${amt} HP.`, 'foe');
        events.push({ type: 'heal', id: u.id, amount: amt, hp: u.hp });
      }
      events.push({ type: 'turn', id });
      return events;
    }
  };

  /** Movement cost of entering (x, y) for `u`; Infinity when it cannot. */
  function stepCost(s, u, x, y) {
    if (!LW.inBounds(s, x, y)) return Infinity;
    const t = LW.tile(s, x, y);
    if (t.cost === Infinity) return Infinity;
    const o = LW.unitAt(s, x, y);
    if (o && o.side !== u.side) return Infinity; // foes block; allies may be passed through
    return t.cost;
  }

  /**
   * Every tile `u` can end its move on this activation: Map key -> { x, y, cost, prev }.
   * Includes its own tile (cost 0). Allies can be passed through but not stood on.
   */
  LW.reachable = function (s, u, budget) {
    const mov = budget === undefined ? u.mov : budget;
    const best = new Map();
    best.set(key(u.x, u.y), { x: u.x, y: u.y, cost: 0, prev: null });
    const open = [{ x: u.x, y: u.y, cost: 0 }];
    while (open.length) {
      open.sort((a, b) => a.cost - b.cost);
      const cur = open.shift();
      if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
      for (const [dx, dy] of DIRS) {
        const nx = cur.x + dx, ny = cur.y + dy;
        const c = cur.cost + stepCost(s, u, nx, ny);
        if (c > mov) continue;
        const k = key(nx, ny);
        const prev = best.get(k);
        if (!prev || c < prev.cost) {
          best.set(k, { x: nx, y: ny, cost: c, prev: key(cur.x, cur.y) });
          open.push({ x: nx, y: ny, cost: c });
        }
      }
    }
    // Allies can be walked through but not stood on: drop their tiles (pathTo rebuilds routes through them).
    for (const [k, v] of best) {
      const o = LW.unitAt(s, v.x, v.y);
      if (o && o !== u) best.delete(k);
    }
    return best;
  };

  /** Path of tiles from the unit to (x, y) inside a reachable map (start excluded). */
  LW.pathTo = function (s, u, reach, x, y) {
    // Rebuild with ally tiles kept so paths through allies reconstruct.
    const full = new Map();
    full.set(key(u.x, u.y), { x: u.x, y: u.y, cost: 0, prev: null });
    const open = [{ x: u.x, y: u.y, cost: 0 }];
    while (open.length) {
      open.sort((a, b) => a.cost - b.cost);
      const cur = open.shift();
      for (const [dx, dy] of DIRS) {
        const nx = cur.x + dx, ny = cur.y + dy;
        const c = cur.cost + stepCost(s, u, nx, ny);
        if (c > u.mov) continue;
        const k = key(nx, ny);
        const prev = full.get(k);
        if (!prev || c < prev.cost) {
          full.set(k, { x: nx, y: ny, cost: c, prev: key(cur.x, cur.y) });
          open.push({ x: nx, y: ny, cost: c });
        }
      }
    }
    const path = [];
    let n = full.get(key(x, y));
    while (n && n.prev !== null) {
      path.unshift({ x: n.x, y: n.y });
      n = full.get(n.prev);
    }
    return path;
  };

  /** Ranged reach bonus from standing on high ground. */
  LW.reachOf = function (s, u, x, y) {
    const t = LW.tile(s, x, y);
    return u.rmax + (t.high && u.rmax >= 2 ? 1 : 0);
  };

  /** Can `u`, standing at (x, y), attack a unit at (tx, ty)? */
  LW.inRange = function (s, u, x, y, tx, ty) {
    const d = dist(x, y, tx, ty);
    return d >= u.rmin && d <= LW.reachOf(s, u, x, y);
  };

  /** Tiles inside `u`'s attack range from (x, y). */
  LW.rangeTiles = function (s, u, x, y, rmin, rmax) {
    const lo = rmin === undefined ? u.rmin : rmin;
    const hi = rmax === undefined ? LW.reachOf(s, u, x, y) : rmax;
    const out = [];
    for (let ty = 0; ty < s.h; ty++) for (let tx = 0; tx < s.w; tx++) {
      const d = dist(x, y, tx, ty);
      if (d >= lo && d <= hi) out.push({ x: tx, y: ty });
    }
    return out;
  };

  /** Allies of the attacker (other than the attacker) next to the target: +2 damage each. */
  LW.flankers = function (s, att, def) {
    let n = 0;
    for (const [dx, dy] of DIRS) {
      const o = LW.unitAt(s, def.x + dx, def.y + dy);
      if (o && o !== att && o.side === att.side) n++;
    }
    return n;
  };

  /** Raw damage `att` deals to `def` (def standing on its own tile). */
  LW.damage = function (s, att, def, extra, flank) {
    const armour = att.pierce ? 0 : def.def;
    const ground = LW.tile(s, def.x, def.y).def;
    return Math.max(1, att.atk - armour - ground + (extra || 0) + (flank || 0) * 2);
  };

  /**
   * What happens if `att` attacks `def` from (ax, ay): { dmg, flank, kill, counter, counterKill, after, attAfter }.
   * The attacker is treated as standing at (ax, ay).
   */
  LW.forecast = function (s, att, def, ax, ay, opts) {
    const o = opts || {};
    const ox = att.x, oy = att.y;
    att.x = ax; att.y = ay;
    const flank = o.noFlank ? 0 : LW.flankers(s, att, def);
    const dmg = Math.max(1, Math.round(LW.damage(s, att, def, o.extra, flank) * (o.scale || 1)));
    const kill = dmg >= def.hp;
    let counter = 0;
    if (!kill && !o.noCounter && LW.inRange(s, def, def.x, def.y, ax, ay)) {
      const ground = LW.tile(s, ax, ay).def;
      counter = Math.max(1, def.atk - (def.pierce ? 0 : att.def) - ground);
    }
    att.x = ox; att.y = oy;
    return {
      dmg, flank, kill, counter,
      counterKill: counter >= att.hp,
      after: Math.max(0, def.hp - dmg),
      attAfter: Math.max(0, att.hp - counter),
    };
  };

  /** Damage the target's armour and cover soaked up from `src`'s blow (shown as a guard). */
  function soaked(s, src, u) {
    if (!src) return 0;
    return Math.max(0, (src.pierce ? 0 : u.def) + Math.max(0, LW.tile(s, u.x, u.y).def));
  }

  function hurt(s, src, u, amount, events, label) {
    const dealt = Math.min(amount, u.hp);
    const blocked = soaked(s, src, u);
    u.hp -= dealt;
    u.taken += dealt;
    if (src) src.dealt += dealt;
    events.push({ type: 'hit', id: u.id, from: src ? src.id : 0, amount, hp: u.hp, label, blocked });
    if (u.hp <= 0) {
      u.alive = false;
      if (src) src.kills += 1;
      events.push({ type: 'death', id: u.id });
      addLog(s, `${u.name} falls.`, u.side === 'order' ? 'bad' : 'good');
    }
  }

  /** Move the active unit to (x, y). */
  LW.move = function (s, x, y) {
    const u = LW.active(s);
    const reach = LW.reachable(s, u);
    if (!reach.has(key(x, y))) return null;
    const path = LW.pathTo(s, u, reach, x, y);
    s.origin = { x: u.x, y: u.y };
    u.x = x; u.y = y;
    s.moved = true;
    s.phase = 'action';
    return [{ type: 'move', id: u.id, path }];
  };

  /** Put the active unit back where its activation began (only before it acts). */
  LW.undoMove = function (s) {
    const u = LW.active(s);
    if (!s.moved || s.acted) return null;
    u.x = s.origin.x; u.y = s.origin.y;
    s.moved = false;
    s.phase = 'move';
    return [{ type: 'snap', id: u.id }];
  };

  /** The active unit attacks `def`. */
  LW.attack = function (s, def) {
    const att = LW.active(s);
    if (!def || !def.alive || def.side === att.side || !LW.inRange(s, att, att.x, att.y, def.x, def.y)) return null;
    const f = LW.forecast(s, att, def, att.x, att.y);
    const events = [{ type: 'lunge', id: att.id, to: def.id }];
    hurt(s, att, def, f.dmg, events, f.flank ? `FLANK x${f.flank}` : '');
    addLog(s, `${att.name} hits ${def.name} for ${f.dmg}${f.flank ? ` (flank +${f.flank * 2})` : ''}.`, att.side === 'order' ? 'good' : 'bad');
    if (def.alive && f.counter) {
      events.push({ type: 'lunge', id: def.id, to: att.id });
      hurt(s, def, att, f.counter, events, 'COUNTER');
      addLog(s, `${def.name} counters for ${f.counter}.`, def.side === 'order' ? 'good' : 'bad');
    }
    s.acted = true;
    finishCheck(s, events);
    return events;
  };

  /** Skill targets for the active unit standing where it is: list of {x, y}. */
  LW.skillTargets = function (s, u) {
    const sk = LW.CLASSES[u.cls].skill;
    if (!sk || u.cd > 0) return [];
    if (sk.id === 'bash') return LW.foesOf(s, u).filter((f) => dist(u.x, u.y, f.x, f.y) === 1).map((f) => ({ x: f.x, y: f.y }));
    if (sk.id === 'volley') {
      const hi = LW.reachOf(s, u, u.x, u.y);
      return LW.rangeTiles(s, u, u.x, u.y, 2, hi).filter((t) => LW.tile(s, t.x, t.y).cost !== Infinity || LW.unitAt(s, t.x, t.y));
    }
    if (sk.id === 'mend') return LW.alliesOf(s, u).filter((a) => dist(u.x, u.y, a.x, a.y) <= 3 && a.hp < a.maxHp).map((a) => ({ x: a.x, y: a.y }));
    if (sk.id === 'step') return LW.foesOf(s, u).filter((f) => dist(u.x, u.y, f.x, f.y) <= 5 && stepSpot(s, u, f)).map((f) => ({ x: f.x, y: f.y }));
    return [];
  };

  /** Tiles a volley aimed at (x, y) covers. */
  LW.volleyArea = function (s, x, y) {
    return [[0, 0], ...DIRS].map(([dx, dy]) => ({ x: x + dx, y: y + dy })).filter((t) => LW.inBounds(s, t.x, t.y));
  };

  /** The free tile next to `f` Shadowstep lands on: the one nearest the scout. */
  function stepSpot(s, u, f) {
    let best = null;
    for (const [dx, dy] of DIRS) {
      const x = f.x + dx, y = f.y + dy;
      if (!LW.inBounds(s, x, y) || LW.tile(s, x, y).cost === Infinity) continue;
      const o = LW.unitAt(s, x, y);
      if (o && o !== u) continue;
      const d = dist(u.x, u.y, x, y);
      if (!best || d < best.d) best = { x, y, d };
    }
    return best;
  }
  LW.stepSpot = stepSpot;

  /** Preview of a skill aimed at (x, y): { hits: [{unit, dmg, kill}], heal, land, push }. */
  LW.skillPreview = function (s, x, y) {
    const u = LW.active(s);
    const sk = LW.CLASSES[u.cls].skill;
    const t = LW.unitAt(s, x, y);
    if (sk.id === 'bash' && t) {
      const f = LW.forecast(s, u, t, u.x, u.y, { extra: 2, noCounter: true });
      const px = t.x + (t.x - u.x), py = t.y + (t.y - u.y);
      const blocked = !LW.inBounds(s, px, py) || LW.tile(s, px, py).cost === Infinity || !!LW.unitAt(s, px, py);
      const dmg = f.dmg + (blocked ? 3 : 0);
      return { hits: [{ unit: t, dmg, kill: dmg >= t.hp }], push: blocked ? null : { x: px, y: py }, slam: blocked };
    }
    if (sk.id === 'volley') {
      const hits = LW.volleyArea(s, x, y).map((p) => LW.unitAt(s, p.x, p.y)).filter((o) => o && o.side !== u.side)
        .map((o) => { const f = LW.forecast(s, u, o, u.x, u.y, { scale: 0.7, noCounter: true, noFlank: true }); return { unit: o, dmg: f.dmg, kill: f.kill }; });
      return { hits, area: LW.volleyArea(s, x, y) };
    }
    if (sk.id === 'mend' && t) return { hits: [], heal: { unit: t, amount: Math.min(10, t.maxHp - t.hp) } };
    if (sk.id === 'step' && t) {
      const land = stepSpot(s, u, t);
      const f = LW.forecast(s, u, t, land.x, land.y, { extra: 3, noCounter: true });
      return { hits: [{ unit: t, dmg: f.dmg, kill: f.kill }], land };
    }
    return { hits: [] };
  };

  /** Use the active unit's skill on (x, y). */
  LW.useSkill = function (s, x, y) {
    const u = LW.active(s);
    const sk = LW.CLASSES[u.cls].skill;
    if (!LW.skillTargets(s, u).some((t) => t.x === x && t.y === y)) return null;
    const p = LW.skillPreview(s, x, y);
    const events = [{ type: 'skill', id: u.id, skill: sk.id, x, y }];
    if (sk.id === 'bash') {
      const h = p.hits[0];
      events.push({ type: 'lunge', id: u.id, to: h.unit.id });
      hurt(s, u, h.unit, h.dmg, events, p.slam ? 'SLAMMED' : 'BASH');
      if (h.unit.alive && p.push) {
        h.unit.x = p.push.x; h.unit.y = p.push.y;
        events.push({ type: 'push', id: h.unit.id, x: p.push.x, y: p.push.y });
      }
      addLog(s, `${u.name} bashes ${h.unit.name} for ${h.dmg}${p.slam ? ', slamming it' : ''}.`, 'good');
    } else if (sk.id === 'volley') {
      events.push({ type: 'volley', id: u.id, x, y });
      for (const h of p.hits) hurt(s, u, h.unit, h.dmg, events, 'VOLLEY');
      addLog(s, `${u.name} looses an Ember Volley: ${p.hits.length} foe${p.hits.length === 1 ? '' : 's'} hit.`, 'good');
    } else if (sk.id === 'mend') {
      const h = p.heal;
      h.unit.hp += h.amount;
      u.healed += h.amount;
      events.push({ type: 'heal', id: h.unit.id, amount: h.amount, hp: h.unit.hp, from: u.id });
      addLog(s, `${u.name} mends ${h.unit === u ? 'their own wounds' : h.unit.name}: +${h.amount} HP.`, 'heal');
    } else if (sk.id === 'step') {
      const h = p.hits[0];
      u.x = p.land.x; u.y = p.land.y;
      events.push({ type: 'blink', id: u.id, x: p.land.x, y: p.land.y });
      events.push({ type: 'lunge', id: u.id, to: h.unit.id });
      hurt(s, u, h.unit, h.dmg, events, 'SHADOWSTEP');
      addLog(s, `${u.name} shadowsteps behind ${h.unit.name} for ${h.dmg}.`, 'good');
    }
    u.cd = sk.cd + 1; // ticks down at the start of its next activation
    s.acted = true;
    s.moved = true;
    finishCheck(s, events);
    return events;
  };

  function finishCheck(s, events) {
    const order = s.units.filter((u) => u.alive && u.side === 'order').length;
    const foes = s.units.filter((u) => u.alive && u.side === 'hollow');
    const boss = s.units.find((u) => u.boss);
    if (order === 0) s.result = 'defeat';
    else if (foes.length === 0 || (s.m.goal === 'boss' && boss && !boss.alive)) {
      s.result = 'victory';
      if (foes.length) {
        for (const f of foes) f.alive = false, events.push({ type: 'flee', id: f.id });
        addLog(s, 'With their abbot gone, the Hollow scatter into the mist.', 'sys');
      }
    }
    if (s.result) {
      addLog(s, s.result === 'victory' ? 'Victory! The lanterns burn on.' : 'Defeat. The last lantern gutters out.', s.result === 'victory' ? 'good' : 'bad');
      events.push({ type: 'end', result: s.result });
    }
  }

  /** Battle summary for the result screen. */
  LW.summary = function (s) {
    const heroes = s.units.filter((u) => u.side === 'order');
    const mvp = heroes.slice().sort((a, b) => (b.dealt + b.healed + b.kills * 5) - (a.dealt + a.healed + a.kills * 5))[0];
    return {
      rounds: s.round,
      dealt: heroes.reduce((n, u) => n + u.dealt, 0),
      taken: heroes.reduce((n, u) => n + u.taken, 0),
      healed: heroes.reduce((n, u) => n + u.healed, 0),
      kills: heroes.reduce((n, u) => n + u.kills, 0),
      fallen: heroes.filter((u) => !u.alive).length,
      mvp,
      heroes,
    };
  };
})(window.LW = window.LW || {});
