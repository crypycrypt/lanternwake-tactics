// Lanternwake: the game loop. Screens (title, briefing, battle, result, ending), mouse and keyboard
// input, playback of the rules' events as animation, the Hollow's turns, and the screenshot scenes
// behind ?shot=battle|skill|title|victory, which play the real rules forward with the autopilot so
// the same query always renders the same frame.
(function (LW) {
  'use strict';
  const { W, H, TS, MX, MY } = LW.LAYOUT;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const statusEl = document.getElementById('status');
  const params = new URLSearchParams(location.search);
  const SHOT = params.get('shot');

  const v = {
    screen: 'title', s: null, vis: new Map(), cursor: { x: 0, y: 0 }, fx: [], t: 0, shake: 0,
    menu: 0, chapter: 0, help: false, threat: false, mode: 'move', busy: false, banner: null,
    summary: null, campaignRounds: 0, ov: null, dirty: true, buttons: [], menuRects: [],
  };
  const anims = [];
  let afterAnims = null;
  let view = { scale: 1, ox: 0, oy: 0 };

  // ------------------------------------------------------------ sizing

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const iw = window.innerWidth, ih = window.innerHeight;
    canvas.width = Math.round(iw * dpr);
    canvas.height = Math.round(ih * dpr);
    const scale = Math.min(iw / W, ih / H);
    view = { scale, ox: (iw - W * scale) / 2, oy: (ih - H * scale) / 2, dpr };
  }
  window.addEventListener('resize', resize);
  resize();

  function toLogical(e) {
    return { x: (e.clientX - view.ox) / view.scale, y: (e.clientY - view.oy) / view.scale };
  }

  function say(msg) { statusEl.textContent = msg; }

  // ------------------------------------------------------------ battle setup

  function syncVis() {
    v.vis = new Map();
    for (const u of v.s.units) v.vis.set(u.id, { x: u.x, y: u.y, alpha: u.alive ? 1 : 0, hp: u.hp, flash: 0, ox: 0, oy: 0, rot: 0 });
  }

  function startMission(i) {
    v.s = LW.newBattle(i);
    syncVis();
    v.fx = [];
    v.celebrate = false;
    v.screen = 'brief';
    const a = LW.active(v.s);
    v.cursor = { x: a.x, y: a.y };
    v.dirty = true;
  }

  function deploy() {
    v.screen = 'battle';
    v.banner = { text: `${v.s.m.chapter}: ${v.s.m.name}`, age: 0, life: 2.2 };
    beginActivation();
  }

  // ------------------------------------------------------------ animation

  const center = (x, y) => [MX + x * TS + 32, MY + y * TS + 30];

  function textFx(x, y, str, color, sub, size) {
    const [cx, cy] = center(x, y);
    v.fx.push({ kind: 'text', x: cx, y: cy - 20, text: str, color, sub, size, age: 0, life: 1.1 });
  }

  function burst(x, y, color, n) {
    const [cx, cy] = center(x, y);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const sp = 30 + Math.random() * 40;
      v.fx.push({ kind: 'spark', x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, color, age: 0, life: 0.6 + Math.random() * 0.3 });
    }
  }

  function ring(x, y, color, r) {
    const [cx, cy] = center(x, y);
    v.fx.push({ kind: 'ring', x: cx, y: cy, color, r: r || 40, age: 0, life: 0.6 });
  }

  function step(dur, update, start) { anims.push({ dur, update, start, k: 0, begun: false }); }

  /** Queue the animation of a list of rule events. */
  function play(events, then) {
    const s = v.s;
    for (const e of events) {
      const u = e.id ? LW.unitById(s, e.id) : null;
      const p = u ? v.vis.get(u.id) : null;
      switch (e.type) {
        case 'move': {
          let from = { x: p.x, y: p.y };
          for (const t of e.path) {
            const a = from, b = t;
            step(0.1, (k) => { p.x = a.x + (b.x - a.x) * k; p.y = a.y + (b.y - a.y) * k; }, () => LW.sfx.step());
            from = t;
          }
          break;
        }
        case 'snap': step(0.01, () => { p.x = u.x; p.y = u.y; }); break;
        case 'lunge': {
          const tgt = LW.unitById(s, e.to);
          step(0.24, (k) => {
            const q = v.vis.get(tgt.id);
            const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
            if (d > 1.5) return;
            const amt = Math.sin(k * Math.PI) * 18;
            p.ox = ((q.x - p.x) / d) * amt; p.oy = ((q.y - p.y) / d) * amt;
          }, () => {
            const q = v.vis.get(tgt.id);
            const d = Math.hypot(q.x - p.x, q.y - p.y);
            LW.sfx.swing();
            if (d > 1.5) {
              const [x0, y0] = center(p.x, p.y), [x1, y1] = center(q.x, q.y);
              const col = u.side === 'order' ? (u.cls === 'sage' ? 'rgba(255,230,140,1)' : 'rgba(255,190,90,1)') : 'rgba(200,255,90,1)';
              v.fx.push({ kind: 'arrow', x0, y0, x1, y1, arc: 30 + d * 6, color: col, age: 0, life: 0.24 });
            }
          });
          break;
        }
        case 'hit': {
          // knocked back away from the attacker, flashing white, then springing back
          const src = e.from ? v.vis.get(e.from) : null;
          const d = src ? Math.hypot(p.x - src.x, p.y - src.y) || 1 : 1;
          const kx = src ? (p.x - src.x) / d : 0, ky = src ? (p.y - src.y) / d : -1;
          step(0.34, (k) => {
            p.flash = 1 - k;
            const push = Math.sin(Math.min(1, k * 1.6) * Math.PI) * 9;
            p.ox = kx * push + Math.sin(k * 60) * 2 * (1 - k);
            p.oy = ky * push;
          }, () => {
            p.hp = e.hp;
            const sub = [e.label, e.blocked ? `${e.blocked} blocked` : ''].filter(Boolean).join(' · ');
            textFx(p.x, p.y, `-${e.amount}`, e.hp <= 0 ? '#ffdf6b' : '#ff6a5c', sub || undefined, e.amount >= 10 ? 34 : 28);
            burst(p.x, p.y, u.side === 'order' ? 'rgba(255,120,90,A)' : 'rgba(190,120,255,A)', 14);
            if (e.blocked) {
              const [cx, cy] = center(p.x, p.y);
              v.fx.push({ kind: 'shield', x: cx - kx * 16, y: cy - 6 - ky * 16, ang: Math.atan2(-ky, -kx), n: e.blocked, age: 0, life: 0.7 });
            }
            v.shake = Math.min(14, 4 + e.amount * 0.6);
            e.amount >= 10 ? LW.sfx.crit() : LW.sfx.hit();
          });
          break;
        }
        case 'death':
          // the miniature topples, its light breaks into a ring and its spirit rises away
          step(0.7, (k) => { p.rot = Math.min(1, k * 1.8) * 1.35; p.alpha = k < 0.5 ? 1 : 1 - (k - 0.5) * 2; p.oy = k * 4; }, () => {
            ring(p.x, p.y, u.side === 'order' ? 'rgba(242,193,78,A)' : 'rgba(180,108,255,A)', 60);
            burst(p.x, p.y, 'rgba(220,220,255,A)', 22);
            const [cx, cy] = center(p.x, p.y);
            v.fx.push({ kind: 'soul', x: cx, y: cy - 10, color: u.side === 'order' ? 'rgba(255,225,150,A)' : 'rgba(190,140,255,A)', age: 0, life: 1.6 });
            LW.sfx.death();
          });
          break;
        case 'flee': step(0.12, (k) => { p.alpha = 1 - k; }); break;
        case 'heal':
          step(0.4, null, () => {
            p.hp = e.hp;
            textFx(p.x, p.y, `+${e.amount}`, '#6fe3c4');
            ring(p.x, p.y, 'rgba(111,227,196,A)', 36);
            LW.sfx.heal();
          });
          break;
        case 'push': step(0.18, (k) => { p.x += (e.x - p.x) * k; p.y += (e.y - p.y) * k; }, () => LW.sfx.hit()); break;
        case 'blink':
          step(0.16, (k) => { p.alpha = 1 - k; }, () => { LW.sfx.blink(); burst(p.x, p.y, 'rgba(160,120,255,A)', 14); });
          step(0.16, (k) => { p.x = e.x; p.y = e.y; p.alpha = k; }, () => burst(e.x, e.y, 'rgba(160,120,255,A)', 14));
          break;
        case 'skill': {
          const names = { bash: 'Shield Bash!', volley: 'Ember Volley!', mend: 'Mend', step: 'Shadowstep!' };
          step(0.3, null, () => textFx(p.x, p.y - 0.4, names[e.skill], '#ffb85c', undefined, 22));
          break;
        }
        case 'volley': {
          step(0.5, null, () => {
            LW.sfx.volley();
            const [x0, y0] = center(p.x, p.y);
            for (const t of LW.volleyArea(s, e.x, e.y)) {
              for (let i = 0; i < 3; i++) {
                const [x1, y1] = center(t.x + (Math.random() - 0.5) * 0.5, t.y + (Math.random() - 0.5) * 0.5);
                v.fx.push({ kind: 'arrow', x0, y0, x1, y1, arc: 120, color: 'rgba(255,170,60,1)', age: -i * 0.06, life: 0.45 });
              }
              ring(t.x, t.y, 'rgba(255,160,60,A)', 30);
            }
          });
          break;
        }
        case 'turn': step(0.06, null, () => { const a = LW.unitById(s, e.id); v.cursor = { x: a.x, y: a.y }; LW.sfx.turn(a.side === 'order'); }); break;
        case 'round': step(0.01, null, () => { if (e.round > 1) { v.banner = { text: `Round ${e.round}`, age: 0, life: 1.4 }; LW.sfx.round(); } }); break;
        case 'end':
          step(1.0, null, () => {
            const win = e.result === 'victory';
            v.banner = { text: win ? 'Victory' : 'Defeat', age: 0, life: 1.6, color: win ? '#ffd774' : '#ff7a6b' };
            win ? LW.sfx.victory() : LW.sfx.defeat();
            if (win) {
              // the survivors leap and the lanterns throw up a fountain of sparks
              v.celebrate = true;
              for (const h of s.units) if (h.alive && h.side === 'order') {
                for (let i = 0; i < 3; i++) setTimeout(() => burst(h.x, h.y - 0.3, 'rgba(255,215,110,A)', 18), i * 250);
                ring(h.x, h.y, 'rgba(255,215,110,A)', 50);
              }
            }
          });
          step(0.01, null, () => {
            v.summary = LW.summary(s);
            if (e.result === 'victory') v.campaignRounds += s.round;
            v.screen = 'result';
            say(`${e.result === 'victory' ? 'Victory' : 'Defeat'}. Press Enter to continue.`);
          });
          break;
      }
    }
    v.busy = true;
    afterAnims = then || null;
    v.dirty = true;
  }

  function tickAnims(dt) {
    while (anims.length) {
      const a = anims[0];
      if (!a.begun) { a.begun = true; if (a.start) a.start(); }
      a.k += dt / a.dur;
      if (a.update) a.update(Math.min(1, a.k));
      if (a.k < 1) break;
      dt = (a.k - 1) * a.dur;
      anims.shift();
      if (dt <= 0) break;
    }
    if (!anims.length && v.busy) {
      v.busy = false;
      for (const u of v.s.units) { const p = v.vis.get(u.id); p.ox = 0; p.oy = 0; p.x = u.x; p.y = u.y; }
      const f = afterAnims;
      afterAnims = null;
      v.dirty = true;
      if (f) f();
    }
  }

  // ------------------------------------------------------------ turn flow

  function beginActivation() {
    const s = v.s;
    if (s.result) return;
    const u = LW.active(s);
    v.mode = 'move';
    v.cursor = { x: u.x, y: u.y };
    v.dirty = true;
    if (u.side === 'hollow') {
      say(`${u.name} is acting.`);
      step(0.35, null, null);
      play([], hollowTurn);
    } else {
      say(`${u.name}'s turn. Move with the blue tiles or strike a foe in reach.`);
    }
  }

  function hollowTurn() {
    const s = v.s;
    const plan = LW.plan(s, {});
    const evs = [];
    if (plan.move) evs.push(...LW.move(s, plan.move.x, plan.move.y));
    if (plan.act) {
      const tgt = LW.unitAt(s, plan.act.x, plan.act.y);
      const r = LW.attack(s, tgt);
      if (r) evs.push(...r);
    }
    step(0.15, null, null);
    play(evs, endTurn);
  }

  function endTurn() {
    const s = v.s;
    if (s.result) return;
    const evs = LW.advance(s);
    play(evs, beginActivation);
  }

  // ------------------------------------------------------------ overlays (what the player sees)

  function threatZones(s) {
    const count = new Map();
    for (const f of s.units) {
      if (!f.alive || f.side !== 'hollow') continue;
      const seen = new Set();
      const reach = LW.reachable(s, f);
      for (const t of reach.values()) {
        for (const r of LW.rangeTiles(s, f, t.x, t.y)) {
          const k = LW.key(r.x, r.y);
          if (seen.has(k)) continue;
          seen.add(k);
          count.set(k, (count.get(k) || { x: r.x, y: r.y, n: 0 }));
          count.get(k).n += 1;
        }
      }
    }
    return [...count.values()];
  }

  /** Where the active unit would stand to hit `foe` this turn (null if it cannot). */
  function strikeSpot(s, u, reach, foe) {
    let best = null;
    for (const t of reach.values()) {
      if (!LW.inRange(s, u, t.x, t.y, foe.x, foe.y)) continue;
      const f = LW.forecast(s, u, foe, t.x, t.y);
      const score = f.dmg * 3 - f.counter * 4 + LW.tile(s, t.x, t.y).def * 2 - t.cost * 0.5 + (t.x === u.x && t.y === u.y ? 1 : 0);
      if (!best || score > best.score) best = { x: t.x, y: t.y, score, f };
    }
    return best;
  }

  function computeOverlay() {
    const s = v.s;
    const ov = {};
    const c = v.cursor;
    const at = LW.inBounds(s, c.x, c.y) ? LW.unitAt(s, c.x, c.y) : null;
    ov.focus = at;
    if (v.threat) ov.threat = threatZones(s);
    const u = LW.active(s);
    if (!u || s.result || u.side !== 'order' || v.busy) { v.ov = ov; return; }
    if (v.mode === 'move' && !s.moved) {
      const reach = LW.reachable(s, u);
      ov.move = [...reach.values()];
      const atk = new Map();
      for (const t of reach.values()) for (const r of LW.rangeTiles(s, u, t.x, t.y)) if (!reach.has(LW.key(r.x, r.y))) atk.set(LW.key(r.x, r.y), r);
      ov.attack = [...atk.values()];
      if (at && at.side !== u.side) {
        const spot = strikeSpot(s, u, reach, at);
        if (spot) {
          ov.path = LW.pathTo(s, u, reach, spot.x, spot.y);
          ov.forecast = { att: u, def: at, res: spot.f };
          ov.strike = spot;
          ov.move = ov.move.filter((t) => t.x === spot.x && t.y === spot.y).concat(ov.move.filter((t) => !(t.x === spot.x && t.y === spot.y)));
        }
      } else if (reach.has(LW.key(c.x, c.y)) && !(c.x === u.x && c.y === u.y)) {
        ov.path = LW.pathTo(s, u, reach, c.x, c.y);
      }
    } else if (v.mode === 'skill') {
      const targets = LW.skillTargets(s, u);
      ov.skill = targets;
      ov.skillColor = LW.CLASSES[u.cls].skill.id;
      if (targets.some((t) => t.x === c.x && t.y === c.y)) {
        ov.skillPreview = LW.skillPreview(s, c.x, c.y);
        if (ov.skillPreview.area) ov.area = ov.skillPreview.area;
        if (ov.skillPreview.land) { ov.path = [ov.skillPreview.land]; }
      }
    } else if (!s.acted) {
      ov.attack = LW.rangeTiles(s, u, u.x, u.y);
      if (at && at.side !== u.side && LW.inRange(s, u, u.x, u.y, at.x, at.y)) ov.forecast = { att: u, def: at, res: LW.forecast(s, u, at, u.x, u.y) };
    }
    v.ov = ov;
  }

  // ------------------------------------------------------------ player actions

  function playerClick(x, y) {
    const s = v.s;
    const u = LW.active(s);
    if (v.busy || s.result || u.side !== 'order') return;
    const at = LW.unitAt(s, x, y);
    if (v.mode === 'skill') {
      const evs = LW.useSkill(s, x, y);
      if (evs) { LW.sfx.select(); v.mode = 'move'; play(evs, endTurn); } else { LW.sfx.cancel(); v.mode = s.moved ? 'action' : 'move'; v.dirty = true; }
      return;
    }
    if (v.mode === 'move' && !s.moved) {
      if (at && at.side !== u.side) {
        const reach = LW.reachable(s, u);
        const spot = strikeSpot(s, u, reach, at);
        if (!spot) { LW.sfx.cancel(); return; }
        const evs = [];
        if (spot.x !== u.x || spot.y !== u.y) evs.push(...LW.move(s, spot.x, spot.y));
        evs.push(...LW.attack(s, at));
        LW.sfx.select();
        play(evs, endTurn);
        return;
      }
      const evs = LW.move(s, x, y);
      if (evs && !(x === s.origin.x && y === s.origin.y && evs[0].path.length === 0)) {
        LW.sfx.select();
        v.mode = 'action';
        play(evs, () => { v.dirty = true; });
      } else if (at === u) {
        v.mode = 'action'; s.phase = 'action'; LW.sfx.select(); v.dirty = true;
      }
      return;
    }
    if (at && at.side !== u.side && !s.acted) {
      const evs = LW.attack(s, at);
      if (evs) { LW.sfx.select(); play(evs, endTurn); } else LW.sfx.cancel();
    }
  }

  function doButton(id) {
    const s = v.s;
    const u = s && LW.active(s);
    if (id === 'threat') { v.threat = !v.threat; v.dirty = true; LW.sfx.cursor(); return; }
    if (!u || v.busy || s.result || u.side !== 'order') return;
    if (id === 'attack' && !s.acted) { v.mode = s.moved ? 'action' : 'attack'; if (!s.moved) s.phase = 'action'; v.mode = 'action'; LW.sfx.select(); }
    else if (id === 'skill' && !s.acted && LW.CLASSES[u.cls].skill && u.cd === 0) {
      v.mode = 'skill'; LW.sfx.select();
      const ts = LW.skillTargets(s, u);
      if (ts.length) v.cursor = { x: ts[0].x, y: ts[0].y };
    } else if (id === 'wait') { LW.sfx.select(); v.mode = 'move'; endTurn(); }
    else if (id === 'undo') { const evs = LW.undoMove(s); if (evs) { LW.sfx.cancel(); v.mode = 'move'; play(evs); } }
    v.dirty = true;
  }

  function cancel() {
    const s = v.s;
    if (v.help) { v.help = false; return; }
    if (v.screen !== 'battle') return;
    if (v.mode === 'skill') { v.mode = s.moved ? 'action' : 'move'; LW.sfx.cancel(); }
    else if (s.moved && !s.acted) doButton('undo');
    else if (v.mode === 'action' && !s.moved) { v.mode = 'move'; LW.sfx.cancel(); }
    v.dirty = true;
  }

  function confirm() {
    if (v.help) { v.help = false; return; }
    if (v.screen === 'title') {
      if (v.menu === 0) { v.campaignRounds = 0; startMission(0); }
      else if (v.menu === 1) { v.campaignRounds = 0; startMission(v.chapter); }
      else v.help = true;
      LW.sfx.select();
    } else if (v.screen === 'brief') { LW.sfx.select(); deploy(); }
    else if (v.screen === 'battle') playerClick(v.cursor.x, v.cursor.y);
    else if (v.screen === 'result') {
      LW.sfx.select();
      if (v.s.result === 'victory') {
        if (v.s.mission + 1 < LW.MISSIONS.length) startMission(v.s.mission + 1);
        else { v.screen = 'ending'; }
      } else startMission(v.s.mission);
    } else if (v.screen === 'ending') { v.screen = 'title'; startTitle(); }
  }

  // ------------------------------------------------------------ input

  window.addEventListener('keydown', (e) => {
    LW.sfx.unlock();
    const k = e.key;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Tab'].includes(k)) e.preventDefault();
    if (k === 'm' || k === 'M') { say(LW.sfx.toggleMute() ? 'Sound off' : 'Sound on'); return; }
    if (k === 'h' || k === 'H' || k === '?') { v.help = !v.help; return; }
    if (k === 'Escape') { if (v.screen === 'result' || v.screen === 'ending') { startTitle(); return; } cancel(); return; }
    if (v.help) { if (k === 'Enter') v.help = false; return; }
    const dx = (k === 'ArrowRight' || k === 'd' || k === 'D') - (k === 'ArrowLeft' || k === 'a' || k === 'A');
    const dy = (k === 'ArrowDown' || k === 's' || k === 'S') - (k === 'ArrowUp' || k === 'w' || k === 'W');
    if (v.screen === 'title') {
      if (dy) { v.menu = (v.menu + dy + 3) % 3; LW.sfx.cursor(); }
      if (dx && v.menu === 1) { v.chapter = (v.chapter + dx + LW.MISSIONS.length) % LW.MISSIONS.length; previewChapter(); LW.sfx.cursor(); }
      if (k === 'Enter' || k === ' ') confirm();
      return;
    }
    if (v.screen === 'battle') {
      if (dx || dy) {
        v.cursor = { x: Math.max(0, Math.min(v.s.w - 1, v.cursor.x + dx)), y: Math.max(0, Math.min(v.s.h - 1, v.cursor.y + dy)) };
        LW.sfx.cursor(); v.dirty = true; return;
      }
      if (k === 'Enter') { confirm(); return; }
      if (k === ' ') { doButton('wait'); return; }
      if (k === '1') doButton('attack');
      else if (k === '2') doButton('skill');
      else if (k === 'z' || k === 'Z') doButton('undo');
      else if (k === 't' || k === 'T') doButton('threat');
      else if (k === 'Tab') { const a = LW.active(v.s); v.cursor = { x: a.x, y: a.y }; v.dirty = true; }
      return;
    }
    if (k === 'Enter' || k === ' ') confirm();
  });

  canvas.addEventListener('mousemove', (e) => {
    const p = toLogical(e);
    if (v.screen === 'battle') {
      const x = Math.floor((p.x - MX) / TS), y = Math.floor((p.y - MY) / TS);
      if (v.s && LW.inBounds(v.s, x, y) && (x !== v.cursor.x || y !== v.cursor.y)) { v.cursor = { x, y }; v.dirty = true; }
    } else if (v.screen === 'title') {
      for (const r of v.menuRects) if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h && v.menu !== r.i) { v.menu = r.i; LW.sfx.cursor(); }
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    LW.sfx.unlock();
    const p = toLogical(e);
    if (v.help) { v.help = false; return; }
    if (e.button === 2) { cancel(); return; }
    if (v.screen === 'battle') {
      for (const b of v.buttons) if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { doButton(b.id); return; }
      const x = Math.floor((p.x - MX) / TS), y = Math.floor((p.y - MY) / TS);
      if (LW.inBounds(v.s, x, y)) { v.cursor = { x, y }; v.dirty = true; computeOverlay(); playerClick(x, y); }
      return;
    }
    if (v.screen === 'title') {
      for (const r of v.menuRects) if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
        v.menu = r.i;
        if (r.i === 1) { const right = p.x > r.x + r.w / 2; v.chapter = (v.chapter + (right ? 1 : -1) + LW.MISSIONS.length) % LW.MISSIONS.length; previewChapter(); LW.sfx.cursor(); if (!e.shiftKey) return; }
        confirm();
        return;
      }
      return;
    }
    confirm();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ------------------------------------------------------------ title

  function previewChapter() {
    v.s = LW.newBattle(v.chapter);
    syncVis();
  }

  function startTitle() {
    v.screen = 'title';
    v.menu = 0;
    previewChapter();
    say('Lanternwake. Press Enter to begin the march.');
  }

  // ------------------------------------------------------------ loop

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!SHOT) {
      v.t += dt;
      if (v.s && v.screen === 'battle') tickAnims(dt);
      for (const f of v.fx) f.age += dt;
      v.fx = v.fx.filter((f) => f.age < f.life);
      v.shake = Math.max(0, v.shake - dt * 40);
      if (v.banner) { v.banner.age += dt; if (v.banner.age > v.banner.life) v.banner = null; }
    }
    if (v.screen === 'battle' && (v.dirty || v.threat)) { computeOverlay(); v.dirty = false; }
    ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, view.ox * view.dpr, view.oy * view.dpr);
    ctx.fillStyle = '#05070b';
    ctx.fillRect(-view.ox / view.scale, -view.oy / view.scale, window.innerWidth / view.scale, window.innerHeight / view.scale);
    LW.render(ctx, v);
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------ screenshot scenes

  /** Play the active unit's turn instantly with the autopilot (both sides), returning its events. */
  function autoTurn(s) {
    const u = LW.active(s);
    const plan = LW.plan(s, { skills: u.side === 'order', careful: u.side === 'order' });
    const evs = [];
    if (plan.move) evs.push(...LW.move(s, plan.move.x, plan.move.y));
    if (plan.act) {
      const r = plan.act.kind === 'skill' ? LW.useSkill(s, plan.act.x, plan.act.y) : LW.attack(s, LW.unitAt(s, plan.act.x, plan.act.y));
      if (r) evs.push(...r);
    }
    if (!s.result) LW.advance(s);
    return evs;
  }

  /** Floating numbers from the last few hits, so a still frame shows the fight in motion. */
  function echo(evs) {
    for (const e of evs.slice(-6)) {
      const u = e.id && LW.unitById(v.s, e.id);
      if (!u) continue;
      if (e.type === 'hit') { textFx(u.x, u.y, `-${e.amount}`, e.hp <= 0 ? '#ffdf6b' : '#ff6a5c', e.label || undefined, 30); v.fx[v.fx.length - 1].age = 0.25; burst(u.x, u.y, 'rgba(255,150,90,A)', 14); }
      if (e.type === 'heal') { textFx(u.x, u.y, `+${e.amount}`, '#6fe3c4'); v.fx[v.fx.length - 1].age = 0.25; }
    }
    for (const f of v.fx) if (f.kind === 'spark') f.age = 0.18;
  }

  function stageShot(name) {
    v.t = 1.3;
    if (name === 'title') { startTitle(); v.chapter = 2; previewChapter(); return; }
    if (name === 'victory') {
      startMission(0);
      v.screen = 'battle';
      let guard = 0;
      while (!v.s.result && guard++ < 400) autoTurn(v.s);
      syncVis();
      v.summary = LW.summary(v.s);
      v.celebrate = true;
      v.screen = 'result';
      return;
    }
    if (name === 'skill') {
      startMission(1);
      v.screen = 'battle';
      let evs = [];
      for (let guard = 0; guard < 200 && !v.s.result; guard++) {
        const u = LW.active(v.s);
        if (u.cls === 'archer' && u.cd === 0) {
          // Try every tile Ysra could step to; keep the one whose best volley catches the most foes.
          let best = null;
          const ox = u.x, oy = u.y;
          for (const t of LW.reachable(v.s, u).values()) {
            u.x = t.x; u.y = t.y;
            for (const g of LW.skillTargets(v.s, u)) {
              const n = LW.skillPreview(v.s, g.x, g.y).hits.length;
              if (!best || n > best.n) best = { n, at: { x: t.x, y: t.y }, g };
            }
          }
          u.x = ox; u.y = oy;
          if (best && (best.n >= 3 || (best.n >= 2 && v.s.activations > 8))) {
            if (best.at.x !== ox || best.at.y !== oy) LW.move(v.s, best.at.x, best.at.y);
            v.cursor = { x: best.g.x, y: best.g.y };
            break;
          }
        }
        evs = evs.concat(autoTurn(v.s));
      }
      syncVis();
      echo(evs);
      v.mode = 'skill';
      v.threat = true;
      v.banner = null;
      return;
    }
    // battle (the cover): the Drowned Chapel, a hero about to strike.
    startMission(2);
    v.screen = 'battle';
    let evs = [];
    for (let guard = 0; guard < 200 && !v.s.result; guard++) {
      const u = LW.active(v.s);
      if (u.side === 'order' && v.s.activations >= 9 && u.cls !== 'sage') {
        const reach = LW.reachable(v.s, u);
        const targets = LW.foesOf(v.s, u).map((f) => ({ f, spot: strikeSpot(v.s, u, reach, f) })).filter((o) => o.spot && !(o.spot.x === u.x && o.spot.y === u.y));
        if (targets.length) {
          targets.sort((a, b) => b.spot.f.dmg - a.spot.f.dmg);
          v.cursor = { x: targets[0].f.x, y: targets[0].f.y };
          break;
        }
      }
      evs = evs.concat(autoTurn(v.s));
    }
    syncVis();
    echo(evs);
    v.mode = 'move';
  }

  window.LANTERNWAKE = v;
  if (SHOT) stageShot(SHOT);
  else startTitle();
  requestAnimationFrame(frame);
})(window.LW = window.LW || {});
