// DOM overlay: hangar (workshop, capsules, garage, trophies, stats) and the results screen.
// Pixel style: every symbol is a pixel sprite (gfx/sprites.ts), no emoji, no gradients.
// The whole overlay is re-rendered from the save game; clicks go through data-act attributes.

import type { SaveData } from './save';
import type { RunResult } from './run/types';
import type { AchievementDef } from './data/achievements';
import { ACHIEVEMENTS, ACH_CATEGORY_NAMES, TIER_COLORS, type AchCategory, type Tier } from './data/achievements';
import { UPGRADES, UPGRADE_BY_ID, CATEGORY_NAMES, upgradeCost, reqMet, reqText, type UpgradeCategory, type UpgradeDef } from './data/upgrades';
import {
  MODULES, MODULE_CAP, MODULE_MAX_LEVEL, MODULE_BY_ID, PITY_EPIC, PITY_LEGENDARY, PULL10_COST, PULL_COST, RARITY, SKINS, SKIN_BY_ID, STAT_NAMES,
  TRAILS, TRAIL_BY_ID, type ModuleStat,
} from './data/modules';
import { ARTIFACTS } from './data/artifacts';
import { LAYERS, unitsToMeters } from './data/layers';
import { RESERVE_MODES, reserveText } from './data/reserve';
import { computeStats, moduleBonuses, moduleSlots } from './stats';
import { CRUSH_DUST, crushCost, type PullResult } from './progress';
import { fmt, fmtAlt } from './util';
import { KMH_PER_UNIT, terminalSpeed } from './run/run';
import { BOARD_SIZE, NAME_MAX, loadBoards, onlineEnabled, type BoardEntry, type BoardId, type OnlineBoardId, type OnlineBoards } from './leaderboard';
import { completion } from './rules';
import { STAT_ICON, artifactSprite, icon, img, medalSprite, moonSprite, shipGear, shipSprite } from './gfx/sprites';

export type Tab = 'shop' | 'gacha' | 'garage' | 'trophies' | 'board' | 'stats';

export interface UIState {
  tab: Tab;
  /** Selected upgrade in the workshop. */
  sel: string;
  trophyCat: AchCategory | 'all';
  lastPull: PullResult[] | null;
  /** Leaderboard tab: shared online list or this browser's list. */
  boardScope: 'online' | 'local';
  online: { state: 'idle' | 'loading' | 'ok' | 'error'; boards: Partial<OnlineBoards> };
  /** Connection notice shown in the hangar ('' = none). */
  status: string;
  /** The save lives on the game server (transfer code instead of save export). */
  serverMode: boolean;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const cr = (n: number) => `<span class="cur cr">${icon('credit', 2)}${fmt(n)}</span>`;
const sd = (n: number) => `<span class="cur sd">${icon('dust', 2)}${fmt(n)}</span>`;

function pips(n: number, max: number): string {
  if (max > 12) return `<span class="lvltext">${n}/${max}</span>`;
  return `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'f' : ''}"></i>`).join('')}</span>`;
}

function trailBar(colors: string[]): string {
  const step = 100 / colors.length;
  const stops = colors.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`).join(',');
  return `<div class="trailbar" style="background:linear-gradient(90deg,${stops})"></div>`;
}

// ───────────────────────── hangar ─────────────────────────

export function hangarHtml(save: SaveData, ui: UIState): string {
  const tabs: Array<[Tab, string, string]> = [
    ['shop', 'wrench', 'Werkstatt'],
    ['gacha', 'capsule', 'Kapseln'],
    ['garage', 'brush', 'Garage'],
    ['trophies', 'trophy', 'Trophäen'],
    ['board', 'star', 'Rangliste'],
    ['stats', 'bars', 'Statistik'],
  ];
  const achCount = Object.keys(save.achievements).length;
  return `
  <div class="hangar">
    <header class="topbar box">
      <div class="logo">UPGRADABLE<button class="moon" data-act="moon" aria-label="Mond">${img(moonSprite(5), 2)}</button></div>
      <div class="wallet">${cr(save.credits)}${sd(save.stardust)}</div>
      <div class="rec"><small>START</small><b>#${save.stats.runs + 1}</b><small>${save.layerRuns[LAYERS.length - 1] ? `RAND IN ${save.layerRuns[LAYERS.length - 1]}` : 'SPEEDRUN'}</small></div>
      <div class="rec"><small>REKORD</small><b>${fmtAlt(save.stats.bestMeters)}</b><small>${esc(layerName(save, save.stats.maxLayer))}</small></div>
      <button class="btn launch" data-act="launch">STARTEN<small>LEERTASTE</small></button>
    </header>
    <nav class="tabs">
      ${tabs.map(([id, ic, label]) => `<button class="tab ${ui.tab === id ? 'on' : ''}" data-act="tab" data-arg="${id}">${icon(ic, 2)}<span>${label}</span>${id === 'trophies' ? `<em>${achCount}/${ACHIEVEMENTS.length}</em>` : ''}</button>`).join('')}
    </nav>
    ${ui.status ? `<div class="netstatus">${esc(ui.status)}</div>` : ''}
    <main class="panel box">
      ${ui.tab === 'shop' ? shopHtml(save, ui) : ''}
      ${ui.tab === 'gacha' ? gachaHtml(save, ui) : ''}
      ${ui.tab === 'garage' ? garageHtml(save) : ''}
      ${ui.tab === 'trophies' ? trophiesHtml(save, ui) : ''}
      ${ui.tab === 'board' ? boardHtml(save, ui) : ''}
      ${ui.tab === 'stats' ? statsHtml(save, ui) : ''}
    </main>
  </div>`;
}

function layerName(save: SaveData, i: number): string {
  const l = LAYERS[i];
  return l.secret && save.stats.maxLayer < i ? '???' : l.name;
}

// ───────────────────────── workshop ─────────────────────────

function tileHtml(save: SaveData, u: UpgradeDef, selected: boolean): string {
  const lvl = save.upgrades[u.id] ?? 0;
  const unlocked = reqMet(u.req, save);
  const sel = selected ? 'sel' : '';
  if (u.secret && !unlocked) return `<button class="tile secret ${sel}" data-act="sel" data-arg="${u.id}" title="???">${icon('question', 3)}</button>`;
  const maxed = lvl >= u.max;
  const afford = unlocked && !maxed && save.credits >= upgradeCost(u, lvl);
  const cls = [sel, unlocked ? '' : 'locked', maxed ? 'maxed' : '', afford ? 'afford' : ''].join(' ');
  return `<button class="tile ${cls}" data-act="sel" data-arg="${u.id}" title="${esc(u.name)}">
    ${icon(u.icon, 3)}${unlocked ? '' : `<span class="lockbadge">${icon('lock', 1)}</span>`}
    <span class="tlvl">${maxed ? 'MAX' : `${lvl}/${u.max}`}</span>
  </button>`;
}

function shopHtml(save: SaveData, ui: UIState): string {
  const cats = Object.keys(CATEGORY_NAMES) as UpgradeCategory[];
  const cols = cats
    .map((c) => `<section class="col"><h4>${CATEGORY_NAMES[c]}</h4><div class="tiles">${UPGRADES.filter((u) => u.category === c).map((u) => tileHtml(save, u, u.id === ui.sel)).join('')}</div></section>`)
    .join('');
  return `<div class="shop"><div class="cols">${cols}</div><aside class="side">${detailHtml(save, UPGRADE_BY_ID[ui.sel] ?? UPGRADES[0])}${shipSheet(save)}</aside></div>`;
}

function detailHtml(save: SaveData, u: UpgradeDef): string {
  const lvl = save.upgrades[u.id] ?? 0;
  const unlocked = reqMet(u.req, save);
  if (u.secret && !unlocked) {
    return `<div class="detail box inset"><div class="dhead">${icon('question', 4)}<div><h3>???</h3><small>GEHEIM</small></div></div>
      <p>Irgendwo da oben gibt es Hinweise. Vielleicht solltest du alles einsammeln, was nicht festgeschraubt ist …</p></div>`;
  }
  const maxed = lvl >= u.max;
  const cost = upgradeCost(u, lvl);
  const afford = save.credits >= cost;
  let action: string;
  if (!unlocked) action = `<div class="req">${icon('lock', 2)}<span>${esc(reqText(u.req, save))}</span></div>`;
  else if (maxed) action = `<div class="req max">${icon('check', 2)}<span>MAXIMAL AUSGEBAUT</span></div>`;
  else action = `<button class="btn buy ${afford ? '' : 'poor'}" data-act="buy" data-arg="${u.id}" ${afford ? '' : 'disabled'}><span>KAUFEN</span>${cr(cost)}</button>`;
  return `<div class="detail box inset">
    <div class="dhead">${icon(u.icon, 4)}<div><h3>${esc(u.name)}</h3><small>${CATEGORY_NAMES[u.category]} · STUFE ${lvl}/${u.max}</small></div></div>
    ${u.key ? `<div class="keyhint">AKTIV · TASTE <kbd>${esc(u.key)}</kbd></div>` : ''}
    <p>${esc(u.desc)}</p>
    <div class="vals">
      <div><small>JETZT</small><b>${esc(u.show(lvl, save))}</b></div>
      ${maxed || !unlocked ? '' : `<div class="nxt"><small>NÄCHSTE STUFE</small><b>${esc(u.show(lvl + 1, save))}</b></div>`}
    </div>
    ${speedInfo(save, u, lvl, maxed || !unlocked)}
    ${pips(lvl, u.max)}
    ${action}
    ${u.id === 'reserve' && unlocked ? reservePicker(save, lvl) : ''}
    ${u.id === 'launchpad' ? catapultInfo(save) : ''}
  </div>`;
}

/** Top speed of the main engine now and after the next level, for upgrades that change it. */
function speedInfo(save: SaveData, u: UpgradeDef, lvl: number, final: boolean): string {
  const kmh = (s: SaveData) => terminalSpeed(computeStats(s)) * KMH_PER_UNIT;
  const now = kmh(save);
  if (final) return u.id === 'engine' ? `<div class="speedinfo"><small>ENDTEMPO</small><b>${fmt(now)} km/h</b></div>` : '';
  const next = kmh({ ...save, upgrades: { ...save.upgrades, [u.id]: lvl + 1 } });
  if (Math.abs(next - now) < 1 && u.id !== 'engine') return '';
  const pct = now > 0 ? Math.round(((next - now) / now) * 100) : 0;
  return `<div class="speedinfo"><small>ENDTEMPO</small><b>${fmt(now)} → ${fmt(next)} km/h</b><em>+${pct}%</em></div>`;
}

/** Mode picker for the reserve tank: same tank, split three ways. */
function reservePicker(save: SaveData, lvl: number): string {
  const l = Math.max(1, lvl);
  const opts = RESERVE_MODES.map(
    (m) => `<button class="rmode ${save.reserveMode === m.id ? 'on' : ''}" data-act="rmode" data-arg="${m.id}">
      <b>${m.name.toUpperCase()}</b><span>${esc(reserveText(m.id, l))}</span><small>${esc(m.hint)}</small></button>`,
  ).join('');
  return `<div class="rmodes"><small class="lbl">TANK AUFTEILEN</small>${opts}</div>`;
}

function catapultInfo(save: SaveData): string {
  if (!save.achievements['catapult']) {
    return `<div class="muted small">KATAPULT gesperrt: erreiche den Orbit und baue die Startrampe auf Stufe 6 aus.</div>`;
  }
  const s = computeStats(save);
  const best = save.stats.bestAlt * s.launchSkip * 1.15;
  if (best < 120) return `<div class="muted small">Katapult wirkt ab einer höheren Rekordhöhe.</div>`;
  return `<div class="muted small">Perfekter Start katapultiert dich auf ca. <b>${fmtAlt(unitsToMeters(best))}</b> (übersprungene Strecke bringt ein Viertel der Credits).</div>`;
}

function shipSheet(save: SaveData): string {
  const s = computeStats(save);
  const dps =
    s.damage * s.fireRate * s.barrels * (1 + s.crit * 1.5) + (s.missileCount ? (s.missileCount * s.missileDamage) / s.missileCooldown : 0) + s.laserDps +
    (s.wingmanDmg > 0 ? s.damage * s.wingmanDmg * s.wingmanRate : 0);
  const rows: Array<[string, string]> = [
    ['Schub', s.thrust.toFixed(0)],
    ['Brenndauer', `${(s.fuel / s.burnRate).toFixed(1)} s`],
    ['Widerstand', `${(s.drag * 100).toFixed(0)}%`],
    ['Hülle', `${s.hp}`],
    ['Panzerung', `${(s.armor * 100).toFixed(0)}%`],
    ['Schild', s.shield ? `${s.shield.toFixed(0)} (+${s.shieldRegen.toFixed(1)}/s)` : '–'],
    ['Feuerkraft', `${dps.toFixed(0)} dps`],
    ['Krit', `${(s.crit * 100).toFixed(0)}%`],
    ['Nitro', s.nitroFuel ? `${s.nitroFuel.toFixed(1)} s` : '–'],
    ['Reserve', s.reserveCharges ? `${s.reserveCharges}× ${s.reserveDur.toFixed(1)} s` : '–'],
    ['Magnet', `${s.magnet.toFixed(0)} · Zug x${s.magnetPull.toFixed(1)}`],
    ['Combo', `${s.comboWindow.toFixed(1)} s · max +${s.comboMax * 5}%`],
    ['Credits', `x${s.creditMul.toFixed(2)}`],
    ['Glück', `x${s.luck.toFixed(2)}`],
  ];
  return `<div class="sheet box inset"><h4>SCHIFFSDATEN</h4>${rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
}

// ───────────────────────── capsules ─────────────────────────

function modFx(id: string, lvl: number): string {
  const m = MODULE_BY_ID[id];
  if (!m) return '';
  const v = RARITY[m.rarity].perLevel * lvl;
  return m.stats.map((st, i) => `+${((i === 0 ? v : v / 2) * 100).toFixed(1)}% ${STAT_NAMES[st]}`).join(', ');
}

/** Soft hyphens at compound joints so long German names wrap cleanly in the narrow pull cards. */
const JOINTS = /(kanister|mechanik|königs|schiff|blättriges|schraube|münze|spule|watte)/g;
function softBreak(name: string): string {
  return esc(name).split(' ').map((w) => (w.length > 10 ? w.replace(JOINTS, (j, _g, i) => (i > 2 ? '&shy;' + j : j)) : w)).join(' ');
}

/** Status line under a pull card: does this result do anything right now? */
function pullStatus(p: PullResult, save: SaveData | null): string {
  if (!save) return '';
  if (p.refund) return '';
  if (p.kind === 'module') {
    return save.equipped.includes(p.id) ? '<span class="pstat on">AKTIV</span>' : '<span class="pstat off">LAGER</span>';
  }
  return p.isNew ? '<span class="pstat gar">GARAGE</span>' : '';
}

function pullCard(p: PullResult, i: number, save: SaveData | null = null): string {
  let pic = icon('question', 3);
  if (p.kind === 'module') pic = icon(STAT_ICON[MODULE_BY_ID[p.id]?.stats[0] ?? 'luck'] ?? 'question', 3);
  else if (p.kind === 'skin' && SKIN_BY_ID[p.id]) pic = img(shipSprite(SKIN_BY_ID[p.id]), 2);
  else if (p.kind === 'trail' && TRAIL_BY_ID[p.id]) pic = trailBar(TRAIL_BY_ID[p.id].colors);
  const tag = p.isNew ? 'NEU!' : p.refund ? `+${p.refund} STAUB` : p.level ? `STUFE ${p.level}` : '';
  const title = p.kind === 'module' && p.level ? ` title="${esc(modFx(p.id, p.level))}"` : '';
  return `<div class="pull r-${p.rarity}" style="--rc:${RARITY[p.rarity].color};animation-delay:${i * 0.06}s"${title}>
    <div class="ppic">${pic}</div><div class="pname">${softBreak(p.name)}</div><div class="ptag">${tag}</div>${pullStatus(p, save)}</div>`;
}

/** One-line recap of the last pull so it is obvious what changed and what still needs equipping. */
function pullSummary(res: PullResult[], save: SaveData): string {
  const mods = res.filter((p) => p.kind === 'module' && !p.refund);
  const ids = [...new Set(mods.map((p) => p.id))];
  const active = ids.filter((id) => save.equipped.includes(id)).length;
  const stored = ids.length - active;
  const cos = res.filter((p) => p.kind !== 'module' && p.isNew).length;
  const dust = res.reduce((a, p) => a + (p.refund ?? 0), 0);
  const parts: string[] = [];
  if (ids.length) parts.push(`<b>${ids.length}</b> Module verbessert, davon <b>${active}</b> aktiv`);
  if (cos) parts.push(`<b>${cos}</b> neue Lackierung${cos > 1 ? 'en' : ''} in der Garage`);
  if (dust) parts.push(`<b>+${dust}</b> Staub für Doppelte`);
  let txt = parts.join(' · ') + '.';
  if (stored > 0) txt += ` <span class="warn">${stored} ${stored > 1 ? 'liegen' : 'liegt'} im Lager und ${stored > 1 ? 'wirken' : 'wirkt'} erst, wenn du ${stored > 1 ? 'sie' : 'es'} rechts ausrüstest (gelb markiert).</span>`;
  return `<div class="pullsum">${txt}</div>`;
}

function gachaHtml(save: SaveData, ui: UIState): string {
  const slots = moduleSlots(save);
  const bonus = moduleBonuses(save);
  const pulls = ui.lastPull
    ? `<div class="pulls">${ui.lastPull.map((p, i) => pullCard(p, i, save)).join('')}</div>${pullSummary(ui.lastPull, save)}`
    : `<div class="pulls empty">Kosmo-Kapseln enthalten <b>Module</b> (kleine Boni, max. +${MODULE_CAP * 100}% pro Wert) und <b>Lackierungen</b>.<br>Sternenstaub findest du im Flug, bei Erfolgen und neuen Schichten – oder in der Schrottpresse.</div>`;

  const owned = MODULES.filter((m) => (save.modules[m.id] ?? 0) > 0);
  const freshMods = (ui.lastPull ?? []).filter((p) => p.kind === 'module' && !p.refund);
  const fresh = new Set(freshMods.map((p) => p.id));
  const brandNew = new Set(freshMods.filter((p) => p.isNew).map((p) => p.id));
  const modList = MODULES.map((m) => {
    const lvl = save.modules[m.id] ?? 0;
    const rc = RARITY[m.rarity].color;
    if (!lvl) return `<div class="mod unknown" style="--rc:${rc}"><div class="mpic">${icon('question', 3)}</div><div class="mname">${RARITY[m.rarity].name}</div></div>`;
    const eq = save.equipped.includes(m.id);
    const fx = modFx(m.id, lvl);
    const isFresh = fresh.has(m.id);
    return `<button class="mod ${eq ? 'eq' : ''} ${isFresh ? 'fresh' : ''}" style="--rc:${rc}" data-act="equip" data-arg="${m.id}" title="${esc(fx)}">
      <div class="mpic">${icon(STAT_ICON[m.stats[0]] ?? 'question', 3)}${m.stats[1] ? `<span class="sub">${icon(STAT_ICON[m.stats[1]] ?? 'question', 1)}</span>` : ''}</div>
      <div class="mname">${esc(m.name)}</div>${pips(lvl, MODULE_MAX_LEVEL)}<div class="mfx">${esc(fx)}</div>${eq ? '<span class="eqtag">AKTIV</span>' : ''}${isFresh ? `<span class="freshtag">${brandNew.has(m.id) ? 'NEU' : 'STUFE ↑'}</span>` : ''}</button>`;
  }).join('');

  const bonusRows =
    (Object.keys(bonus) as ModuleStat[])
      .filter((k) => bonus[k] > 0)
      .map((k) => `<div class="brow">${icon(STAT_ICON[k] ?? 'question', 1)}<span>${STAT_NAMES[k]}</span><div class="meter"><i style="width:${(bonus[k] / MODULE_CAP) * 100}%"></i></div><b>+${(bonus[k] * 100).toFixed(1)}%</b></div>`)
      .join('') || '<div class="muted">Noch keine Module ausgerüstet.</div>';

  const cc = crushCost(save);
  return `
  <div class="gacha">
    <section class="machine box inset">
      <h3>${icon('capsule', 2)} KOSMO-KAPSEL-AUTOMAT</h3>
      <div class="pullbtns">
        <button class="btn" data-act="pull" data-arg="1" ${save.stardust >= PULL_COST ? '' : 'disabled'}><span>1 KAPSEL</span>${sd(PULL_COST)}</button>
        <button class="btn hot" data-act="pull" data-arg="10" ${save.stardust >= PULL10_COST ? '' : 'disabled'}><span>10 KAPSELN</span>${sd(PULL10_COST)}</button>
      </div>
      <div class="pity">Episch garantiert in <b>${Math.max(1, PITY_EPIC - save.pity.epic)}</b> · Legendär garantiert in <b>${Math.max(1, PITY_LEGENDARY - save.pity.legendary)}</b></div>
      <div class="rates">${(Object.keys(RARITY) as Array<keyof typeof RARITY>).map((r) => `<span style="color:${RARITY[r].color}">${RARITY[r].name} ${RARITY[r].weight}%</span>`).join('')}</div>
      ${pulls}
      <div class="crusher box">
        <div><b>SCHROTTPRESSE</b><small>Presst Credits zu Sternenstaub. Wird mit jeder Nutzung teurer.</small></div>
        <button class="btn" data-act="crush" ${save.credits >= cc ? '' : 'disabled'}>${cr(cc)}<span>→</span>${sd(CRUSH_DUST)}</button>
      </div>
    </section>
    <section class="modules">
      <h3>MODULE <span class="muted">${save.equipped.length}/${slots} Slots · ${owned.length}/${MODULES.length} gefunden</span></h3>
      <div class="muted small">Klicke ein Modul zum Aus-/Abrüsten. Weitere Slots gibt es über Erfolge und Geheimnisse.</div>
      <div class="bonus box inset">${bonusRows}</div>
      <div class="mods">${modList}</div>
    </section>
  </div>`;
}

// ───────────────────────── garage ─────────────────────────

function garageHtml(save: SaveData): string {
  const skins = SKINS.map((s) => {
    const own = save.skins[s.id];
    const on = save.skin === s.id;
    const rc = RARITY[s.rarity].color;
    const secret = s.special && s.special !== 'Start';
    if (!own)
      return `<div class="skin locked" style="--rc:${rc}"><div class="spic">${icon('question', 3)}</div><b>${secret ? '???' : esc(s.name)}</b><small>${secret ? 'GEHEIM' : 'KAPSEL · ' + RARITY[s.rarity].name}</small></div>`;
    return `<button class="skin ${on ? 'on' : ''}" style="--rc:${rc}" data-act="skin" data-arg="${s.id}">
      <div class="spic">${img(shipSprite(s, 0, shipGear(save.upgrades)), 4)}</div><b>${esc(s.name)}</b><small>${RARITY[s.rarity].name}</small></button>`;
  }).join('');
  const trails = TRAILS.map((t) => {
    const own = save.trails[t.id];
    const on = save.trail === t.id;
    const rc = RARITY[t.rarity].color;
    if (!own) return `<div class="skin locked" style="--rc:${rc}">${trailBar(['#2b2838', '#3a3648'])}<b>???</b><small>KAPSEL · ${RARITY[t.rarity].name}</small></div>`;
    return `<button class="skin ${on ? 'on' : ''}" style="--rc:${rc}" data-act="trail" data-arg="${t.id}">${trailBar(t.colors)}<b>${esc(t.name)}</b><small>${RARITY[t.rarity].name}</small></button>`;
  }).join('');
  return `<div class="garage"><h3>LACKIERUNGEN</h3><div class="skins">${skins}</div><h3>ABGASSTRAHL</h3><div class="skins">${trails}</div></div>`;
}

// ───────────────────────── trophies ─────────────────────────

function medal(a: AchievementDef, got: boolean, scale = 3): string {
  return img(medalSprite(TIER_COLORS[a.tier], a.category, !got), scale);
}

function trophiesHtml(save: SaveData, ui: UIState): string {
  const tiers: Tier[] = ['bronze', 'silver', 'gold', 'platinum'];
  const counts = tiers
    .map((t) => {
      const all = ACHIEVEMENTS.filter((a) => a.tier === t);
      const got = all.filter((a) => save.achievements[a.id]).length;
      return `<div class="medalcount">${img(medalSprite(TIER_COLORS[t], 'skill', false), 2)}<b>${got}/${all.length}</b></div>`;
    })
    .join('');
  const cats = ['all', ...Object.keys(ACH_CATEGORY_NAMES)] as Array<AchCategory | 'all'>;
  const list = ACHIEVEMENTS.filter((a) => ui.trophyCat === 'all' || a.category === ui.trophyCat)
    .map((a) => {
      const got = !!save.achievements[a.id];
      const hide = a.hidden && !got;
      const prog = !got && a.progress ? a.progress(save) : null;
      const reward = [a.reward.credits ? cr(a.reward.credits) : '', a.reward.stardust ? sd(a.reward.stardust) : ''].join('');
      return `<div class="ach ${got ? 'got' : ''}" style="--tc:${TIER_COLORS[a.tier]}">
        ${medal(a, got && !hide)}
        <div class="abody"><h4>${hide ? '???' : esc(a.name)}</h4><p>${hide ? 'Geheimer Erfolg.' : esc(a.desc)}</p>
        ${prog ? `<div class="meter"><i style="width:${Math.min(100, (prog[0] / prog[1]) * 100)}%"></i><span>${fmt(prog[0])} / ${fmt(prog[1])}</span></div>` : ''}
        </div><div class="reward">${hide ? '' : reward}</div></div>`;
    })
    .join('');
  const arts = ARTIFACTS.map((a) => {
    const got = save.artifacts[a.id];
    const lname = save.stats.maxLayer >= a.layer ? layerName(save, a.layer) : '???';
    return got
      ? `<div class="art got" title="${esc(a.lore)}"><div class="apic">${img(artifactSprite(a.id), 4)}</div><b>${esc(a.name)}</b><small>${esc(a.lore)}</small></div>`
      : `<div class="art"><div class="apic">${icon('question', 3)}</div><b>???</b><small>Fundort: ${esc(lname)}</small></div>`;
  }).join('');
  return `
  <div class="trophies">
    <div class="medalbar">${counts}</div>
    <h3>ARTEFAKTE <span class="muted">${Object.keys(save.artifacts).length}/${ARTIFACTS.length}</span></h3>
    <div class="arts">${arts}</div>
    <div class="subtabs">${cats.map((c) => `<button class="chip ${ui.trophyCat === c ? 'on' : ''}" data-act="tcat" data-arg="${c}">${c === 'all' ? 'Alle' : ACH_CATEGORY_NAMES[c]}</button>`).join('')}</div>
    <div class="achs">${list}</div>
  </div>`;
}

// ───────────────────────── stats ─────────────────────────

function statsHtml(save: SaveData, ui: UIState): string {
  const st = save.stats;
  const rows: Array<[string, string]> = [
    ['Flüge', fmt(st.runs)],
    ['Rekordhöhe', fmtAlt(st.bestMeters)],
    ['Höchste Schicht', layerName(save, st.maxLayer)],
    ['Gesamt gestiegen', `${fmt(st.totalClimb)} u`],
    ['Abschüsse', fmt(st.totalKills)],
    ['Bester Flug (Abschüsse)', fmt(st.bestKillsRun)],
    ['Beste Combo', fmt(st.bestCombo)],
    ['Schockwellen-Treffer', fmt(st.shockKills)],
    ['Abpraller', fmt(st.bounces)],
    ['Nitro gebrannt', `${st.nitroTime.toFixed(0)} s`],
    ['Credits verdient', fmt(st.creditsEarned)],
    ['Credits ausgegeben', fmt(st.creditsSpent)],
    ['Bester Flug (Credits)', fmt(st.bestRunCredits)],
    ['Sternenstaub verdient', fmt(st.stardustEarned)],
    ['Perfekte Starts', `${st.perfectLaunches} (Serie ${st.bestPerfectStreak})`],
    ['Boost-Ringe', fmt(st.rings)],
    ['Kapseln geöffnet', fmt(st.pulls)],
    ['Zerstört worden', fmt(st.deaths)],
    ['Flugzeit', `${Math.floor(st.playTime / 60)} min`],
  ];
  const keys: Array<[string, string]> = [
    ['A / D · ← →', 'Lenken (oder Maus halten)'],
    ['S · ↓', 'Schub aus – Treibstoff sparen'],
    ['LEERTASTE', 'Start zünden · danach Nitro (halten)'],
    ['W · ↑', 'Reserverakete zünden'],
    ['E', 'Schockwelle'],
    ['F', 'Waffen an/aus'],
    ['P · ESC', 'Pause'],
  ];
  return `
  <div class="stats">
    <div class="statgrid">${rows.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
    <h3>SPEEDRUN <span class="muted">· gezählt in Starts, nicht in Zeit</span></h3>
    <div class="splits">${LAYERS.map((L, i) => {
      const n = save.layerRuns[i];
      const reached = save.layersReached[i];
      const prev = i > 0 ? save.layerRuns[i - 1] : undefined;
      const delta = n !== undefined && prev !== undefined && i > 0 ? `<small>+${n - prev}</small>` : '';
      return `<div class="${reached ? '' : 'todo'}"><span>${esc(reached || !L.secret ? L.name : '???')}</span><b>${i === 0 ? 'START' : n !== undefined ? `#${n}` : reached ? '✓' : '–'}</b>${delta}</div>`;
    }).join('')}</div>
    <h3>STEUERUNG</h3>
    <div class="keys">${keys.map(([k, v]) => `<div><kbd>${k}</kbd><span>${v}</span></div>`).join('')}</div>
    <h3>EINSTELLUNGEN</h3>
    <div class="settings">
      <label class="check"><input type="checkbox" data-act="shake" ${save.settings.shake ? 'checked' : ''}><i></i>Bildschirmwackeln</label>
      <label class="check"><input type="checkbox" data-act="sound" ${save.settings.sound ? 'checked' : ''}><i></i>Sound</label>
      ${edgeReached(save) ? `<label class="check"><input type="checkbox" data-act="autoendless" ${save.settings.autoEndless ? 'checked' : ''}><i></i>Am Rand immer endlos</label>` : ''}
    </div>
    <h3>SPIELSTAND <span class="muted">· ${completion(save).toFixed(1)}% gesammelt</span></h3>
    ${ui.serverMode ? '<div class="muted small" style="margin-bottom:8px">Dein Spielstand liegt auf dem Server. Mit dem <b>Übertragungscode</b> spielst du auf einem anderen Gerät weiter. Halte ihn geheim: Wer ihn hat, spielt mit deinem Spielstand.</div>' : ''}
    <div class="settings">
      <button class="btn" data-act="export">${ui.serverMode ? 'Code anzeigen' : 'Exportieren'}</button>
      <button class="btn" data-act="download">${ui.serverMode ? 'Code herunterladen' : 'Als Datei'}</button>
      <button class="btn" data-act="import">${ui.serverMode ? 'Code eingeben' : 'Importieren'}</button>
      <button class="btn danger" data-act="wipe">Alles zurücksetzen</button>
    </div>
  </div>`;
}

// ───────────────────────── leaderboard ─────────────────────────

const edgeReached = (save: SaveData) => !!save.layersReached[LAYERS.length - 1];

function nameForm(save: SaveData, label: string): string {
  return `<div class="nameform"><label>${label}</label><div><input type="text" class="name" data-act="name" maxlength="${NAME_MAX}" placeholder="Dein Name" value="${esc(save.playerName)}" autocomplete="nickname" spellcheck="false"><button class="btn hot" data-act="setname">OK</button></div></div>`;
}

function boardList(id: OnlineBoardId, list: BoardEntry[], me: string): string {
  const empty: Record<OnlineBoardId, string> = {
    height: 'Noch keine Einträge.', endless: 'Noch kein Endlos-Flug.',
    edge: 'Noch niemand hat den Rand erreicht.', completion: 'Noch keine Einträge.',
  };
  if (!list.length) return `<div class="muted">${empty[id]}</div>`;
  const lc = me.toLowerCase();
  return `<ol class="board">${list
    .map((e, i) => {
      let sub =
        id === 'endless' ? `Sektor ${e.sector ?? 1} · Start #${e.run}` :
        id === 'height' ? `Start #${e.run}` : '';
      if (e.legacy) sub += ' · LEGACY';
      const val =
        id === 'edge' ? `${e.score} ${e.score === 1 ? 'Start' : 'Starts'}` :
        id === 'completion' ? `${e.score.toFixed(1)} %` : fmtAlt(e.score);
      return `<li class="${e.name.toLowerCase() === lc && !e.legacy ? 'me' : ''}"><em>${i + 1}</em><span>${esc(e.name)}${sub ? `<small>${sub}</small>` : ''}</span><b>${esc(val)}</b></li>`;
    })
    .join('')}</ol>`;
}

function boardHtml(save: SaveData, ui: UIState): string {
  const online = onlineEnabled && ui.boardScope === 'online';
  const b: Partial<OnlineBoards> = online ? ui.online.boards : loadBoards();
  const edge = edgeReached(save);
  const list = (id: OnlineBoardId) => {
    if (online && ui.online.state === 'loading' && !b[id]) return '<div class="muted">Lade …</div>';
    if (online && ui.online.state === 'error') return '<div class="muted">Online-Rangliste gerade nicht erreichbar.</div>';
    return boardList(id, b[id] ?? [], save.playerName);
  };
  const scope = onlineEnabled
    ? `<div class="settings" style="margin-bottom:6px">
        <button class="btn ${online ? 'hot' : ''}" data-act="bscope" data-arg="online">WELTWEIT</button>
        <button class="btn ${online ? '' : 'hot'}" data-act="bscope" data-arg="local">DIESER BROWSER</button>
        ${online ? '<button class="btn" data-act="bscope" data-arg="online">AKTUALISIEREN</button>' : ''}
      </div>`
    : '';
  return `
  <div class="boards">
    ${nameForm(save, save.playerName ? 'DEIN NAME' : 'WIE HEISST DU? Dein Name erscheint in der Rangliste.')}
    ${scope}
    <div class="bcols">
      <div><h3>HÖCHSTER FLUG <span class="muted">· Top ${BOARD_SIZE}, bei Gleichstand zählen weniger Starts</span></h3>${list('height')}</div>
      <div><h3>ENDLOS <span class="muted">· Strecke hinter dem Rand</span></h3>
        ${edge || online ? list('endless') : '<div class="muted">Erreiche den <b>Rand der Karte</b>, um den Endlos-Modus freizuschalten.</div>'}
        ${edge ? `<div class="settings" style="margin-top:10px"><label class="check"><input type="checkbox" data-act="autoendless" ${save.settings.autoEndless ? 'checked' : ''}><i></i>Am Rand immer endlos weiterfliegen (ohne Nachfrage)</label></div>` : ''}
      </div>
      ${online ? `
      <div><h3>SPEEDRUN <span class="muted">· wenigste Starts bis zum Rand der Karte</span></h3>${list('edge')}</div>
      <div><h3>SAMMLER <span class="muted">· Spielfortschritt: Upgrades, Erfolge, Artefakte, Module, Lackierungen, Schichten</span></h3>${list('completion')}</div>` : ''}
    </div>
    <div class="muted small" style="margin-top:12px">${online ? 'Weltweite Rangliste aller Spieler. Jeder Flug wird auf dem Server nachgespielt und erst dann gewertet. LEGACY: Eintrag aus der Zeit vor dem Spielserver, ungeprüft.' : 'Diese Liste wird in diesem Browser gespeichert.'} Jeder Name steht nur mit seinem besten Eintrag drin.</div>
  </div>`;
}

/** Shown mid-flight when the ship reaches the edge of the map. */
export function edgePromptHtml(): string {
  return `
  <div class="results">
    <div class="rcard box edgecard">
      <div class="rhead">${icon('flag', 3)}<h2>RAND DER KARTE</h2></div>
      <p>Du hast das Ende der Welt erreicht. Hier hören die Schichten auf, aber nicht der Himmel.</p>
      <p class="muted">Im <b>Endlos-Modus</b> bekommst du einen vollen Tank und fliegst weiter, solange du kannst. Jeder Sektor ist härter als der letzte. Deine Strecke kommt in die Endlos-Rangliste.</p>
      <div class="rbtns">
        <button class="btn" data-act="land">${icon('flag', 2)}<span>LANDEN</span><small>ENTER</small></button>
        <button class="btn launch" data-act="endless">ENDLOS WEITER<small>LEERTASTE</small></button>
      </div>
    </div>
  </div>`;
}

export interface ResultBoard {
  /** Rank per board, once submitted. */
  ranks: Partial<Record<BoardId, number>> | null;
  /** Waiting for a name before the flight can go on the board. */
  needName: boolean;
}

// ───────────────────────── results ─────────────────────────

export function resultsHtml(save: SaveData, r: RunResult, achs: AchievementDef[], board?: ResultBoard): string {
  const line = (k: string, v: number) => (v > 0 ? `<div class="rline"><span>${k}</span><b>+${fmt(v)}</b></div>` : '');
  const layers = r.newLayers
    .map((i) => `<div class="news">${icon('flag', 2)}<span>Neue Schicht: <b>${esc(LAYERS[i].name)}</b>${save.layerRuns[i] ? ` <small>in Start #${save.layerRuns[i]}</small>` : ''}</span>${cr(LAYERS[i].firstReach.credits)}${LAYERS[i].firstReach.stardust ? sd(LAYERS[i].firstReach.stardust) : ''}</div>`)
    .join('');
  const arts = r.artifacts
    .map((id) => {
      const a = ARTIFACTS.find((x) => x.id === id)!;
      return `<div class="news">${img(artifactSprite(id), 2)}<span>Artefakt gefunden: <b>${esc(a.name)}</b></span></div>`;
    })
    .join('');
  const ach = achs.map((a) => `<div class="rach" style="--tc:${TIER_COLORS[a.tier]}">${medal(a, true, 2)}<div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div></div>`).join('');
  const extra = [
    `${r.kills} Abschüsse`,
    r.topSpeedKmh > 0 ? `Spitze ${fmt(r.topSpeedKmh)} km/h` : '',
    r.bestCombo >= 3 ? `Combo ${r.bestCombo}` : '',
    `${r.duration.toFixed(0)} s`,
    r.perfectLaunch ? 'Perfekter Start' : '',
  ].filter(Boolean).join(' · ');
  return `
  <div class="results">
    <div class="rcard box">
      <div class="rhead">${icon(r.died ? 'skull' : 'flag', 3)}<h2>${r.died ? 'ZERSTÖRT' : 'FLUG BEENDET'}</h2>${r.newRecord ? '<span class="record">NEUER REKORD</span>' : ''}</div>
      <div class="ralt">${fmtAlt(r.maxMeters)}</div>
      <div class="rsub">${esc(layerName(save, r.maxLayer))} · ${esc(extra)}</div>
      <div class="rlines box inset">
        ${line('Höhe', r.creditsAltitude)}
        ${line('Abschüsse', r.creditsKills)}
        ${line('Schrott & Ringe', r.creditsPickups)}
        ${line('Boni', r.creditsBonus)}
        <div class="rline total"><span>GESAMT</span><b>${cr(r.credits)}${r.stardust ? sd(r.stardust) : ''}</b></div>
      </div>
      ${r.endless ? `<div class="news endless">${icon('star', 2)}<span>Endlos-Strecke: <b>${esc(fmtAlt(r.endlessMeters))}</b> <small>Sektor ${r.sector}</small></span></div>` : ''}
      ${board?.ranks?.height ? `<div class="news rank">${icon('star', 2)}<span>Rangliste Höchster Flug: <b>Platz ${board.ranks.height}</b></span></div>` : ''}
      ${board?.ranks?.endless ? `<div class="news rank">${icon('star', 2)}<span>Rangliste Endlos: <b>Platz ${board.ranks.endless}</b></span></div>` : ''}
      ${board?.needName ? nameForm(save, 'NAME FÜR DIE RANGLISTE') : ''}
      ${layers}${arts}
      ${ach ? `<h3>ERFOLGE</h3><div class="rachs">${ach}</div>` : ''}
      <div class="rbtns">
        <button class="btn" data-act="hangar">${icon('wrench', 2)}<span>HANGAR</span><small>ENTER</small></button>
        <button class="btn launch" data-act="launch">NOCHMAL<small>LEERTASTE</small></button>
      </div>
    </div>
  </div>`;
}

// ───────────────────────── toasts ─────────────────────────

export function toast(html: string, color = '#ffd54a') {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast box';
  el.style.setProperty('--tc', color);
  el.innerHTML = html;
  box.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3200);
  setTimeout(() => el.remove(), 3800);
}

export function achievementToast(a: AchievementDef) {
  toast(`${medal(a, true, 2)}<div><small>ERFOLG FREIGESCHALTET</small><b>${esc(a.name)}</b></div>`, TIER_COLORS[a.tier]);
}

export function pullToast(p: PullResult) {
  toast(`<div class="tpic">${pullCard(p, 0)}</div><div><small>${p.rarity === 'legendary' ? 'LEGENDÄR!' : 'EPISCH!'}</small><b>${esc(p.name)}</b></div>`, RARITY[p.rarity].color);
}
