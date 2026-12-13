# lanternwake-tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/crypycrypt/lanternwake-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/crypycrypt/lanternwake-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Lanternwake: Tactics of the Drowned March** is an original turn-based tactics game for the desktop browser. Four wardens of the Lantern Order (a shield knight, a longbow, a lightbinder sage and a masked reedrunner) fight the Hollow across a three-chapter campaign, ending against the Drowned Abbot in his flooded chapel.

![Battle](screenshots/1-battle.jpg)

## How it plays

- **Initiative turn order.** Every unit acts once per round, fastest first. The bar at the top shows the next 20 activations with round markers, and each miniature carries its place in the current round.
- **Exact forecasts, no dice.** Hover a foe to see the damage, the counter you will take, flanking and cover. The HP that would be lost blinks on both health bars, with a damage pill over each unit.
- **Positioning matters.** Each ally next to the target adds +2 damage (flanking). Thickets and ruins give cover; ruin heights add +1 bow range; marsh costs 3 to cross and removes cover. Ranged units cannot counter at melee range.
- **Four skills with cooldowns:** Shield Bash (shove, +3 if slammed into a wall or unit), Ember Volley (area damage), Mend (heal), Shadowstep (teleport strike).
- **Threat zones (T)** shade every tile the Hollow can strike next turn, numbered by how many foes reach it.
- **A tactical AI** that scores every reachable tile against every target using the same forecast you see, keeps its archers at range and lets its warlord guard his post until you come close.
- **Three missions** with briefings, an end screen with per-hero stats and an MVP, and a campaign ending.

Everything is drawn and synthesised at run time: procedural terrain, painted vector miniatures, lantern light, fireflies, mist, knockback, guard shields, death wisps, a victory celebration and WebAudio sound. No asset files, no libraries, no network.

## Controls

Mouse: click a blue tile to move, click a foe to walk up and strike. Keyboard: arrows/WASD move the cursor, Enter selects, 1 attack, 2 skill, Space wait, Z undo the move, Tab jumps to the active unit, T threat zones, H help, M sound, Esc cancel.

## Run it

```sh
# open game/index.html directly in Chrome, or serve it:
node serve.ts   # then open http://localhost:8080
# hand-in (copies game/ and screenshots/, writes dossier.json):
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# re-render the screenshots from the game's own ?shot= scenes (macOS, Chrome):
sh tools/shots.sh
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
