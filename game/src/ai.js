// Lanternwake: the tactician behind the Hollow (and the autopilot that plays the Order in the
// screenshot scenes). For the acting unit it scores every tile it can reach against every foe it
// could strike from there, using the same forecast the player sees: damage, kills, the counter it
// would eat and the cover of the tile. With nothing to strike it closes in along true path distance.
(function (LW) {
  'use strict';

  /** Path distance (terrain costs, units ignored) from every tile to the nearest of `targets`. */
  function distanceField(s, targets) {
    const field = new Array(s.w * s.h).fill(Infinity);
    const open = [];
    for (const t of targets) { field[t.x + t.y * s.w] = 0; open.push({ x: t.x, y: t.y, c: 0 }); }
    while (open.length) {
      open.sort((a, b) => a.c - b.c);
      const cur = open.shift();
      if (cur.c > field[cur.x + cur.y * s.w]) continue;
      for (const [dx, dy] of LW.DIRS) {
        const nx = cur.x + dx, ny = cur.y + dy;
        if (!LW.inBounds(s, nx, ny)) continue;
        const cost = LW.tile(s, nx, ny).cost;
        if (cost === Infinity) continue;
        const c = cur.c + cost;
        if (c < field[nx + ny * s.w]) { field[nx + ny * s.w] = c; open.push({ x: nx, y: ny, c }); }
      }
    }
    return field;
  }

  /** How much harm foes of `u` could do to a unit standing at (x, y) next round (rough). */
  function danger(s, u, x, y) {
    let d = 0;
    for (const f of LW.foesOf(s, u)) {
      const gap = LW.dist(f.x, f.y, x, y);
      if (gap <= f.mov + LW.reachOf(s, f, f.x, f.y)) d += Math.max(1, f.atk - u.def - LW.tile(s, x, y).def);
    }
    return d;
  }

  /**
   * The plan for the active unit: { move: {x, y} | null, act: {kind: 'attack'|'skill', x, y} | null }.
   * `opts.skills` lets the unit use its skill (the autopilot does; the Hollow have none).
   */
  LW.plan = function (s, opts) {
    const u = LW.active(s);
    const o = opts || {};
    const c = LW.CLASSES[u.cls];
    const foes = LW.foesOf(s, u);
    const reach = LW.reachable(s, u);

    // A guardian holds its post until a foe comes near.
    if (c.guard && !foes.some((f) => LW.dist(f.x, f.y, u.x, u.y) <= c.guard)) {
      const here = bestStrikeFrom(s, u, u.x, u.y, foes);
      return { move: null, act: here ? { kind: 'attack', x: here.f.x, y: here.f.y } : null };
    }

    // Healer: mend the most wounded ally in reach.
    if (o.skills && c.skill && c.skill.id === 'mend' && u.cd === 0) {
      const hurtAlly = LW.alliesOf(s, u).filter((a) => a.hp / a.maxHp < 0.6).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (hurtAlly) {
        let spot = null;
        for (const t of reach.values()) {
          if (LW.dist(t.x, t.y, hurtAlly.x, hurtAlly.y) > 3) continue;
          const score = -danger(s, u, t.x, t.y) * 2 + LW.tile(s, t.x, t.y).def * 3 - t.cost * 0.1;
          if (!spot || score > spot.score) spot = { x: t.x, y: t.y, score };
        }
        if (spot) return { move: spot, act: { kind: 'skill', x: hurtAlly.x, y: hurtAlly.y } };
      }
    }

    let best = null;
    for (const t of reach.values()) {
      const pick = bestStrikeFrom(s, u, t.x, t.y, foes);
      if (!pick) continue;
      const tileBonus = LW.tile(s, t.x, t.y).def * 1.5 - danger(s, u, t.x, t.y) * 0.15 - t.cost * 0.05;
      const score = pick.score + tileBonus;
      if (!best || score > best.score) best = { x: t.x, y: t.y, f: pick.f, score };
    }
    if (best) {
      return { move: best.x === u.x && best.y === u.y ? null : { x: best.x, y: best.y }, act: { kind: 'attack', x: best.f.x, y: best.f.y } };
    }

    // Nothing to strike: close in. Ranged units aim to stop at their reach, others to touch.
    const field = distanceField(s, foes);
    const want = u.rmax >= 2 ? u.rmax : 1;
    let go = null;
    for (const t of reach.values()) {
      const d = field[t.x + t.y * s.w];
      if (d === Infinity) continue;
      const score = -Math.abs(d - want) * 3 - d * 0.5 + LW.tile(s, t.x, t.y).def - danger(s, u, t.x, t.y) * (o.careful ? 0.4 : 0.05);
      if (!go || score > go.score) go = { x: t.x, y: t.y, score };
    }
    return { move: go && (go.x !== u.x || go.y !== u.y) ? { x: go.x, y: go.y } : null, act: null };
  };

  /** Best foe for `u` to hit from (x, y), scored by damage, kills and the counter it eats. */
  function bestStrikeFrom(s, u, x, y, foes) {
    let best = null;
    for (const f of foes) {
      if (!LW.inRange(s, u, x, y, f.x, f.y)) continue;
      const fc = LW.forecast(s, u, f, x, y);
      let score = fc.dmg + (fc.kill ? 25 : 0) - fc.counter * 0.8 - (fc.counterKill ? 40 : 0);
      score += (1 - f.hp / f.maxHp) * 6; // finish the wounded
      if (f.cls === 'sage' || f.cls === 'archer' || f.cls === 'spitter') score += 2; // soft targets
      if (!best || score > best.score) best = { f, score };
    }
    return best;
  }
})(window.LW = window.LW || {});
