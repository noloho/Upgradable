// Headless balance simulation: a simple bot plays many runs and buys upgrades greedily.
import { newSave } from '../src/save';
import { computeStats } from '../src/stats';
import { Run } from '../src/run/run';
import { applyRun, buyUpgrade, pull } from '../src/progress';
import { UPGRADES, upgradeCost, reqMet } from '../src/data/upgrades';
import { LAYERS } from '../src/data/layers';

export function simulate(maxRuns = 400, skill = 0.5, log = (s: string) => console.log(s), levels = false) {
  const save = newSave();
  const firstReach: Record<number, number> = {};
  let totalTime = 0;
  for (let n = 1; n <= maxRuns; n++) {
    const stats = computeStats(save);
    const run = new Run(save, stats);
    const fake: any = {
      keys: new Set<string>(), pointerDown: false, pointerX: 0, clicked: false, left: false, right: false, boost: false, cut: false,
      wasPressed(...codes: string[]) { return codes.some((c) => this.keys.has(c)); }, consume() {},
    };
    const dt = 1 / 60;
    const target = Math.random() < skill ? 0.85 : 0.6 + Math.random() * 0.4;
    let guard = 0; let vmax = 0;
    while (run.phase !== 'done' && guard++ < 60 * 600) {
      if (run.phase === 'countdown') {
        // the needle swings back and forth – press when it passes the target
        if (Math.abs(run.charge - target) < 0.02) fake.keys.add('Space');
      } else {
        fake.keys.clear();
        // bot: steer toward the nearest pickup above, dodge enemies right in front (skill-dependent)
        const sh = run.ship;
        let tx = sh.x;
        const near = run.pickups.filter((p) => p.y > sh.y && p.y - sh.y < 300).sort((a, b) => a.y - b.y)[0];
        if (near && Math.random() < skill) tx = near.x;
        const threat = run.enemies.find((e) => !e.dead && e.y > sh.y && e.y - sh.y < 120 && Math.abs(e.x - sh.x) < e.r + 25);
        if (threat && Math.random() < skill) tx = sh.x + (sh.x > threat.x ? 120 : -120);
        fake.left = tx < sh.x - 10;
        fake.right = tx > sh.x + 10;
        // abilities: nitro once the main tank is empty (or right away for sloppy players), reserve when falling, shock when crowded
        fake.boost = sh.nitro > 0 && (sh.fuel <= 0 || Math.random() > skill);
        if (sh.vy < 0 && sh.reserveLeft > 0 && sh.reserveT <= 0) fake.keys.add('KeyW');
        const crowd = run.enemies.filter((e) => !e.dead && (e.x - sh.x) ** 2 + (e.y - sh.y) ** 2 < stats.shockRadius ** 2).length;
        if (sh.shockLeft > 0 && (crowd >= 3 || (threat && threat.big))) fake.keys.add('KeyE');
        vmax = Math.max(vmax, run.ship.vy);
      }
      run.update(dt, fake, (x: number) => x);
      if (run.phase !== 'countdown') fake.keys.clear();
    }
    const r = run.result();
    totalTime += r.duration;
    applyRun(save, r);
    for (const li of r.newLayers) firstReach[li] = n;
    if (levels && r.newLayers.length) {
      const lv = UPGRADES.filter((u) => (save.upgrades[u.id] ?? 0) > 0).map((u) => `${u.name} ${save.upgrades[u.id]}`).join(', ');
      log(`LEVELS @ run ${n} -> ${r.newLayers.map((i) => LAYERS[i].name).join('+')}: ${lv}`);
    }
    // greedy shopping: repeatedly buy the cheapest available upgrade
    for (;;) {
      const opts = UPGRADES.filter((u) => (save.upgrades[u.id] ?? 0) < u.max && reqMet(u.req, save))
        .map((u) => ({ u, c: upgradeCost(u, save.upgrades[u.id] ?? 0) }))
        .sort((a, b) => a.c - b.c);
      if (!opts.length || opts[0].c > save.credits) break;
      buyUpgrade(save, opts[0].u.id);
    }
    while (pull(save, 1)) {}
    if (n % 25 === 0 || r.newLayers.length)
      log(`run ${n}: ${Math.round(r.maxMeters)}m layer=${r.maxLayer} cr=${r.credits} kills=${r.kills} died=${r.died} dur=${r.duration.toFixed(0)}s lvls=${Object.values(save.upgrades).reduce((a, b) => a + b, 0)} dust=${save.stardust} hp=${stats.hp} vmax=${vmax.toFixed(0)}`);
    if (save.stats.maxLayer >= LAYERS.length - 1) break;
  }
  log('first reach (run #): ' + JSON.stringify(firstReach) + ` total playtime ${(totalTime / 60).toFixed(0)} min, achievements ${Object.keys(save.achievements).length}`);
}
