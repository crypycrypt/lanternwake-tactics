// Lanternwake: the static data of the game. Terrain kinds, unit classes, the four heroes of the
// Lantern Order and the three missions of the Drowned March campaign. Everything here is plain
// data: the rules that read it live in engine.js.
(function (LW) {
  'use strict';

  /**
   * Terrain by map character. cost: movement points to enter (Infinity = impassable).
   * def: damage taken is reduced by this. high: ranged units standing here reach one tile further.
   */
  LW.TERRAIN = {
    '.': { key: 'grass', name: 'Meadow', cost: 1, def: 0, note: 'Open ground.' },
    'f': { key: 'forest', name: 'Thicket', cost: 2, def: 1, note: 'Costs 2 to enter. Defence +1.' },
    '~': { key: 'water', name: 'Black Water', cost: Infinity, def: 0, note: 'Impassable.' },
    '#': { key: 'rock', name: 'Old Stone', cost: Infinity, def: 0, note: 'Impassable.' },
    'r': { key: 'ruins', name: 'Ruin Height', cost: 2, def: 1, high: true, note: 'Costs 2. Defence +1. Ranged reach +1.' },
    '=': { key: 'bridge', name: 'Plank Bridge', cost: 1, def: 0, note: 'A narrow crossing.' },
    'm': { key: 'marsh', name: 'Sucking Marsh', cost: 3, def: -1, note: 'Costs 3 to enter. Defence -1.' },
    'L': { key: 'lantern', name: 'Lantern Post', cost: Infinity, def: 0, note: 'A warding light. Impassable.' },
  };

  /**
   * Unit classes. rmin/rmax: attack range (Manhattan). spd: higher acts earlier in each round.
   * pierce: its attacks ignore the target's armour (terrain still counts).
   */
  LW.CLASSES = {
    warden: {
      name: 'Warden', side: 'order', hp: 30, atk: 9, def: 4, mov: 4, rmin: 1, rmax: 1, spd: 5,
      role: 'Shield-bearer',
      skill: { id: 'bash', name: 'Shield Bash', cd: 3, desc: 'Strike +2 and shove the foe back 1 tile. Slammed into a wall or unit: +3 more.' },
    },
    archer: {
      name: 'Archer', side: 'order', hp: 20, atk: 8, def: 1, mov: 4, rmin: 2, rmax: 4, spd: 7,
      role: 'Longbow',
      skill: { id: 'volley', name: 'Ember Volley', cd: 3, desc: 'Rain fire on a + shaped area in range: 70% damage to every foe, no counter.' },
    },
    sage: {
      name: 'Sage', side: 'order', hp: 18, atk: 6, def: 1, mov: 4, rmin: 1, rmax: 2, spd: 4, pierce: true,
      role: 'Lightbinder',
      skill: { id: 'mend', name: 'Mend', cd: 2, desc: 'Restore 10 HP to an ally (or self) within 3 tiles.' },
    },
    scout: {
      name: 'Scout', side: 'order', hp: 22, atk: 8, def: 2, mov: 6, rmin: 1, rmax: 1, spd: 9,
      role: 'Reedrunner',
      skill: { id: 'step', name: 'Shadowstep', cd: 3, desc: 'Vanish to a foe within 5 tiles and strike +3. No counter.' },
    },
    husk: { name: 'Hollow Husk', side: 'hollow', hp: 16, atk: 7, def: 1, mov: 4, rmin: 1, rmax: 1, spd: 5, role: 'Shambler' },
    spitter: { name: 'Bile Spitter', side: 'hollow', hp: 13, atk: 7, def: 0, mov: 3, rmin: 2, rmax: 3, spd: 6, role: 'Ranged' },
    brute: { name: 'Mire Brute', side: 'hollow', hp: 30, atk: 10, def: 3, mov: 3, rmin: 1, rmax: 1, spd: 2, role: 'Bruiser' },
    warlord: {
      name: 'The Drowned Abbot', side: 'hollow', hp: 46, atk: 11, def: 4, mov: 3, rmin: 1, rmax: 2, spd: 4, boss: true,
      role: 'Warlord', regen: 3, guard: 6,
    },
  };

  /** The Lantern Order: the player's four heroes, carried through the campaign. */
  LW.HEROES = [
    { cls: 'warden', name: 'Maren' },
    { cls: 'archer', name: 'Ysra' },
    { cls: 'sage', name: 'Odo' },
    { cls: 'scout', name: 'Tobin' },
  ];

  /**
   * Missions. map: 15 x 11 characters (see TERRAIN). heroes: spawn tiles in HEROES order.
   * goal: 'rout' (defeat every foe) or 'boss' (slay the warlord; the rest flee).
   */
  LW.MISSIONS = [
    {
      name: 'The Reedgate Crossing',
      chapter: 'Chapter I',
      goal: 'rout',
      brief: 'Husks have taken the river crossing at Reedgate. Hold the bridges and drive every one of them back into the black water.',
      map: [
        '#..ff..~...f..#',
        '...f...~..ff...',
        '..L....=....r..',
        '.....r.~.......',
        '.ff....~~..ff..',
        '......m~m......',
        '.ff...~~...ff..',
        '......~....r...',
        '..L...=......L.',
        '..f...~...ff...',
        '#.....~......##',
      ],
      heroes: [[3, 3], [1, 4], [1, 6], [3, 7]],
      foes: [
        ['husk', 10, 2], ['husk', 9, 5], ['husk', 10, 8],
        ['spitter', 12, 3], ['spitter', 12, 7],
      ],
    },
    {
      name: 'The Ashen Orchard',
      chapter: 'Chapter II',
      goal: 'rout',
      brief: 'The orchard burned a hundred years ago and never stopped smouldering. A Mire Brute leads the pack. Use the thickets and strike together.',
      map: [
        'ff..f...ff...ff',
        'f...ff.....f..f',
        '..#....rr...#..',
        '.f..f..rr..f...',
        '...ff.....ff...',
        'L.....#.#.....L',
        '...f.f.....f...',
        '.f.....ff...f..',
        '..#..f.....#...',
        'f..ff...f..ff.f',
        'ff.....~~~...ff',
      ],
      heroes: [[2, 5], [0, 6], [1, 8], [2, 3]],
      foes: [
        ['brute', 11, 5], ['husk', 10, 3], ['husk', 10, 7], ['husk', 13, 2],
        ['spitter', 13, 4], ['spitter', 13, 8],
      ],
    },
    {
      name: 'The Drowned Chapel',
      chapter: 'Chapter III',
      goal: 'boss',
      brief: 'The Drowned Abbot waits in his flooded chapel, mending his wounds each turn. Break through his guard and put out his light for good.',
      map: [
        '~~~....#####...',
        '~~....f#rrr#...',
        '~...f..#r.r#.f.',
        '~.......r.r....',
        '..L..m.......L.',
        '....mmm..f.....',
        '..f..m....ff...',
        '~.......#...r..',
        '~~..f.....L....',
        '~~~.....ff....~',
        '~~~~.........~~',
      ],
      heroes: [[4, 7], [3, 8], [4, 9], [6, 8]],
      foes: [
        ['warlord', 9, 2], ['spitter', 8, 1], ['spitter', 10, 1], ['brute', 9, 4],
        ['husk', 12, 5], ['husk', 6, 3], ['husk', 12, 8],
      ],
    },
  ];

  LW.MAP_W = 15;
  LW.MAP_H = 11;
})(window.LW = window.LW || {});
