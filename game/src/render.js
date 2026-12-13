// Lanternwake: everything drawn. The canvas is a fixed 1600 x 900 logical stage scaled to the
// window. All art is procedural: terrain is painted once per mission into an offscreen layer from
// a coordinate hash (so the same map always looks the same), units are vector tokens drawn per
// class, and lantern light, water and effects are drawn live each frame.
(function (LW) {
  'use strict';

  const W = 1600, H = 900;
  const TS = 64, MX = 24, MY = 96;
  const PX = 1004, PW = 572;
  LW.LAYOUT = { W, H, TS, MX, MY, PX, PW };

  const C = {
    bg: '#0b0e14', panel: 'rgba(16,20,30,0.92)', panelEdge: '#2b3346', text: '#e7e2d4', dim: '#8d94a6',
    gold: '#f2c14e', order: '#f2c14e', hollow: '#b46cff', good: '#7fd88a', bad: '#ff7a6b', heal: '#6fe3c4',
    move: 'rgba(84,170,255,', atk: 'rgba(255,86,86,', skill: 'rgba(255,170,60,', mend: 'rgba(90,230,190,',
  };
  LW.COLORS = C;
  const SERIF = 'Georgia, "Times New Roman", serif';
  const SANS = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

  function hash(x, y, n) {
    let h = (x * 374761393 + y * 668265263 + (n || 0) * 2147483647) | 0;
    h = (h ^ (h >>> 13)) * 1274126177 | 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function lerpColor(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
    const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
    const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
    return `rgb(${r},${g},${bl})`;
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function text(ctx, str, x, y, size, color, opts) {
    const o = opts || {};
    ctx.font = `${o.weight || 'normal'} ${size}px ${o.serif ? SERIF : SANS}`;
    ctx.textAlign = o.align || 'left';
    ctx.textBaseline = o.base || 'alphabetic';
    if (o.stroke) {
      ctx.lineWidth = o.strokeW || 4;
      ctx.strokeStyle = o.stroke;
      ctx.lineJoin = 'round';
      ctx.strokeText(str, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function wrap(ctx, str, maxW, size, serif) {
    ctx.font = `${size}px ${serif ? SERIF : SANS}`;
    const words = str.split(' ');
    const lines = [];
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    }
    if (line) lines.push(line);
    return lines;
  }

  function panel(ctx, x, y, w, h, title) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 18;
    rr(ctx, x, y, w, h, 10);
    ctx.fillStyle = C.panel;
    ctx.fill();
    ctx.restore();
    rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 10);
    ctx.strokeStyle = C.panelEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    if (title) {
      text(ctx, title.toUpperCase(), x + 16, y + 24, 12, C.dim, { weight: 'bold' });
      ctx.fillStyle = 'rgba(242,193,78,0.35)';
      ctx.fillRect(x + 16, y + 31, 28, 2);
    }
  }

  // ---------------------------------------------------------------- terrain layer

  const layerCache = new Map();

  function terrainLayer(s) {
    const id = s.mission;
    if (layerCache.has(id)) return layerCache.get(id);
    const cv = document.createElement('canvas');
    cv.width = s.w * TS;
    cv.height = s.h * TS;
    const g = cv.getContext('2d');
    const ch = (x, y) => (LW.inBounds(s, x, y) ? s.map[y][x] : '#');
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) paintTile(g, s, x, y, ch);
    // grid
    g.strokeStyle = 'rgba(0,0,0,0.22)';
    g.lineWidth = 1;
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      if (LW.tile(s, x, y).cost !== Infinity) g.strokeRect(x * TS + 0.5, y * TS + 0.5, TS - 1, TS - 1);
    }
    layerCache.set(id, cv);
    return cv;
  }

  function grassBase(g, x, y, px, py, dark) {
    const v = hash(x, y, 1);
    g.fillStyle = lerpColor(dark ? '#233226' : '#2a3c2b', dark ? '#2a3a2a' : '#34482f', v);
    g.fillRect(px, py, TS, TS);
    for (let i = 0; i < 9; i++) {
      const tx = px + 4 + hash(x, y, 10 + i) * (TS - 8), ty = py + 6 + hash(x, y, 30 + i) * (TS - 10);
      g.strokeStyle = hash(x, y, 50 + i) > 0.5 ? '#40593a' : '#3a5136';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(tx, ty);
      g.lineTo(tx - 2, ty - 5);
      g.moveTo(tx + 2, ty);
      g.lineTo(tx + 3, ty - 6);
      g.stroke();
    }
    if (hash(x, y, 77) > 0.72) {
      g.fillStyle = hash(x, y, 78) > 0.5 ? '#d8c27a' : '#b9a2d8';
      g.beginPath();
      g.arc(px + 10 + hash(x, y, 79) * 44, py + 10 + hash(x, y, 80) * 44, 2, 0, Math.PI * 2);
      g.fill();
    }
  }

  function paintTile(g, s, x, y, ch) {
    const px = x * TS, py = y * TS;
    const c = s.map[y][x];
    if (c === '~' || c === '=') {
      const grd = g.createLinearGradient(px, py, px, py + TS);
      grd.addColorStop(0, '#163447');
      grd.addColorStop(1, '#10283a');
      g.fillStyle = grd;
      g.fillRect(px, py, TS, TS);
      for (let i = 0; i < 3; i++) {
        g.fillStyle = 'rgba(40,90,110,0.25)';
        g.beginPath();
        g.ellipse(px + hash(x, y, i) * TS, py + hash(x, y, i + 9) * TS, 14, 5, 0, 0, Math.PI * 2);
        g.fill();
      }
      // shoreline toward land
      g.strokeStyle = 'rgba(120,170,150,0.45)';
      g.lineWidth = 3;
      const land = (cc) => cc !== '~' && cc !== '=';
      g.beginPath();
      if (land(ch(x, y - 1)) && ch(x, y - 1) !== '#') { g.moveTo(px, py + 1.5); g.lineTo(px + TS, py + 1.5); }
      if (land(ch(x, y + 1)) && ch(x, y + 1) !== '#') { g.moveTo(px, py + TS - 1.5); g.lineTo(px + TS, py + TS - 1.5); }
      if (land(ch(x - 1, y)) && ch(x - 1, y) !== '#') { g.moveTo(px + 1.5, py); g.lineTo(px + 1.5, py + TS); }
      if (land(ch(x + 1, y)) && ch(x + 1, y) !== '#') { g.moveTo(px + TS - 1.5, py); g.lineTo(px + TS - 1.5, py + TS); }
      g.stroke();
      if (c === '=') {
        const vertical = ch(x, y - 1) === '~' || ch(x, y + 1) === '~'; // water above/below: crossing runs left-right
        g.fillStyle = 'rgba(0,0,0,0.35)';
        if (vertical) g.fillRect(px, py + 10, TS, TS - 14); else g.fillRect(px + 10, py, TS - 14, TS);
        for (let i = 0; i < 7; i++) {
          g.fillStyle = lerpColor('#6e4f31', '#87613b', hash(x, y, 200 + i));
          if (vertical) g.fillRect(px + i * 9 + 1, py + 6, 7.5, TS - 14);
          else g.fillRect(px + 6, py + i * 9 + 1, TS - 14, 7.5);
        }
        g.fillStyle = '#3c2a1a';
        if (vertical) { g.fillRect(px, py + 5, TS, 4); g.fillRect(px, py + TS - 11, TS, 4); } else { g.fillRect(px + 5, py, 4, TS); g.fillRect(px + TS - 11, py, 4, TS); }
      }
      return;
    }
    if (c === 'm') {
      g.fillStyle = lerpColor('#28352a', '#2e3b2b', hash(x, y, 3));
      g.fillRect(px, py, TS, TS);
      for (let i = 0; i < 4; i++) {
        g.fillStyle = 'rgba(30,70,80,0.75)';
        g.beginPath();
        g.ellipse(px + 8 + hash(x, y, 60 + i) * 48, py + 8 + hash(x, y, 70 + i) * 48, 6 + hash(x, y, i) * 8, 3 + hash(x, y, i + 4) * 4, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = '#6a7a3e';
      g.lineWidth = 1.5;
      for (let i = 0; i < 7; i++) {
        const rx = px + 4 + hash(x, y, 90 + i) * 56, ry = py + 20 + hash(x, y, 100 + i) * 40;
        g.beginPath();
        g.moveTo(rx, ry);
        g.quadraticCurveTo(rx + 2, ry - 8, rx + (hash(x, y, i) - 0.5) * 6, ry - 16);
        g.stroke();
      }
      return;
    }
    grassBase(g, x, y, px, py, c === 'f' || c === '#');
    if (c === 'f') {
      for (let i = 0; i < 3; i++) {
        const tx = px + 14 + hash(x, y, 300 + i) * 36, ty = py + 16 + hash(x, y, 310 + i) * 32, r = 12 + hash(x, y, 320 + i) * 7;
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.beginPath(); g.ellipse(tx + 4, ty + 6, r, r * 0.7, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#1b2e20';
        g.beginPath(); g.arc(tx, ty, r, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#26402b';
        g.beginPath(); g.arc(tx - r * 0.25, ty - r * 0.25, r * 0.7, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#35583a';
        g.beginPath(); g.arc(tx - r * 0.4, ty - r * 0.4, r * 0.35, 0, Math.PI * 2); g.fill();
      }
    } else if (c === '#') {
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.beginPath(); g.ellipse(px + 34, py + 44, 28, 14, 0, 0, Math.PI * 2); g.fill();
      const pts = [];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const r = 22 + hash(x, y, 400 + i) * 8;
        pts.push([px + 32 + Math.cos(a) * r, py + 30 + Math.sin(a) * r * 0.85]);
      }
      g.fillStyle = '#4a4c55';
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill();
      g.fillStyle = '#62656f';
      g.beginPath(); g.moveTo(pts[3][0], pts[3][1]); g.lineTo(pts[4][0], pts[4][1]); g.lineTo(pts[5][0], pts[5][1]); g.lineTo(px + 32, py + 28); g.closePath(); g.fill();
      g.strokeStyle = '#2d2e35'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(px + 24, py + 22); g.lineTo(px + 32, py + 34); g.lineTo(px + 40, py + 30); g.stroke();
    } else if (c === 'r') {
      g.fillStyle = '#4f4a3e';
      g.fillRect(px + 2, py + 2, TS - 4, TS - 4);
      for (let i = 0; i < 4; i++) {
        const sx = px + 4 + (i % 2) * 29, sy = py + 4 + Math.floor(i / 2) * 27;
        g.fillStyle = lerpColor('#6a6352', '#7a7260', hash(x, y, 500 + i));
        g.fillRect(sx, sy, 27, 25);
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(sx, sy, 27, 3);
      }
      g.strokeStyle = 'rgba(30,25,18,0.7)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(px + 12, py + 8); g.lineTo(px + 20, py + 22); g.lineTo(px + 16, py + 34); g.stroke();
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.fillRect(px + 2, py + TS - 8, TS - 4, 6);
      if (hash(x, y, 520) > 0.45) {
        g.fillStyle = '#8b836d';
        g.fillRect(px + 44, py + 10, 12, 18);
        g.fillStyle = '#a39a80';
        g.fillRect(px + 44, py + 10, 12, 4);
      }
      if (hash(x, y, 530) > 0.5) {
        g.fillStyle = '#3f6b3a';
        g.beginPath(); g.arc(px + 10, py + 52, 5, 0, Math.PI * 2); g.fill();
      }
    } else if (c === 'L') {
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.beginPath(); g.ellipse(px + 34, py + 54, 12, 5, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2a2118';
      g.fillRect(px + 29, py + 18, 6, 38);
      g.fillRect(px + 22, py + 52, 20, 5);
      g.fillStyle = '#3a2d1e';
      g.fillRect(px + 23, py + 10, 18, 4);
      g.fillStyle = '#ffd77a';
      g.fillRect(px + 25, py + 14, 14, 14);
      g.fillStyle = '#fff2c4';
      g.fillRect(px + 29, py + 17, 6, 8);
    }
  }

  // ---------------------------------------------------------------- units

  /** Draw a unit as a painted miniature on a glowing base, centred on (cx, cy) at `size` px. */
  function token(ctx, cls, side, cx, cy, size, t, o) {
    const opt = o || {};
    const k = size / 64;
    const order = side === 'order';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(k, k);
    if (opt.alpha !== undefined) ctx.globalAlpha = opt.alpha;
    // aura: a soft pool of the faction's light under the base; stronger for the active unit and bosses
    const auraR = 34 + (opt.aura || 0) * 10;
    const aura = ctx.createRadialGradient(0, 16, 4, 0, 16, auraR);
    aura.addColorStop(0, order ? `rgba(242,193,78,${0.32 + (opt.aura || 0) * 0.3})` : `rgba(180,108,255,${0.32 + (opt.aura || 0) * 0.3})`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath(); ctx.ellipse(0, 16, auraR, auraR * 0.47, 0, 0, Math.PI * 2); ctx.fill();
    // base: a bevelled disc seen at an angle, its rim in the faction's colour
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.ellipse(0, 22, 26, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = order ? '#1a2436' : '#1e1026';
    ctx.beginPath(); ctx.ellipse(0, 19, 25, 9, 0, 0, Math.PI * 2); ctx.fill();
    const top = ctx.createLinearGradient(0, 8, 0, 24);
    top.addColorStop(0, order ? '#3d5a86' : '#5b2c6a');
    top.addColorStop(1, order ? '#223452' : '#2d1438');
    ctx.fillStyle = top;
    ctx.beginPath(); ctx.ellipse(0, 16, 25, 8.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = opt.flash ? '#ffffff' : order ? C.order : C.hollow;
    ctx.stroke();
    // rune ticks circling the rim
    ctx.fillStyle = order ? 'rgba(255,225,150,0.8)' : 'rgba(220,170,255,0.8)';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (t || 0) * 0.3;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 21, 16 + Math.sin(a) * 6.5, 1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save();
    ctx.translate(0, -2 - (opt.hop || 0));
    if (opt.rot) { ctx.translate(0, 18); ctx.rotate(opt.rot); ctx.translate(0, -18); }
    ctx.scale(1.32, 1.32); // the miniature stands taller than its base is wide
    figure(ctx, cls, t || 0);
    ctx.restore();
    if (opt.flash) {
      ctx.globalCompositeOperation = 'lighter';
      const fl = ctx.createRadialGradient(0, -4, 2, 0, -4, 30);
      fl.addColorStop(0, `rgba(255,255,255,${0.9 * opt.flash})`);
      fl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = fl;
      ctx.fillRect(-32, -36, 64, 64);
    }
    ctx.restore();
  }
  LW.token = token;

  const INK = 'rgba(8,6,12,0.85)';
  function ink(ctx, w) { ctx.lineWidth = w || 1.6; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(); }
  function lin(ctx, x0, y0, x1, y1, a, b) { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; }
  function glow(ctx, x, y, r, color, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color.replace('A', a));
    g.addColorStop(1, color.replace('A', 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function poly(ctx, pts) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); }

  /** The miniature itself. Origin is the middle of the base top; figures stand from y 16 up to about -40. */
  function figure(ctx, cls, t) {
    const breathe = Math.sin(t * 2.2) * 0.8;
    switch (cls) {
      case 'warden': { // Maren: lantern-knight with a tower shield and a great helm
        ctx.translate(0, breathe * 0.5);
        poly(ctx, [[-10, -8], [10, -8], [16, 16], [-16, 16]]);
        ctx.fillStyle = lin(ctx, 0, -8, 0, 16, '#1f3f7a', '#122447'); ctx.fill(); ink(ctx);
        ctx.fillStyle = '#5d6878'; ctx.fillRect(-7, 6, 5, 10); ctx.fillRect(2, 6, 5, 10);
        poly(ctx, [[-10, -10], [10, -10], [8, 8], [-8, 8]]);
        ctx.fillStyle = lin(ctx, -10, -10, 10, 8, '#d7dee8', '#6f7b8c'); ctx.fill(); ink(ctx);
        poly(ctx, [[-4, -6], [4, -6], [5, 10], [-5, 10]]);
        ctx.fillStyle = '#2f5fae'; ctx.fill(); ink(ctx, 1);
        ctx.fillStyle = C.gold; ctx.fillRect(-1.5, -2, 3, 5); ctx.fillRect(-2.5, -3, 5, 1.2);
        for (const sx of [-11, 11]) { ctx.beginPath(); ctx.ellipse(sx, -9, 6, 4.5, 0, 0, Math.PI * 2); ctx.fillStyle = lin(ctx, sx - 6, -13, sx + 6, -5, '#eef2f7', '#7c889a'); ctx.fill(); ink(ctx); }
        ctx.beginPath(); ctx.moveTo(-7, -14); ctx.lineTo(-7, -24); ctx.quadraticCurveTo(0, -31, 7, -24); ctx.lineTo(7, -14); ctx.closePath();
        ctx.fillStyle = lin(ctx, -7, -30, 7, -14, '#f1f4f8', '#808c9d'); ctx.fill(); ink(ctx);
        ctx.fillStyle = '#ffcf5a'; ctx.fillRect(-5, -21, 10, 2); ctx.fillRect(-1, -21, 2, 6);
        glow(ctx, 0, -20, 8, 'rgba(255,200,90,A)', 0.5);
        ctx.fillStyle = '#c9452f'; poly(ctx, [[0, -30], [3, -36], [-2, -33]]); ctx.fill();
        ctx.save(); ctx.translate(14, -4); ctx.rotate(0.35);
        ctx.fillStyle = '#e9eef5'; ctx.fillRect(-1.5, -26, 3, 24); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(-1.5, -26, 3, 24);
        ctx.fillStyle = C.gold; ctx.fillRect(-5, -2, 10, 2.5); ctx.fillStyle = '#5a3b22'; ctx.fillRect(-1.2, 0, 2.4, 6);
        ctx.restore();
        ctx.beginPath(); ctx.moveTo(-24, -12); ctx.lineTo(-10, -12); ctx.lineTo(-10, 6); ctx.quadraticCurveTo(-17, 15, -24, 6); ctx.closePath();
        ctx.fillStyle = lin(ctx, -24, -12, -10, 12, '#3b73c9', '#1b3a6e'); ctx.fill(); ink(ctx, 1.8);
        ctx.strokeStyle = C.gold; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = '#ffd56b'; ctx.fillRect(-19, -6, 4, 7); ctx.fillStyle = '#7a5a20'; ctx.fillRect(-19.5, -7.5, 5, 1.5);
        glow(ctx, -17, -2, 9, 'rgba(255,210,110,A)', 0.55);
        break;
      }
      case 'archer': { // Ysra: hooded longbow with an ember arrow nocked
        ctx.translate(0, breathe * 0.5);
        poly(ctx, [[-12, 16], [-7, -12], [7, -12], [12, 16]]);
        ctx.fillStyle = lin(ctx, 0, -12, 0, 16, '#3f8a5c', '#1d4a33'); ctx.fill(); ink(ctx);
        ctx.fillStyle = '#2a6a45';
        for (let i = 0; i < 5; i++) { poly(ctx, [[-12 + i * 5, 16], [-9.5 + i * 5, 11], [-7 + i * 5, 16]]); ctx.fill(); }
        ctx.save(); ctx.translate(-8, -8); ctx.rotate(-0.4);
        ctx.fillStyle = '#6b4526'; ctx.fillRect(-2.5, -4, 5, 16);
        ctx.fillStyle = '#f0e4c8'; for (let i = 0; i < 3; i++) ctx.fillRect(-2.5 + i * 2, -9, 1.4, 5);
        ctx.restore();
        ctx.fillStyle = '#5a3b22'; ctx.fillRect(-8, 0, 16, 2.5);
        ctx.beginPath(); ctx.moveTo(-9, -10); ctx.quadraticCurveTo(-10, -28, 0, -31); ctx.quadraticCurveTo(10, -28, 9, -10); ctx.closePath();
        ctx.fillStyle = lin(ctx, 0, -31, 0, -10, '#3f8a5c', '#24583b'); ctx.fill(); ink(ctx);
        ctx.beginPath(); ctx.ellipse(1, -19, 5, 6, 0, 0, Math.PI * 2); ctx.fillStyle = '#16120f'; ctx.fill();
        ctx.fillStyle = '#9ff0c2'; ctx.fillRect(-1.5, -20, 2, 1.4); ctx.fillRect(2.5, -20, 2, 1.4);
        ctx.strokeStyle = '#3a2412'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(10, -30); ctx.quadraticCurveTo(22, -14, 18, -6); ctx.quadraticCurveTo(22, 2, 10, 14); ctx.stroke();
        ctx.strokeStyle = '#c99a5b'; ctx.lineWidth = 2.2; ctx.stroke();
        ctx.strokeStyle = '#efe6d0'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(10, -30); ctx.lineTo(4, -8); ctx.lineTo(10, 14); ctx.stroke();
        ctx.strokeStyle = '#d9c7a0'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(4, -8); ctx.lineTo(27, -8); ctx.stroke();
        glow(ctx, 27, -8, 9, 'rgba(255,150,50,A)', 0.6 + Math.sin(t * 9) * 0.25);
        ctx.fillStyle = '#ffe2a0'; poly(ctx, [[30, -8], [26, -10], [26, -6]]); ctx.fill();
        break;
      }
      case 'sage': { // Odo: bearded lightbinder with a caged-lantern staff and an orbiting rune
        ctx.translate(0, breathe * 0.4);
        poly(ctx, [[-13, 16], [-6, -12], [6, -12], [13, 16]]);
        ctx.fillStyle = lin(ctx, 0, -12, 0, 16, '#f2ead6', '#b9ad90'); ctx.fill(); ink(ctx);
        ctx.fillStyle = '#3a6fb8'; poly(ctx, [[-2, -12], [2, -12], [4, 16], [-4, 16]]); ctx.fill();
        ctx.fillStyle = C.gold; ctx.fillRect(-13, 13, 26, 2);
        ctx.beginPath(); ctx.arc(-1, -19, 6, 0, Math.PI * 2); ctx.fillStyle = '#e8c9a4'; ctx.fill(); ink(ctx, 1.2);
        ctx.beginPath(); ctx.moveTo(-7, -18); ctx.quadraticCurveTo(-1, -2, 5, -18); ctx.quadraticCurveTo(-1, -12, -7, -18); ctx.fillStyle = '#eeeeee'; ctx.fill(); ink(ctx, 1);
        ctx.beginPath(); ctx.moveTo(-9, -16); ctx.quadraticCurveTo(-9, -30, -1, -31); ctx.quadraticCurveTo(7, -30, 7, -16); ctx.quadraticCurveTo(-1, -26, -9, -16);
        ctx.fillStyle = '#d8cdb2'; ctx.fill(); ink(ctx, 1.2);
        ctx.fillStyle = '#1b1b22'; ctx.fillRect(-4, -20, 2, 1.5); ctx.fillRect(1, -20, 2, 1.5);
        ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(15, 16); ctx.lineTo(15, -22); ctx.stroke();
        glow(ctx, 15, -27, 16, 'rgba(255,220,120,A)', 0.65 + Math.sin(t * 4) * 0.25);
        ctx.fillStyle = '#fff1b8'; ctx.fillRect(12, -31, 6, 8);
        ctx.strokeStyle = '#5a4020'; ctx.lineWidth = 1.2; ctx.strokeRect(11.5, -31.5, 7, 9);
        ctx.beginPath(); ctx.moveTo(15, -31.5); ctx.lineTo(15, -22.5); ctx.stroke();
        const a = t * 2;
        ctx.fillStyle = `rgba(150,220,255,${0.6 + Math.sin(t * 5) * 0.3})`;
        ctx.font = 'bold 8px Georgia, serif'; ctx.textAlign = 'center';
        ctx.fillText('ᚱ', Math.cos(a) * 18, -8 + Math.sin(a) * 6);
        break;
      }
      case 'scout': { // Tobin: masked reedrunner in a crouch, twin knives, a scarf in the wind
        ctx.translate(0, 2 + breathe * 0.3);
        ctx.beginPath(); ctx.moveTo(-4, -14); ctx.quadraticCurveTo(-16, -16 + Math.sin(t * 6) * 3, -26, -10 + Math.sin(t * 6 + 1) * 4);
        ctx.quadraticCurveTo(-16, -10, -2, -10); ctx.closePath(); ctx.fillStyle = '#d64a35'; ctx.fill(); ink(ctx, 1.2);
        ctx.strokeStyle = '#2a2f3a'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-3, 2); ctx.lineTo(-9, 8); ctx.lineTo(-7, 15); ctx.moveTo(3, 2); ctx.lineTo(9, 8); ctx.lineTo(10, 15); ctx.stroke();
        ctx.lineCap = 'butt';
        poly(ctx, [[-7, -12], [7, -12], [5, 4], [-5, 4]]);
        ctx.fillStyle = lin(ctx, 0, -12, 0, 4, '#4d5668', '#2b313e'); ctx.fill(); ink(ctx);
        ctx.strokeStyle = '#8a5a34'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-7, -11); ctx.lineTo(5, 3); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, -19, 7, 0, Math.PI * 2); ctx.fillStyle = '#272c36'; ctx.fill(); ink(ctx, 1.2);
        ctx.fillStyle = '#d64a35'; ctx.fillRect(-6.5, -17, 13, 5);
        ctx.fillStyle = '#e8c9a4'; ctx.fillRect(-5, -22, 10, 4);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(-3.5, -21, 2, 1.5); ctx.fillRect(1.5, -21, 2, 1.5);
        for (const sx of [-1, 1]) {
          ctx.save(); ctx.translate(sx * 12, -4); ctx.rotate(sx * 0.6);
          ctx.fillStyle = '#eef3f8'; poly(ctx, [[-1.2, -2], [1.2, -2], [0, -14]]); ctx.fill(); ink(ctx, 0.8);
          ctx.fillStyle = '#3b2a1a'; ctx.fillRect(-1.5, -2, 3, 5);
          ctx.restore();
        }
        break;
      }
      case 'husk': { // a drowned villager, hunched, moss on the shoulders, lights where eyes were
        ctx.translate(0, breathe);
        ctx.strokeStyle = '#3f4a36'; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-4, 6); ctx.lineTo(-6, 15); ctx.moveTo(4, 6); ctx.lineTo(7, 15); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-9, -8); ctx.quadraticCurveTo(-18, 0, -15, 10 + Math.sin(t * 2) * 1.5); ctx.moveTo(9, -8); ctx.quadraticCurveTo(17, -2, 16, 8 + Math.cos(t * 2) * 1.5); ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.ellipse(0, -2, 11, 12, 0.15, 0, Math.PI * 2);
        ctx.fillStyle = lin(ctx, 0, -14, 0, 10, '#7a8a66', '#46523b'); ctx.fill(); ink(ctx);
        ctx.fillStyle = '#5b5040'; poly(ctx, [[-10, 2], [10, 2], [8, 9], [3, 6], [0, 10], [-4, 6], [-9, 9]]); ctx.fill();
        ctx.fillStyle = '#4f7a3a'; for (const [mx, my] of [[-8, -10], [-4, -13], [6, -11], [9, -8]]) { ctx.beginPath(); ctx.arc(mx, my, 2.6, 0, Math.PI * 2); ctx.fill(); }
        ctx.beginPath(); ctx.ellipse(3, -17, 7, 6.5, 0.2, 0, Math.PI * 2);
        ctx.fillStyle = '#8b9a76'; ctx.fill(); ink(ctx, 1.4);
        ctx.fillStyle = '#121010'; ctx.beginPath(); ctx.arc(0.5, -18, 2.2, 0, Math.PI * 2); ctx.arc(6, -18.5, 2.2, 0, Math.PI * 2); ctx.fill();
        glow(ctx, 3, -18, 9, 'rgba(210,255,110,A)', 0.6 + Math.sin(t * 3) * 0.3);
        ctx.fillStyle = '#e4ff8a'; ctx.beginPath(); ctx.arc(0.5, -18, 1, 0, Math.PI * 2); ctx.arc(6, -18.5, 1, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#121010'; ctx.fillRect(1, -14, 5, 1.6);
        ctx.fillStyle = 'rgba(120,190,200,0.8)'; ctx.beginPath(); ctx.ellipse(-12, 4 + (t * 10) % 10, 1, 2, 0, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'spitter': { // bloated bile-sac with a glowing belly and a gaping maw-tube
        const swell = 1 + Math.sin(t * 3) * 0.04;
        ctx.strokeStyle = '#4b2a5e'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-10 + i * 5, 8); ctx.quadraticCurveTo(-14 + i * 6, 12, -12 + i * 6 + Math.sin(t * 3 + i) * 2, 16); ctx.stroke(); }
        ctx.lineCap = 'butt';
        ctx.save(); ctx.scale(swell, swell);
        ctx.beginPath(); ctx.ellipse(0, -4, 15, 14, 0, 0, Math.PI * 2);
        ctx.fillStyle = lin(ctx, -15, -18, 15, 10, '#a271c2', '#4e2a66'); ctx.fill(); ink(ctx);
        glow(ctx, 2, 0, 12, 'rgba(190,255,90,A)', 0.5 + Math.sin(t * 3) * 0.2);
        ctx.fillStyle = 'rgba(200,255,120,0.35)'; ctx.beginPath(); ctx.ellipse(2, 1, 8, 6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c595e0'; for (const [px, py, r] of [[-8, -10, 2.5], [-3, -14, 1.8], [8, -10, 1.6], [-10, -2, 1.4]]) { ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
        ctx.beginPath(); ctx.moveTo(-4, -16); ctx.quadraticCurveTo(-2, -26, 4, -28); ctx.lineTo(9, -24); ctx.quadraticCurveTo(4, -20, 4, -15); ctx.closePath();
        ctx.fillStyle = '#7d4f99'; ctx.fill(); ink(ctx, 1.4);
        ctx.beginPath(); ctx.ellipse(6.5, -26, 4, 2.6, -0.6, 0, Math.PI * 2); ctx.fillStyle = '#1b0a22'; ctx.fill();
        ctx.fillStyle = '#d6ff5a'; ctx.beginPath(); ctx.ellipse(6.5, -26, 2, 1.2, -0.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f4ff9a'; for (const [px, py] of [[-7, -6], [-4, -8], [-6, -2]]) { ctx.beginPath(); ctx.arc(px, py, 1.4, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = 'rgba(200,255,90,0.9)'; ctx.beginPath(); ctx.ellipse(9, -20 + (t * 12) % 12, 1.2, 2.2, 0, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'brute': { // bog troll: moss hide, horned skull helm, a gravestone club
        ctx.translate(0, breathe);
        ctx.fillStyle = '#4a3a30'; ctx.fillRect(-10, 4, 7, 12); ctx.fillRect(3, 4, 7, 12);
        poly(ctx, [[-17, -14], [17, -14], [13, 8], [-13, 8]]);
        ctx.fillStyle = lin(ctx, 0, -14, 0, 8, '#77634f', '#3e3128'); ctx.fill(); ink(ctx, 2);
        ctx.fillStyle = '#4f7a3a'; for (const [mx, my, r] of [[-13, -12, 4], [-7, -14, 3.5], [10, -13, 4], [14, -9, 3]]) { ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = '#2e241e'; ctx.fillRect(-13, -2, 26, 4);
        ctx.fillStyle = '#6b5644'; ctx.beginPath(); ctx.arc(-17, 4, 5, 0, Math.PI * 2); ctx.fill(); ink(ctx, 1.4);
        ctx.save(); ctx.translate(16, -2); ctx.rotate(-0.5);
        ctx.fillStyle = '#5a3b22'; ctx.fillRect(-1.8, -6, 3.6, 18);
        ctx.beginPath(); ctx.moveTo(-7, -6); ctx.lineTo(-7, -20); ctx.quadraticCurveTo(0, -27, 7, -20); ctx.lineTo(7, -6); ctx.closePath();
        ctx.fillStyle = lin(ctx, -7, -26, 7, -6, '#9a9aa4', '#5c5d66'); ctx.fill(); ink(ctx, 1.4);
        ctx.strokeStyle = 'rgba(30,30,36,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(0, -11); ctx.moveTo(-3, -17); ctx.lineTo(3, -17); ctx.stroke();
        ctx.restore();
        ctx.beginPath(); ctx.moveTo(-14, -20); ctx.quadraticCurveTo(-24, -26, -20, -36); ctx.quadraticCurveTo(-18, -28, -9, -25); ctx.closePath();
        ctx.moveTo(14, -20); ctx.quadraticCurveTo(24, -26, 20, -36); ctx.quadraticCurveTo(18, -28, 9, -25); ctx.closePath();
        ctx.fillStyle = '#e4d8bd'; ctx.fill(); ink(ctx, 1.2);
        ctx.beginPath(); ctx.ellipse(0, -21, 10, 9, 0, 0, Math.PI * 2);
        ctx.fillStyle = lin(ctx, 0, -30, 0, -12, '#e9dfc6', '#a8987a'); ctx.fill(); ink(ctx, 1.6);
        ctx.fillStyle = '#140c0a'; ctx.beginPath(); ctx.ellipse(-4, -21, 3, 2.6, 0, 0, Math.PI * 2); ctx.ellipse(4, -21, 3, 2.6, 0, 0, Math.PI * 2); ctx.fill();
        glow(ctx, 4, -21, 9, 'rgba(255,90,50,A)', 0.7 + Math.sin(t * 4) * 0.2);
        ctx.fillStyle = '#ff6a3a'; ctx.beginPath(); ctx.arc(4, -21, 1.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#140c0a'; for (let i = -2; i <= 2; i++) ctx.fillRect(i * 2.2 - 0.6, -15, 1.2, 3);
        break;
      }
      case 'warlord': { // the Drowned Abbot: waterlogged mitre, chains, a cold lantern, a ghostly halo
        ctx.translate(0, Math.sin(t * 1.5) * 1.5 - 2);
        glow(ctx, 0, -22, 26, 'rgba(90,230,255,A)', 0.4 + Math.sin(t * 2) * 0.15);
        poly(ctx, [[-9, -12], [9, -12], [18, 12], [13, 16], [9, 12], [4, 17], [0, 12], [-5, 17], [-9, 12], [-14, 16], [-18, 12]]);
        ctx.fillStyle = lin(ctx, 0, -12, 0, 17, '#2b4652', '#121e26'); ctx.fill(); ink(ctx, 1.8);
        ctx.fillStyle = '#c9a24a'; poly(ctx, [[-2.5, -12], [2.5, -12], [3.5, 14], [-3.5, 14]]); ctx.fill();
        ctx.fillStyle = '#1d2f38'; ctx.fillRect(-1, -6, 2, 8); ctx.fillRect(-3.5, -3, 7, 2);
        ctx.strokeStyle = '#9aa3a8'; ctx.lineWidth = 1.2;
        for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse(-12 + i * 4.8, -4 + Math.sin(i) * 2, 2, 1.3, 0.3, 0, Math.PI * 2); ctx.stroke(); }
        ctx.beginPath(); ctx.ellipse(0, -18, 6.5, 7, 0, 0, Math.PI * 2); ctx.fillStyle = '#a9c2c4'; ctx.fill(); ink(ctx, 1.2);
        ctx.fillStyle = '#0a1418'; ctx.beginPath(); ctx.ellipse(-2.6, -19, 1.8, 2.2, 0, 0, Math.PI * 2); ctx.ellipse(2.6, -19, 1.8, 2.2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#8ff7ff'; ctx.beginPath(); ctx.arc(-2.6, -19, 0.9, 0, Math.PI * 2); ctx.arc(2.6, -19, 0.9, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-7, -23); ctx.lineTo(-5, -38); ctx.lineTo(0, -42); ctx.lineTo(5, -38); ctx.lineTo(7, -23); ctx.closePath();
        ctx.fillStyle = lin(ctx, 0, -42, 0, -23, '#e9d18a', '#8d6f2c'); ctx.fill(); ink(ctx, 1.4);
        ctx.strokeStyle = '#2a4652'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(0, -25); ctx.moveTo(-4, -31); ctx.lineTo(4, -31); ctx.stroke();
        ctx.strokeStyle = '#4a3b2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-19, 16); ctx.lineTo(-19, -26); ctx.arc(-15, -26, 4, Math.PI, 0); ctx.stroke();
        glow(ctx, -11, -21, 14, 'rgba(110,240,255,A)', 0.7 + Math.sin(t * 3) * 0.2);
        ctx.fillStyle = '#c9fbff'; ctx.fillRect(-13.5, -24, 5, 6); ctx.strokeStyle = '#24404a'; ctx.lineWidth = 1; ctx.strokeRect(-13.5, -24, 5, 6);
        ctx.fillStyle = 'rgba(110,200,255,0.7)';
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(-8 + i * 8, 14 + ((t * 14 + i * 5) % 10), 1, 2, 0, 0, Math.PI * 2); ctx.fill(); }
        break;
      }
    }
  }

  function hpBar(ctx, x, y, w, h, hp, max, side) {
    ctx.fillStyle = 'rgba(8,8,12,0.85)';
    rr(ctx, x - 1, y - 1, w + 2, h + 2, 3); ctx.fill();
    const p = Math.max(0, hp / max);
    ctx.fillStyle = p > 0.5 ? (side === 'order' ? '#6fd08a' : '#c08bff') : p > 0.25 ? '#f2b84b' : '#ff5f52';
    ctx.fillRect(x, y, w * p, h);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, y, w * p, h / 2);
    if (max <= 60) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      for (let i = 5; i < max; i += 5) ctx.fillRect(x + (w * i) / max, y, 1, h);
    }
  }
  LW.hpBar = hpBar;

  // ---------------------------------------------------------------- battle scene

  function tileRect(x, y) { return [MX + x * TS, MY + y * TS]; }

  function shade(ctx, tiles, color, alpha, edge) {
    for (const t of tiles) {
      const [px, py] = tileRect(t.x, t.y);
      ctx.fillStyle = color + alpha + ')';
      ctx.fillRect(px + 2, py + 2, TS - 4, TS - 4);
      if (edge) {
        ctx.strokeStyle = color + Math.min(1, alpha * 2.6) + ')';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 3, py + 3, TS - 6, TS - 6);
      }
    }
  }

  function drawMap(ctx, v) {
    const s = v.s;
    ctx.save();
    ctx.beginPath();
    rr(ctx, MX - 6, MY - 6, s.w * TS + 12, s.h * TS + 12, 10);
    ctx.fillStyle = '#05070b';
    ctx.fill();
    ctx.drawImage(terrainLayer(s), MX, MY);
    // animated water ripples
    ctx.save();
    ctx.beginPath(); ctx.rect(MX, MY, s.w * TS, s.h * TS); ctx.clip();
    ctx.strokeStyle = 'rgba(140,200,220,0.16)';
    ctx.lineWidth = 1.5;
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const c = s.map[y][x];
      if (c !== '~') continue;
      const [px, py] = tileRect(x, y);
      for (let i = 0; i < 2; i++) {
        const ox = ((v.t * 10 + hash(x, y, i) * TS) % TS);
        const oy = 16 + i * 26 + hash(x, y, i + 5) * 8;
        ctx.beginPath(); ctx.moveTo(px + ox - 10, py + oy); ctx.quadraticCurveTo(px + ox - 5, py + oy - 3, px + ox, py + oy); ctx.stroke();
      }
    }
    ctx.restore();
    ctx.restore();
  }

  function lights(ctx, v) {
    const s = v.s;
    ctx.save();
    ctx.beginPath(); ctx.rect(MX, MY, s.w * TS, s.h * TS); ctx.clip();
    // night vignette over the map
    const vg = ctx.createRadialGradient(MX + s.w * TS / 2, MY + s.h * TS / 2, 200, MX + s.w * TS / 2, MY + s.h * TS / 2, 620);
    vg.addColorStop(0, 'rgba(10,14,30,0)');
    vg.addColorStop(1, 'rgba(6,8,20,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(MX, MY, s.w * TS, s.h * TS);
    // low mist banks rolling slowly across the field
    for (let i = 0; i < 5; i++) {
      const mx = MX + ((v.t * (8 + i * 3) + i * 260) % (s.w * TS + 400)) - 200;
      const my = MY + 80 + i * 130 + Math.sin(v.t * 0.4 + i) * 20;
      const mg = ctx.createRadialGradient(mx, my, 10, mx, my, 220);
      mg.addColorStop(0, 'rgba(170,190,210,0.07)');
      mg.addColorStop(1, 'rgba(170,190,210,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(mx - 220, my - 220, 440, 440);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      if (s.map[y][x] !== 'L') continue;
      const [px, py] = tileRect(x, y);
      const fl = 0.85 + Math.sin(v.t * 7 + x * 3) * 0.06 + Math.sin(v.t * 13 + y) * 0.04;
      const g = ctx.createRadialGradient(px + 32, py + 22, 4, px + 32, py + 22, 170 * fl);
      g.addColorStop(0, 'rgba(255,190,90,0.38)');
      g.addColorStop(0.4, 'rgba(255,150,60,0.12)');
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.fillRect(px - 170, py - 170, 404, 404);
    }
    // fireflies drifting over the marsh: each follows its own slow Lissajous loop
    for (let i = 0; i < 26; i++) {
      const fx = MX + ((hash(i, 3, 9) * s.w * TS + Math.sin(v.t * (0.3 + hash(i, 4, 9) * 0.4) + i) * 60) % (s.w * TS));
      const fy = MY + ((hash(i, 5, 9) * s.h * TS + Math.cos(v.t * (0.25 + hash(i, 6, 9) * 0.3) + i * 2) * 40) % (s.h * TS));
      const blink = Math.max(0, Math.sin(v.t * (1.5 + hash(i, 7, 9) * 2) + i * 1.7));
      const fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, 10);
      fg.addColorStop(0, `rgba(220,255,140,${0.75 * blink})`);
      fg.addColorStop(1, 'rgba(220,255,140,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(fx - 10, fy - 10, 20, 20);
    }
    // the warlord's cold glow
    for (const u of s.units) {
      if (!u.alive || !u.boss) continue;
      const p = v.vis.get(u.id);
      const cx = MX + p.x * TS + 32, cy = MY + p.y * TS + 32;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 130);
      g.addColorStop(0, 'rgba(80,220,255,0.22)');
      g.addColorStop(1, 'rgba(80,220,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 130, cy - 130, 260, 260);
    }
    ctx.restore();
  }

  function drawOverlays(ctx, v) {
    const o = v.ov;
    if (!o) return;
    if (o.threat) {
      for (const t of o.threat) {
        const [px, py] = tileRect(t.x, t.y);
        ctx.fillStyle = `rgba(190,70,255,${Math.min(0.24, 0.05 + 0.04 * t.n)})`;
        ctx.fillRect(px + 1, py + 1, TS - 2, TS - 2);
        ctx.save();
        ctx.beginPath(); ctx.rect(px, py, TS, TS); ctx.clip();
        ctx.strokeStyle = 'rgba(210,120,255,0.16)';
        ctx.lineWidth = 1;
        for (let i = -TS; i < TS; i += 10) { ctx.beginPath(); ctx.moveTo(px + i, py + TS); ctx.lineTo(px + i + TS, py); ctx.stroke(); }
        ctx.restore();
        if (t.n > 1) text(ctx, `${t.n}`, px + TS - 8, py + 14, 11, 'rgba(240,200,255,0.85)', { align: 'right', weight: 'bold' });
      }
    }
    if (o.move) shade(ctx, o.move, C.move, 0.26, true);
    if (o.attack) shade(ctx, o.attack, C.atk, o.move ? 0.11 : 0.22, !o.move);
    if (o.skill) shade(ctx, o.skill, o.skillColor === 'mend' ? C.mend : C.skill, 0.24, true);
    if (o.area) shade(ctx, o.area, C.skill, 0.45, true);
    if (o.path && o.path.length) {
      const u = LW.active(v.s);
      const pts = [o.pathFrom || { x: u.x, y: u.y }, ...o.path].map((p) => [MX + p.x * TS + 32, MY + p.y * TS + 32]);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,236,170,0.9)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([2, 10]);
      ctx.lineDashOffset = -v.t * 30;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
      ctx.setLineDash([]);
      const a = pts[pts.length - 1], b = pts[pts.length - 2];
      const ang = Math.atan2(a[1] - b[1], a[0] - b[0]);
      ctx.fillStyle = 'rgba(255,236,170,0.95)';
      ctx.beginPath();
      ctx.moveTo(a[0] + Math.cos(ang) * 10, a[1] + Math.sin(ang) * 10);
      ctx.lineTo(a[0] + Math.cos(ang + 2.4) * 12, a[1] + Math.sin(ang + 2.4) * 12);
      ctx.lineTo(a[0] + Math.cos(ang - 2.4) * 12, a[1] + Math.sin(ang - 2.4) * 12);
      ctx.fill();
      ctx.restore();
    }
  }

  /** HP `u` is forecast to lose from the attack or skill being aimed right now (0 if none). */
  function predicted(v, u) {
    const o = v.ov;
    if (!o) return 0;
    if (o.forecast) {
      if (o.forecast.def === u) return o.forecast.res.dmg;
      if (o.forecast.att === u) return o.forecast.res.counter;
    }
    if (o.skillPreview && o.skillPreview.hits) {
      const h = o.skillPreview.hits.find((x) => x.unit === u);
      if (h) return h.dmg;
    }
    return 0;
  }

  function drawUnits(ctx, v) {
    const s = v.s;
    const act = LW.active(s);
    const list = s.units.filter((u) => v.vis.get(u.id).alpha > 0.01).sort((a, b) => v.vis.get(a.id).y - v.vis.get(b.id).y);
    for (const u of list) {
      const p = v.vis.get(u.id);
      const cx = MX + p.x * TS + 32 + (p.ox || 0), cy = MY + p.y * TS + 30 + (p.oy || 0);
      if (u === act && !s.result && v.screen === 'battle') {
        const pulse = 0.5 + Math.sin(v.t * 5) * 0.5;
        ctx.strokeStyle = `rgba(242,193,78,${0.5 + pulse * 0.5})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(cx, cy + 20, 28 + pulse * 3, 10 + pulse, 0, 0, Math.PI * 2); ctx.stroke();
        const ay = cy - 44 + Math.sin(v.t * 4) * 3;
        ctx.fillStyle = C.gold;
        ctx.beginPath(); ctx.moveTo(cx - 8, ay - 8); ctx.lineTo(cx + 8, ay - 8); ctx.lineTo(cx, ay + 2); ctx.fill();
      }
      const isAct = u === act && !s.result && v.screen === 'battle';
      const aura = isAct ? 0.6 + Math.sin(v.t * 5) * 0.4 : u.boss ? 0.5 + Math.sin(v.t * 2) * 0.2 : 0;
      const hop = v.celebrate && u.side === 'order' && u.alive ? Math.abs(Math.sin(v.t * 6 + u.id)) * 12 : 0;
      token(ctx, u.cls, u.side, cx, cy, u.boss ? 62 : 56, v.t + u.id * 0.7, { alpha: p.alpha, flash: p.flash, aura, hop, rot: p.rot });
      if (p.alpha > 0.5) {
        hpBar(ctx, cx - 22, cy + 26, 44, 5, p.hp, u.maxHp, u.side);
        // predicted loss: the slice of the bar this attack (or its counter) would take, blinking
        const pred = predicted(v, u);
        if (pred > 0 && !v.busy) {
          const from = Math.max(0, p.hp - pred) / u.maxHp, to = p.hp / u.maxHp;
          ctx.fillStyle = `rgba(255,255,255,${0.45 + Math.sin(v.t * 10) * 0.35})`;
          ctx.fillRect(cx - 22 + 44 * from, cy + 26, 44 * (to - from), 5);
          const lethal = pred >= p.hp;
          const label = lethal ? `-${pred} KO` : `-${pred}`;
          ctx.font = `bold 13px ${SANS}`;
          const lw = ctx.measureText(label).width + 12;
          rr(ctx, cx - lw / 2, cy - 54, lw, 19, 9);
          ctx.fillStyle = lethal ? 'rgba(255,205,80,0.95)' : 'rgba(220,60,60,0.92)';
          ctx.fill();
          text(ctx, label, cx, cy - 40, 13, lethal ? '#2a1a00' : '#fff', { align: 'center', weight: 'bold' });
        }
        const qp = LW.queuePos(s, u.id);
        if (qp > 0 && !s.result) {
          ctx.fillStyle = u.side === 'order' ? '#1d2b3f' : '#2a1736';
          ctx.beginPath(); ctx.arc(cx + 20, cy - 20, 9, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = u.side === 'order' ? C.order : C.hollow;
          ctx.lineWidth = 1.5; ctx.stroke();
          text(ctx, `${qp}`, cx + 20, cy - 16, 11, '#fff', { align: 'center', weight: 'bold' });
        }
        if (u.cd > 0 && u.side === 'order') {
          text(ctx, `⟳${u.cd}`, cx - 26, cy - 14, 11, 'rgba(255,200,120,0.9)', { weight: 'bold', stroke: 'rgba(0,0,0,0.8)', strokeW: 3 });
        }
      }
    }
  }

  function drawCursor(ctx, v) {
    if (!v.cursor) return;
    const [px, py] = tileRect(v.cursor.x, v.cursor.y);
    const p = 2 + Math.sin(v.t * 6) * 2;
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 3;
    const L = 14;
    const corners = [[px - p, py - p, 1, 1], [px + TS + p, py - p, -1, 1], [px - p, py + TS + p, 1, -1], [px + TS + p, py + TS + p, -1, -1]];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath(); ctx.moveTo(x, y + sy * L); ctx.lineTo(x, y); ctx.lineTo(x + sx * L, y); ctx.stroke();
    }
  }

  function drawFx(ctx, v) {
    for (const f of v.fx) {
      const k = f.age / f.life;
      if (f.kind === 'text') {
        const y = f.y - k * 40;
        ctx.globalAlpha = Math.min(1, (1 - k) * 2);
        text(ctx, f.text, f.x, y, f.size || 26, f.color, { align: 'center', weight: 'bold', stroke: 'rgba(0,0,0,0.85)', strokeW: 5, serif: true });
        if (f.sub) text(ctx, f.sub, f.x, y + 16, 12, '#fff2c4', { align: 'center', weight: 'bold', stroke: 'rgba(0,0,0,0.8)', strokeW: 3 });
        ctx.globalAlpha = 1;
      } else if (f.kind === 'ring') {
        ctx.strokeStyle = f.color.replace('A', `${1 - k}`);
        ctx.lineWidth = 4 * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(f.x, f.y, 10 + k * f.r, 0, Math.PI * 2); ctx.stroke();
      } else if (f.kind === 'spark') {
        ctx.fillStyle = f.color.replace('A', `${1 - k}`);
        ctx.beginPath(); ctx.arc(f.x + f.vx * k, f.y + f.vy * k + k * k * 30, 3 * (1 - k) + 1, 0, Math.PI * 2); ctx.fill();
      } else if (f.kind === 'shield') {
        // a hexagonal ward flaring in front of the defender: armour and cover soaking the blow
        const a = 1 - k;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.ang);
        ctx.scale(1 + k * 0.3, 1 + k * 0.3);
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const px = Math.cos(ang) * 7, py = Math.sin(ang) * 18;
          i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = `rgba(120,190,255,${0.35 * a})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(190,230,255,${0.95 * a})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
        ctx.globalAlpha = a;
        text(ctx, `🛡 ${f.n}`, f.x, f.y - 24, 13, '#cfe8ff', { align: 'center', weight: 'bold', stroke: 'rgba(0,0,0,0.8)', strokeW: 3 });
        ctx.globalAlpha = 1;
      } else if (f.kind === 'soul') {
        // a wisp rising and swaying as it fades
        const x = f.x + Math.sin(k * 9) * 8, y = f.y - k * 90;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 18);
        g.addColorStop(0, f.color.replace('A', `${0.9 * (1 - k)}`));
        g.addColorStop(1, f.color.replace('A', '0'));
        ctx.fillStyle = g;
        ctx.fillRect(x - 18, y - 18, 36, 36);
        ctx.fillStyle = f.color.replace('A', `${0.4 * (1 - k)}`);
        ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.quadraticCurveTo(x - Math.sin(k * 9) * 10, y + 20, x, y + 34); ctx.quadraticCurveTo(x + 3, y + 18, x + 5, y); ctx.fill();
      } else if (f.kind === 'arrow') {
        const x = f.x0 + (f.x1 - f.x0) * k, y = f.y0 + (f.y1 - f.y0) * k - Math.sin(k * Math.PI) * f.arc;
        ctx.fillStyle = f.color;
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = f.color.replace('1)', '0.3)');
        ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // ---------------------------------------------------------------- HUD

  function topBar(ctx, v) {
    const s = v.s;
    const g = ctx.createLinearGradient(0, 0, 0, 84);
    g.addColorStop(0, '#141a27');
    g.addColorStop(1, '#0d111a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 84);
    ctx.fillStyle = 'rgba(242,193,78,0.25)';
    ctx.fillRect(0, 84, W, 1);
    text(ctx, 'LANTERNWAKE', 24, 38, 26, C.gold, { serif: true, weight: 'bold' });
    text(ctx, `${s.m.chapter} · ${s.m.name}`, 24, 62, 14, C.dim);
    // turn order
    const x0 = 300;
    text(ctx, 'TURN ORDER', x0, 16, 11, C.dim, { weight: 'bold' });
    text(ctx, `ROUND ${s.round}`, W - 24, 16, 11, C.gold, { weight: 'bold', align: 'right' });
    let x = x0;
    const act = LW.active(s);
    if (act && !s.result) {
      chip(ctx, act, x, 22, 58, true, v);
      x += 66;
    }
    const up = s.result ? [] : LW.upcoming(s, 22);
    if (s.result) text(ctx, s.result === 'victory' ? 'The field is won.' : 'The field is lost.', x0, 58, 18, s.result === 'victory' ? C.gold : C.bad, { serif: true, weight: 'bold' });
    for (const e of up) {
      if (x > W - 70) break;
      if (e.marker) {
        ctx.fillStyle = 'rgba(242,193,78,0.5)';
        ctx.fillRect(x + 6, 26, 2, 48);
        text(ctx, `R${e.marker}`, x + 7, 22 + 62, 10, C.gold, { align: 'center', weight: 'bold' });
        x += 16;
        continue;
      }
      chip(ctx, LW.unitById(s, e.id), x, 28, 46, false, v);
      x += 52;
    }
  }

  function chip(ctx, u, x, y, size, now, v) {
    rr(ctx, x, y, size, size, 8);
    ctx.fillStyle = now ? 'rgba(242,193,78,0.18)' : 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.strokeStyle = u.side === 'order' ? 'rgba(242,193,78,0.8)' : 'rgba(180,108,255,0.8)';
    ctx.lineWidth = now ? 2.5 : 1.2;
    ctx.stroke();
    token(ctx, u.cls, u.side, x + size / 2, y + size / 2 - 3, size * 0.86, v.t);
    hpBar(ctx, x + 5, y + size - 7, size - 10, 3, u.hp, u.maxHp, u.side);
    if (now) text(ctx, 'NOW', x + size / 2, y + size + 12, 10, C.gold, { align: 'center', weight: 'bold' });
  }

  function statBox(ctx, label, value, x, y, color) {
    rr(ctx, x, y, 64, 42, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fill();
    text(ctx, label, x + 32, y + 14, 10, C.dim, { align: 'center', weight: 'bold' });
    text(ctx, value, x + 32, y + 35, 18, color || C.text, { align: 'center', weight: 'bold' });
  }

  function unitCard(ctx, u, s, x, y, w, title, v) {
    panel(ctx, x, y, w, 228, title);
    const c = LW.CLASSES[u.cls];
    rr(ctx, x + 16, y + 44, 96, 96, 10);
    ctx.fillStyle = u.side === 'order' ? 'rgba(54,84,125,0.35)' : 'rgba(90,42,102,0.35)';
    ctx.fill();
    token(ctx, u.cls, u.side, x + 64, y + 90, 84, v.t);
    text(ctx, u.name, x + 128, y + 66, 24, C.text, { serif: true, weight: 'bold' });
    text(ctx, `${c.name}${u.name !== c.name ? ' · ' + c.role : ' · ' + c.role}`, x + 128, y + 88, 13, u.side === 'order' ? C.gold : C.hollow, { weight: 'bold' });
    hpBar(ctx, x + 128, y + 102, w - 160, 12, u.hp, u.maxHp, u.side);
    text(ctx, `${u.hp} / ${u.maxHp} HP`, x + w - 18, y + 132, 13, C.text, { align: 'right', weight: 'bold' });
    const t = LW.tile(s, u.x, u.y);
    text(ctx, `On ${t.name}${t.def ? ` (def ${t.def > 0 ? '+' : ''}${t.def})` : ''}${t.high && u.rmax >= 2 ? ', reach +1' : ''}`, x + 128, y + 132, 12, C.dim);
    const reach = LW.reachOf(s, u, u.x, u.y);
    const stats = [['ATK', u.atk], ['DEF', u.def], ['MOVE', u.mov], ['RANGE', u.rmin === reach ? `${reach}` : `${u.rmin}-${reach}`], ['SPEED', u.spd]];
    stats.forEach(([l, val], i) => statBox(ctx, l, `${val}`, x + 16 + i * 70, y + 152, l === 'RANGE' && reach > u.rmax ? C.gold : null));
    const sk = c.skill;
    const sx = x + 372, sy = y + 152;
    rr(ctx, sx, sy, w - 388, 64, 6);
    ctx.fillStyle = 'rgba(255,170,60,0.08)';
    ctx.fill();
    if (sk) {
      text(ctx, sk.name.toUpperCase(), sx + 10, sy + 16, 11, '#ffb85c', { weight: 'bold' });
      text(ctx, u.cd > 0 ? `READY IN ${u.cd}` : 'READY', sx + w - 398, sy + 16, 10, u.cd > 0 ? C.dim : C.good, { weight: 'bold', align: 'right' });
      wrap(ctx, sk.desc, w - 408, 11).slice(0, 3).forEach((l, i) => text(ctx, l, sx + 10, sy + 31 + i * 13, 11, C.text));
    } else {
      const notes = { husk: 'Shambles at the nearest light.', spitter: 'Lobs bile from 2-3 tiles. Cannot counter up close.', brute: 'Slow, armoured, hits like a falling tree.', warlord: `Guards the chapel. Regains ${c.regen} HP each turn. Reach 1-2.` };
      text(ctx, 'HOLLOW', sx + 10, sy + 16, 11, C.hollow, { weight: 'bold' });
      wrap(ctx, notes[u.cls] || '', w - 408, 11).slice(0, 3).forEach((l, i) => text(ctx, l, sx + 10, sy + 31 + i * 13, 11, C.text));
    }
  }

  function forecastPanel(ctx, v, x, y, w) {
    const f = v.ov && v.ov.forecast;
    const sp = v.ov && v.ov.skillPreview;
    panel(ctx, x, y, w, 176, f ? 'Attack forecast' : sp ? 'Skill preview' : 'Terrain');
    if (f) {
      const a = f.att, d = f.def, r = f.res;
      token(ctx, a.cls, a.side, x + 52, y + 82, 54, v.t);
      token(ctx, d.cls, d.side, x + w - 52, y + 82, 54, v.t);
      text(ctx, a.name, x + 52, y + 128, 13, C.text, { align: 'center', weight: 'bold' });
      text(ctx, d.name, x + w - 52, y + 128, 13, C.text, { align: 'center', weight: 'bold' });
      text(ctx, `${r.dmg}`, x + w / 2, y + 86, 44, r.kill ? '#ffdf6b' : C.bad, { align: 'center', weight: 'bold', serif: true });
      text(ctx, r.kill ? 'LETHAL' : 'DAMAGE', x + w / 2, y + 104, 11, r.kill ? '#ffdf6b' : C.dim, { align: 'center', weight: 'bold' });
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.moveTo(x + 100, y + 70); ctx.lineTo(x + w / 2 - 50, y + 70); ctx.lineTo(x + w / 2 - 58, y + 64); ctx.moveTo(x + w / 2 - 50, y + 70); ctx.lineTo(x + w / 2 - 58, y + 76); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + w / 2 + 50, y + 70); ctx.lineTo(x + w - 100, y + 70); ctx.stroke();
      // hp after
      const bw = 150;
      hpBar(ctx, x + 22, y + 140, bw, 8, r.attAfter, a.maxHp, a.side);
      text(ctx, `${a.hp} → ${r.attAfter}`, x + 22, y + 164, 12, r.counter ? C.bad : C.dim, { weight: 'bold' });
      hpBar(ctx, x + w - 22 - bw, y + 140, bw, 8, r.after, d.maxHp, d.side);
      text(ctx, `${d.hp} → ${r.after}`, x + w - 22, y + 164, 12, C.text, { align: 'right', weight: 'bold' });
      const notes = [];
      if (r.flank) notes.push(`Flank +${r.flank * 2}`);
      const gd = LW.tile(v.s, d.x, d.y).def;
      if (gd) notes.push(`Cover ${gd > 0 ? '-' : '+'}${Math.abs(gd)}`);
      if (a.pierce) notes.push('Pierces armour');
      notes.push(r.counter ? `Counter ${r.counter}${r.counterKill ? ' (LETHAL)' : ''}` : r.kill ? 'No counter' : 'Out of their reach: no counter');
      text(ctx, notes.join(' · '), x + w / 2, y + 162, 12, r.counter ? '#ffb3a8' : C.good, { align: 'center', weight: 'bold' });
      return;
    }
    if (sp) {
      const u = LW.active(v.s);
      const sk = LW.CLASSES[u.cls].skill;
      text(ctx, sk.name, x + 18, y + 60, 22, '#ffb85c', { serif: true, weight: 'bold' });
      if (sp.heal) {
        token(ctx, sp.heal.unit.cls, sp.heal.unit.side, x + 52, y + 112, 50, v.t);
        text(ctx, `+${sp.heal.amount} HP`, x + 96, y + 108, 26, C.heal, { weight: 'bold', serif: true });
        text(ctx, `${sp.heal.unit.name}: ${sp.heal.unit.hp} → ${sp.heal.unit.hp + sp.heal.amount}`, x + 96, y + 130, 13, C.text);
      } else if (sp.hits.length) {
        sp.hits.slice(0, 5).forEach((h, i) => {
          const hx = x + 50 + i * 100;
          token(ctx, h.unit.cls, h.unit.side, hx, y + 104, 46, v.t);
          text(ctx, `-${h.dmg}`, hx, y + 150, 18, h.kill ? '#ffdf6b' : C.bad, { align: 'center', weight: 'bold' });
          if (h.kill) text(ctx, 'LETHAL', hx, y + 166, 10, '#ffdf6b', { align: 'center', weight: 'bold' });
        });
        text(ctx, `${sp.hits.length} target${sp.hits.length > 1 ? 's' : ''}${sp.slam ? ' · SLAM +3' : ''}${sp.push ? ' · pushed back' : ''}`, x + w - 18, y + 60, 13, C.text, { align: 'right', weight: 'bold' });
      } else {
        text(ctx, 'No foes in the area.', x + 18, y + 96, 14, C.dim);
      }
      return;
    }
    const c = v.cursor;
    if (c && LW.inBounds(v.s, c.x, c.y)) {
      const t = LW.tile(v.s, c.x, c.y);
      text(ctx, t.name, x + 18, y + 64, 22, C.text, { serif: true, weight: 'bold' });
      text(ctx, t.note, x + 18, y + 88, 13, C.dim);
      const items = [['MOVE COST', t.cost === Infinity ? '—' : `${t.cost}`], ['COVER', t.def > 0 ? `+${t.def}` : `${t.def}`], ['REACH', t.high ? '+1' : '0']];
      items.forEach(([l, val], i) => statBox(ctx, l, val, x + 18 + i * 74, y + 106, null));
      text(ctx, 'Tip: hover a foe to see the exact', x + 260, y + 122, 12, C.dim);
      text(ctx, 'outcome. Allies next to a target', x + 260, y + 138, 12, C.dim);
      text(ctx, 'add +2 damage each (flanking).', x + 260, y + 154, 12, C.dim);
    }
  }

  function logPanel(ctx, v, x, y, w, h) {
    panel(ctx, x, y, w, h, 'Battle log');
    const lines = v.s.log.slice(-9);
    const colors = { good: C.good, bad: C.bad, heal: C.heal, sys: C.gold, round: '#8fb6ff', foe: '#d9a8ff', info: C.text };
    lines.forEach((l, i) => {
      const yy = y + 54 + i * 17;
      ctx.globalAlpha = 0.45 + 0.55 * ((i + 1) / lines.length);
      ctx.fillStyle = colors[l.kind] || C.text;
      ctx.fillRect(x + 18, yy - 8, 3, 10);
      text(ctx, l.text, x + 28, yy, 13, colors[l.kind] || C.text);
      ctx.globalAlpha = 1;
    });
  }

  function objectivePanel(ctx, v, x, y, w) {
    const s = v.s;
    panel(ctx, x, y, w, 80, 'Objective');
    const foes = s.units.filter((u) => u.side === 'hollow');
    const alive = foes.filter((u) => u.alive).length;
    const heroes = s.units.filter((u) => u.side === 'order' && u.alive).length;
    const goal = s.m.goal === 'boss' ? 'Slay the Drowned Abbot' : 'Defeat every Hollow on the field';
    text(ctx, goal, x + 18, y + 58, 17, C.text, { serif: true, weight: 'bold' });
    text(ctx, `Hollow ${alive}/${foes.length}`, x + w - 18, y + 46, 13, C.hollow, { align: 'right', weight: 'bold' });
    text(ctx, `Order ${heroes}/4`, x + w - 18, y + 66, 13, C.gold, { align: 'right', weight: 'bold' });
  }

  function bottomBar(ctx, v) {
    ctx.fillStyle = '#0d111a';
    ctx.fillRect(0, 812, W, 88);
    ctx.fillStyle = 'rgba(242,193,78,0.25)';
    ctx.fillRect(0, 812, W, 1);
    const s = v.s;
    const u = LW.active(s);
    const buttons = [];
    const mine = u && u.side === 'order' && !s.result && !v.busy;
    const sk = u && LW.CLASSES[u.cls].skill;
    const defs = [
      { id: 'attack', key: '1', label: 'Attack', on: mine && !s.acted, active: v.mode === 'attack' },
      { id: 'skill', key: '2', label: sk ? (u.cd > 0 ? `${sk.name} (${u.cd})` : sk.name) : 'Skill', on: mine && !s.acted && sk && u.cd === 0, active: v.mode === 'skill' },
      { id: 'wait', key: 'Space', label: s.acted ? 'End turn' : 'Wait', on: mine },
      { id: 'undo', key: 'Z', label: 'Undo move', on: mine && s.moved && !s.acted },
      { id: 'threat', key: 'T', label: 'Threat zones', on: true, active: v.threat },
    ];
    let x = 24;
    for (const d of defs) {
      ctx.font = `bold 15px ${SANS}`;
      const bw = Math.max(118, ctx.measureText(d.label).width + 60);
      rr(ctx, x, 830, bw, 52, 8);
      ctx.fillStyle = d.active ? 'rgba(242,193,78,0.25)' : d.on ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.02)';
      ctx.fill();
      ctx.strokeStyle = d.active ? C.gold : d.on ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      rr(ctx, x + 10, 844, d.key.length > 1 ? 44 : 22, 22, 4);
      ctx.fillStyle = d.on ? 'rgba(242,193,78,0.85)' : 'rgba(255,255,255,0.12)';
      ctx.fill();
      text(ctx, d.key, x + 10 + (d.key.length > 1 ? 22 : 11), 860, 12, '#141a27', { align: 'center', weight: 'bold' });
      text(ctx, d.label, x + (d.key.length > 1 ? 62 : 40), 861, 15, d.on ? C.text : '#555c6b', { weight: 'bold' });
      buttons.push({ id: d.id, x, y: 830, w: bw, h: 52, on: d.on });
      x += bw + 10;
    }
    const status = s.result ? '' : u.side === 'order' ? (s.acted ? `${u.name} has acted. Wait to end the turn.` : s.moved ? `${u.name} moved. Choose an action, or Z to undo.` : `${u.name}'s turn: click a blue tile to move, or a foe to strike.`) : `The Hollow move: ${u.name}…`;
    text(ctx, status, W - 24, 852, 15, u && u.side === 'order' ? C.gold : C.hollow, { align: 'right', weight: 'bold' });
    text(ctx, 'Mouse or Arrows/WASD · Enter select · Esc cancel · Tab next unit · H help · M sound', W - 24, 874, 12, C.dim, { align: 'right' });
    return buttons;
  }

  // ---------------------------------------------------------------- screens

  function battle(ctx, v) {
    const s = v.s;
    ctx.save();
    if (v.shake > 0) ctx.translate((hash(Math.floor(v.t * 60), 1) - 0.5) * v.shake, (hash(Math.floor(v.t * 60), 2) - 0.5) * v.shake);
    drawMap(ctx, v);
    drawOverlays(ctx, v);
    lights(ctx, v);
    drawCursor(ctx, v);
    drawUnits(ctx, v);
    drawFx(ctx, v);
    ctx.restore();
    topBar(ctx, v);
    objectivePanel(ctx, v, PX, MY, PW);
    const focus = (v.ov && v.ov.focus) || LW.active(s);
    if (focus) unitCard(ctx, focus, s, PX, MY + 90, PW, focus === LW.active(s) ? 'Active unit' : focus.side === 'order' ? 'Ally' : 'Enemy', v);
    forecastPanel(ctx, v, PX, MY + 328, PW);
    logPanel(ctx, v, PX, MY + 514, PW, 190);
    v.buttons = bottomBar(ctx, v);
    if (v.banner) {
      const k = v.banner.age / v.banner.life;
      const a = k < 0.15 ? k / 0.15 : k > 0.8 ? (1 - k) / 0.2 : 1;
      ctx.globalAlpha = a;
      const by = MY + (s.h * TS) / 2 - 40;
      const g = ctx.createLinearGradient(MX, 0, MX + s.w * TS, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(MX, by, s.w * TS, 80);
      text(ctx, v.banner.text, MX + (s.w * TS) / 2, by + 50, 38, v.banner.color || C.gold, { align: 'center', serif: true, weight: 'bold' });
      ctx.globalAlpha = 1;
    }
  }

  function backdrop(ctx, v, noUnits) {
    battleBackdrop(ctx, v, noUnits);
    ctx.fillStyle = 'rgba(5,7,12,0.62)';
    ctx.fillRect(0, 0, W, H);
    const cg = ctx.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, 800);
    cg.addColorStop(0, 'rgba(5,7,12,0.15)');
    cg.addColorStop(1, 'rgba(5,7,12,0.7)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, W, H);
  }

  /** Embers rising from the bottom of the screen (title and ending). */
  function embers(ctx, v) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 60; i++) {
      const speed = 20 + hash(i, 1, 4) * 40;
      const y = H + 20 - ((v.t * speed + hash(i, 2, 4) * H) % (H + 40));
      const x = hash(i, 3, 4) * W + Math.sin(v.t * 0.8 + i) * 30;
      const r = 1.2 + hash(i, 5, 4) * 2.2;
      const a = Math.min(1, y / H + 0.2) * (0.5 + 0.5 * Math.sin(v.t * 3 + i));
      ctx.fillStyle = `rgba(255,${150 + Math.floor(hash(i, 6, 4) * 80)},80,${a})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function battleBackdrop(ctx, v, noUnits) {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    if (v.s) {
      ctx.save();
      // a slow drift across the map, like a camera panning over the march
      const pan = Math.sin(v.t * 0.12) * 40;
      ctx.translate(W / 2 - (MX + v.s.w * TS / 2) + pan, H / 2 - (MY + v.s.h * TS / 2));
      drawMap(ctx, v);
      lights(ctx, v);
      if (!noUnits) drawUnits(ctx, v);
      ctx.restore();
    }
  }

  function title(ctx, v) {
    backdrop(ctx, v, true);
    embers(ctx, v);
    const g = ctx.createRadialGradient(W / 2, 250, 30, W / 2, 250, 520);
    g.addColorStop(0, 'rgba(255,180,80,0.16)');
    g.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    text(ctx, 'A TACTICS GAME OF THE DROWNED MARCH', W / 2, 150, 16, C.dim, { align: 'center', weight: 'bold' });
    ctx.save();
    ctx.shadowColor = 'rgba(255,170,60,0.6)';
    ctx.shadowBlur = 30;
    const tg = ctx.createLinearGradient(0, 180, 0, 270);
    tg.addColorStop(0, '#ffe7a3'); tg.addColorStop(1, '#d9902f');
    text(ctx, 'LANTERNWAKE', W / 2, 262, 104, tg, { align: 'center', serif: true, weight: 'bold' });
    ctx.restore();
    text(ctx, 'Four wardens of the Lantern Order. One drowned march. Keep the lights burning.', W / 2, 310, 20, C.text, { align: 'center', serif: true });
    // heroes
    LW.HEROES.forEach((h, i) => {
      const cx = W / 2 - 270 + i * 180, cy = 420;
      const c = LW.CLASSES[h.cls];
      rr(ctx, cx - 72, cy - 70, 144, 190, 12);
      ctx.fillStyle = 'rgba(16,20,30,0.85)'; ctx.fill();
      ctx.strokeStyle = 'rgba(242,193,78,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
      token(ctx, h.cls, 'order', cx, cy - 6, 88, v.t + i);
      text(ctx, h.name, cx, cy + 62, 20, C.text, { align: 'center', serif: true, weight: 'bold' });
      text(ctx, `${c.name} · ${c.role}`, cx, cy + 82, 12, C.gold, { align: 'center', weight: 'bold' });
      text(ctx, `HP ${c.hp}  MOV ${c.mov}  RNG ${c.rmin === c.rmax ? c.rmin : c.rmin + '-' + c.rmax}`, cx, cy + 102, 11, C.dim, { align: 'center' });
    });
    const items = ['Begin the March', 'Choose Chapter: ' + LW.MISSIONS[v.chapter].name, 'How to Play'];
    v.menuRects = [];
    items.forEach((it, i) => {
      const y = 620 + i * 58;
      const sel = v.menu === i;
      rr(ctx, W / 2 - 220, y, 440, 46, 10);
      ctx.fillStyle = sel ? 'rgba(242,193,78,0.22)' : 'rgba(16,20,30,0.75)';
      ctx.fill();
      ctx.strokeStyle = sel ? C.gold : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = sel ? 2 : 1;
      ctx.stroke();
      text(ctx, it, W / 2, y + 30, 18, sel ? '#ffe7a3' : C.text, { align: 'center', weight: 'bold' });
      if (i === 1 && sel) text(ctx, '◀  ▶', W / 2 + 196, y + 30, 14, C.gold, { align: 'right' });
      v.menuRects.push({ i, x: W / 2 - 220, y, w: 440, h: 46 });
    });
    text(ctx, 'Enter / click to choose · Arrow keys to browse · M toggles sound', W / 2, 870, 13, C.dim, { align: 'center' });
  }

  function brief(ctx, v) {
    backdrop(ctx, v);
    const m = v.s.m;
    const x = W / 2 - 400, y = 150, w = 800, h = 560;
    panel(ctx, x, y, w, h, null);
    text(ctx, m.chapter.toUpperCase(), W / 2, y + 56, 16, C.gold, { align: 'center', weight: 'bold' });
    text(ctx, m.name, W / 2, y + 110, 48, C.text, { align: 'center', serif: true, weight: 'bold' });
    wrap(ctx, m.brief, w - 160, 19, true).forEach((l, i) => text(ctx, l, W / 2, y + 160 + i * 28, 19, '#cfc8b6', { align: 'center', serif: true }));
    text(ctx, 'OBJECTIVE', W / 2, y + 262, 12, C.dim, { align: 'center', weight: 'bold' });
    text(ctx, m.goal === 'boss' ? 'Slay the Drowned Abbot. The rest will flee.' : 'Defeat every Hollow on the field.', W / 2, y + 290, 20, C.gold, { align: 'center', weight: 'bold' });
    text(ctx, 'FORCES OF THE HOLLOW', W / 2, y + 340, 12, C.dim, { align: 'center', weight: 'bold' });
    const counts = {};
    m.foes.forEach((f) => (counts[f[0]] = (counts[f[0]] || 0) + 1));
    const kinds = Object.keys(counts);
    kinds.forEach((k, i) => {
      const cx = W / 2 - ((kinds.length - 1) * 150) / 2 + i * 150;
      token(ctx, k, 'hollow', cx, y + 400, 64, v.t + i);
      text(ctx, `${counts[k]} × ${LW.CLASSES[k].name}`, cx, y + 452, 14, C.text, { align: 'center', weight: 'bold' });
      const c = LW.CLASSES[k];
      text(ctx, `HP ${c.hp} · ATK ${c.atk} · RNG ${c.rmin === c.rmax ? c.rmin : c.rmin + '-' + c.rmax}`, cx, y + 470, 11, C.dim, { align: 'center' });
    });
    const pulse = 0.6 + Math.sin(v.t * 4) * 0.4;
    ctx.globalAlpha = pulse;
    text(ctx, 'Press Enter or click to deploy', W / 2, y + 528, 17, C.gold, { align: 'center', weight: 'bold' });
    ctx.globalAlpha = 1;
  }

  function result(ctx, v) {
    battle(ctx, v);
    ctx.fillStyle = 'rgba(5,7,12,0.72)';
    ctx.fillRect(0, 0, W, H);
    const r = v.summary;
    const win = v.s.result === 'victory';
    const x = W / 2 - 430, y = 110, w = 860, h = 680;
    panel(ctx, x, y, w, h, null);
    ctx.save();
    ctx.shadowColor = win ? 'rgba(255,190,80,0.7)' : 'rgba(255,80,80,0.6)';
    ctx.shadowBlur = 28;
    text(ctx, win ? 'VICTORY' : 'DEFEAT', W / 2, y + 96, 76, win ? '#ffd774' : '#ff7a6b', { align: 'center', serif: true, weight: 'bold' });
    ctx.restore();
    text(ctx, win ? `${v.s.m.name} is held. The lanterns burn on.` : 'The last lantern gutters out in the mist.', W / 2, y + 132, 19, C.text, { align: 'center', serif: true });
    const stats = [['ROUNDS', r.rounds], ['DAMAGE DEALT', r.dealt], ['DAMAGE TAKEN', r.taken], ['HEALED', r.healed], ['FOES SLAIN', r.kills], ['FALLEN', r.fallen]];
    stats.forEach(([l, val], i) => {
      const bx = x + 40 + i * 132;
      rr(ctx, bx, y + 160, 120, 76, 8);
      ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
      text(ctx, l, bx + 60, y + 184, 10, C.dim, { align: 'center', weight: 'bold' });
      text(ctx, `${val}`, bx + 60, y + 222, 30, C.text, { align: 'center', weight: 'bold', serif: true });
    });
    text(ctx, 'THE LANTERN ORDER', x + 40, y + 280, 12, C.dim, { weight: 'bold' });
    ['DEALT', 'KILLS', 'HEALED', 'HP'].forEach((l, i) => text(ctx, l, x + 470 + i * 100, y + 280, 11, C.dim, { weight: 'bold', align: 'center' }));
    r.heroes.forEach((u, i) => {
      const ry = y + 296 + i * 70;
      rr(ctx, x + 30, ry, w - 60, 62, 8);
      ctx.fillStyle = u === r.mvp ? 'rgba(242,193,78,0.12)' : 'rgba(255,255,255,0.03)'; ctx.fill();
      token(ctx, u.cls, 'order', x + 70, ry + 30, 50, v.t + i, { alpha: u.alive ? 1 : 0.4, hop: win && u.alive ? Math.abs(Math.sin(v.t * 6 + i)) * 6 : 0, rot: u.alive ? 0 : 1.35, aura: u === r.mvp ? 0.8 : 0 });
      text(ctx, u.name, x + 110, ry + 28, 20, u.alive ? C.text : C.dim, { serif: true, weight: 'bold' });
      text(ctx, `${LW.CLASSES[u.cls].name}${u.alive ? '' : ' · fallen'}`, x + 110, ry + 48, 12, u.alive ? C.gold : C.bad, { weight: 'bold' });
      if (u === r.mvp) text(ctx, '★ MVP', x + 300, ry + 38, 15, '#ffd774', { weight: 'bold' });
      [u.dealt, u.kills, u.healed].forEach((n, j) => text(ctx, `${n}`, x + 470 + j * 100, ry + 38, 20, C.text, { align: 'center', weight: 'bold' }));
      hpBar(ctx, x + 732, ry + 26, 68, 8, u.hp, u.maxHp, 'order');
    });
    const last = v.s.mission === LW.MISSIONS.length - 1;
    const next = win ? (last ? 'Enter: see the ending' : `Enter: march on to ${LW.MISSIONS[v.s.mission + 1].name}`) : 'Enter: try again';
    const pulse = 0.6 + Math.sin(v.t * 4) * 0.4;
    ctx.globalAlpha = pulse;
    text(ctx, next, W / 2, y + h - 34, 18, C.gold, { align: 'center', weight: 'bold' });
    ctx.globalAlpha = 1;
    text(ctx, 'Esc: title screen', W / 2, y + h - 12, 12, C.dim, { align: 'center' });
  }

  function ending(ctx, v) {
    backdrop(ctx, v, true);
    embers(ctx, v);
    text(ctx, 'THE MARCH IS SAFE', W / 2, 250, 18, C.gold, { align: 'center', weight: 'bold' });
    text(ctx, 'The Lanterns Burn On', W / 2, 330, 72, '#ffe7a3', { align: 'center', serif: true, weight: 'bold' });
    const lines = ['The Drowned Abbot sinks back beneath the chapel floor, and the mist thins over Velmire.',
      'Maren, Ysra, Odo and Tobin relight every post from Reedgate to the orchard.', 'Thank you for playing Lanternwake.'];
    lines.forEach((l, i) => text(ctx, l, W / 2, 400 + i * 34, 20, C.text, { align: 'center', serif: true }));
    LW.HEROES.forEach((h, i) => token(ctx, h.cls, 'order', W / 2 - 180 + i * 120, 560, 90, v.t + i));
    text(ctx, `Campaign rounds: ${v.campaignRounds || 0}`, W / 2, 680, 16, C.dim, { align: 'center', weight: 'bold' });
    text(ctx, 'Press Enter to return to the title', W / 2, 760, 16, C.gold, { align: 'center', weight: 'bold' });
  }

  function help(ctx) {
    ctx.fillStyle = 'rgba(5,7,12,0.82)';
    ctx.fillRect(0, 0, W, H);
    const x = W / 2 - 520, y = 80, w = 1040, h = 740;
    panel(ctx, x, y, w, h, null);
    text(ctx, 'How to Play', W / 2, y + 62, 40, C.gold, { align: 'center', serif: true, weight: 'bold' });
    const left = [
      ['Turn order', 'Every unit acts once per round, fastest first. The bar at the top shows who acts next; the small number on each token is its place in this round.'],
      ['Your turn', 'Move (blue tiles), then Attack, use a Skill, or Wait. Click a foe in reach to walk up and strike in one go. Z undoes a move.'],
      ['Forecast', 'Combat has no dice. Hover a foe to see the exact damage, the counter you will take and the HP after.'],
      ['Counters', 'A foe that survives strikes back if you stand inside its range. Archers and Spitters cannot counter at melee range.'],
    ];
    const right = [
      ['Flanking', 'Each ally standing next to your target adds +2 damage. Surround the big ones.'],
      ['Terrain', 'Thicket and Ruin give +1 cover; Marsh -1. Ruin Heights add +1 range to bows. Water, stone and lanterns block.'],
      ['Skills', 'Shield Bash shoves, Ember Volley hits an area, Mend heals, Shadowstep teleports. Each recharges after a few turns.'],
      ['Threat zones', 'Press T to see every tile the Hollow can strike next turn, shaded by how many can reach it.'],
    ];
    const col = (list, cx) => {
      let yy = y + 120;
      for (const [hd, body] of list) {
        text(ctx, hd, cx, yy, 20, C.text, { serif: true, weight: 'bold' });
        const ls = wrap(ctx, body, 440, 15);
        ls.forEach((l, i) => text(ctx, l, cx, yy + 26 + i * 21, 15, '#c3bcac'));
        yy += 44 + ls.length * 21;
      }
    };
    col(left, x + 50);
    col(right, x + 540);
    text(ctx, 'Keys: Arrows/WASD cursor · Enter/Space select · 1 Attack · 2 Skill · Space Wait · Z Undo · Tab active unit · T threat · M sound · H/Esc close', W / 2, y + h - 30, 13, C.dim, { align: 'center' });
  }

  /** Draw the whole frame for `v`; returns nothing (v.buttons / v.menuRects are set for hit tests). */
  LW.render = function (ctx, v) {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    if (v.screen === 'title') title(ctx, v);
    else if (v.screen === 'brief') brief(ctx, v);
    else if (v.screen === 'battle') battle(ctx, v);
    else if (v.screen === 'result') result(ctx, v);
    else if (v.screen === 'ending') ending(ctx, v);
    if (v.help) help(ctx);
  };
})(window.LW = window.LW || {});
