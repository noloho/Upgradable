import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/700.css';
import '@fontsource/silkscreen/400.css';
import { loadSave, writeSave, wipeSave, exportSave, importSave, type SaveData } from './save';
import { computeStats } from './stats';
import { Run } from './run/run';
import { Renderer } from './run/render';
import { Input } from './run/input';
import type { RunResult } from './run/types';
import type { AchievementDef } from './data/achievements';
import { applyRun, buyUpgrade, checkAchievements, crush, migrateSave, pull, toggleEquip } from './progress';
import { play, setSound } from './sfx';
import { hangarHtml, resultsHtml, edgePromptHtml, achievementToast, pullToast, toast, type UIState, type Tab, type ResultBoard } from './ui';
import { cleanName, entriesFor, fetchOnline, onlineEnabled, submit, submitOnline, type BoardEntry, type BoardId } from './leaderboard';
import { icon } from './gfx/sprites';

type Screen = 'hangar' | 'run' | 'results';

const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
const STEP = 1 / 120;

class Game {
  save: SaveData = loadSave();
  renderer = new Renderer(document.getElementById('game') as HTMLCanvasElement);
  input = new Input();
  root = document.getElementById('ui') as HTMLDivElement;
  screen: Screen = 'hangar';
  run: Run;
  ui: UIState = { tab: 'shop', sel: 'engine', trophyCat: 'all', lastPull: null, boardScope: 'online', online: { state: 'idle', boards: {} } };
  result: RunResult | null = null;
  resultAchs: AchievementDef[] = [];
  resultBoard: ResultBoard = { ranks: null, needName: false };
  /** Leaderboard entries of the last flight, waiting for a name. */
  private pendingEntries: Array<[BoardId, Omit<BoardEntry, 'name'>]> = [];
  private edgeShown = false;
  private acc = 0;
  private last = performance.now();
  private konami: string[] = [];
  private moonClicks = 0;

  constructor() {
    migrateSave(this.save);
    setSound(this.save.settings.sound);
    this.run = this.menuRun();
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('change', (e) => this.onChange(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
    // achievements that might already be satisfied (e.g. after an update)
    this.announce(checkAchievements(this.save));
    this.showHangar();
    requestAnimationFrame((t) => this.frame(t));
  }

  private menuRun(): Run {
    return new Run(this.save, computeStats(this.save));
  }

  // ───────────────────────── loop ─────────────────────────

  private frame(t: number) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (this.screen === 'run') {
      if (this.input.wasPressed('Escape', 'KeyP') && this.run.phase !== 'done') this.run.paused = !this.run.paused;
      if (this.run.paused && this.input.wasPressed('KeyQ')) {
        this.run.paused = false;
        this.run.phase = 'done';
      }
      this.acc += dt;
      while (this.acc >= STEP) {
        this.run.update(STEP, this.input, this.renderer.screenToWorldX);
        this.input.consume();
        this.acc -= STEP;
      }
      this.input.consume();
      for (const ev of this.run.events) play(ev);
      this.run.events.length = 0;
      if (this.run.edgePrompt !== this.edgeShown) {
        this.edgeShown = this.run.edgePrompt;
        this.root.className = this.edgeShown ? '' : 'hidden';
        this.root.innerHTML = this.edgeShown ? edgePromptHtml() : '';
      }
      if (this.run.phase === 'done') this.finishRun();
      this.renderer.draw(this.run, this.save);
    } else if (this.screen === 'results') {
      this.renderer.draw(this.run, this.save);
      this.input.consume();
    } else {
      this.run.time += dt;
      this.renderer.drawMenu(this.run, this.save);
      this.input.consume();
    }
    requestAnimationFrame((tt) => this.frame(tt));
  }

  // ───────────────────────── screens ─────────────────────────

  private startRun() {
    this.run = new Run(this.save, computeStats(this.save), this.save.settings.autoEndless ? 'endless' : 'ask');
    this.edgeShown = false;
    (document.activeElement as HTMLElement | null)?.blur?.();
    window.focus();
    this.input.consume(); // the key that started the flight must not count as the launch press
    this.screen = 'run';
    this.acc = 0;
    this.root.innerHTML = '';
    this.root.className = 'hidden';
  }

  private finishRun() {
    const r = this.run.result();
    this.result = r;
    this.resultAchs = applyRun(this.save, r);
    writeSave(this.save);
    this.pendingEntries = entriesFor(r, this.save.stats.runs);
    this.resultBoard = { ranks: null, needName: false };
    if (this.save.playerName) this.submitPending();
    else this.resultBoard.needName = this.pendingEntries.length > 0;
    this.edgeShown = false;
    this.screen = 'results';
    this.root.className = '';
    this.renderResults();
    this.resultAchs.forEach((a, i) =>
      setTimeout(() => {
        achievementToast(a);
        play('ach');
      }, 300 + i * 400),
    );
  }

  private renderResults() {
    if (this.result) this.root.innerHTML = resultsHtml(this.save, this.result, this.resultAchs, this.resultBoard);
  }

  private submitPending() {
    if (!this.save.playerName || !this.pendingEntries.length) return;
    this.resultBoard = { ranks: submit(this.save.playerName, this.pendingEntries), needName: false };
    void submitOnline(this.save.playerName, this.pendingEntries).then((ok) => {
      if (ok) this.ui.online.state = 'idle'; // refetch next time the tab opens
    });
    this.pendingEntries = [];
  }

  /** Name typed into a name field (hangar or results). */
  private setName() {
    const input = this.root.querySelector('input.name') as HTMLInputElement | null;
    const name = cleanName(input?.value ?? '');
    if (!name) {
      toast('<div><b>Bitte gib einen Namen ein</b></div>', '#ff6b6b');
      return;
    }
    this.save.playerName = name;
    writeSave(this.save);
    play('buy');
    if (this.screen === 'results') {
      this.submitPending();
      this.renderResults();
    } else {
      toast(`<div><small>RANGLISTE</small><b>Name: ${name.replace(/[&<>"]/g, '')}</b></div>`, '#2ecc71');
      this.renderHangar();
    }
  }

  /** Fetch the shared online boards, then redraw the leaderboard tab. */
  private loadOnline() {
    if (!onlineEnabled || this.ui.online.state === 'loading') return;
    this.ui.online.state = 'loading';
    Promise.all([fetchOnline('height'), fetchOnline('endless')])
      .then(([height, endless]) => (this.ui.online = { state: 'ok', boards: { height, endless } }))
      .catch(() => (this.ui.online = { state: 'error', boards: {} }))
      .finally(() => {
        if (this.screen === 'hangar' && this.ui.tab === 'board') this.renderHangar();
      });
  }

  private showHangar() {
    this.screen = 'hangar';
    this.run = this.menuRun();
    this.root.className = '';
    this.renderHangar();
  }

  private renderHangar() {
    const panel = this.root.querySelector('.panel');
    const scroll = panel ? panel.scrollTop : 0;
    this.root.innerHTML = hangarHtml(this.save, this.ui);
    const np = this.root.querySelector('.panel');
    if (np) np.scrollTop = scroll;
  }

  private announce(list: AchievementDef[]) {
    list.forEach((a, i) =>
      setTimeout(() => {
        achievementToast(a);
        play('ach');
      }, i * 400),
    );
  }

  /** After any hangar action: check achievements, save, redraw. */
  private commit() {
    this.announce(checkAchievements(this.save));
    writeSave(this.save);
    if (this.screen === 'hangar') this.renderHangar();
  }

  // ───────────────────────── input ─────────────────────────

  private onClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el || el instanceof HTMLInputElement) return;
    // a clicked button keeps the focus and would swallow the next Space as another click
    if (el instanceof HTMLButtonElement) el.blur();
    const act = el.dataset.act!;
    const arg = el.dataset.arg ?? '';
    const s = this.save;
    switch (act) {
      case 'launch':
        this.startRun();
        return;
      case 'hangar':
        this.showHangar();
        return;
      case 'endless':
        if (this.screen === 'run') this.run.chooseEndless();
        return;
      case 'land':
        if (this.screen === 'run') this.run.land();
        return;
      case 'setname':
        this.setName();
        return;
      case 'tab':
        this.ui.tab = arg as Tab;
        if (arg === 'board' && this.ui.online.state !== 'ok') this.loadOnline();
        this.renderHangar();
        return;
      case 'bscope':
        this.ui.boardScope = arg === 'local' ? 'local' : 'online';
        if (arg === 'online') this.loadOnline();
        this.renderHangar();
        return;
      case 'sel':
        this.ui.sel = arg;
        this.renderHangar();
        return;
      case 'tcat':
        this.ui.trophyCat = arg as UIState['trophyCat'];
        this.renderHangar();
        return;
      case 'buy':
        if (buyUpgrade(s, arg)) {
          play('buy');
          this.commit();
        } else play('nope');
        return;
      case 'rmode':
        if (arg === 'salvo' || arg === 'twin' || arg === 'long') {
          s.reserveMode = arg;
          play('buy');
          this.commit();
        }
        return;
      case 'pull': {
        const res = pull(s, arg === '10' ? 10 : 1);
        if (res) {
          this.ui.lastPull = res;
          play(res.some((p) => p.rarity === 'legendary') ? 'legendary' : 'pull');
          const best = res.find((p) => p.rarity === 'legendary') ?? res.find((p) => p.rarity === 'epic');
          if (best) pullToast(best);
          this.commit();
        }
        return;
      }
      case 'equip':
        if (!toggleEquip(s, arg)) toast('<div><b>Alle Slots belegt</b><small>Rüste zuerst ein anderes Modul ab.</small></div>', '#ff6b6b');
        this.commit();
        return;
      case 'crush':
        if (crush(s)) {
          play('buy');
          this.commit();
        }
        return;
      case 'skin':
        s.skin = arg;
        this.commit();
        return;
      case 'trail':
        s.trail = arg;
        this.commit();
        return;
      case 'moon':
        this.moonClicks++;
        if (this.moonClicks >= 7 && !s.flags['moonclick']) {
          s.flags['moonclick'] = true;
          this.commit();
        }
        return;
      case 'export':
        window.prompt('Dein Spielstand (kopieren und sicher aufbewahren):', exportSave(s));
        return;
      case 'import': {
        const code = window.prompt('Spielstand-Code einfügen:');
        if (!code) return;
        const loaded = importSave(code);
        if (loaded) {
          this.save = loaded;
          migrateSave(this.save);
          toast('<div><b>Spielstand geladen</b></div>', '#2ecc71');
          this.showHangar();
        } else toast('<div><b>Ungültiger Code</b></div>', '#ff6b6b');
        return;
      }
      case 'wipe':
        if (window.confirm('Wirklich ALLES löschen? Das kann nicht rückgängig gemacht werden.')) {
          this.save = wipeSave();
          this.ui.lastPull = null;
          this.showHangar();
        }
        return;
    }
  }

  private onChange(e: Event) {
    const el = e.target as HTMLInputElement;
    if (el.dataset.act === 'shake') this.save.settings.shake = el.checked;
    if (el.dataset.act === 'autoendless') this.save.settings.autoEndless = el.checked;
    if (el.dataset.act === 'sound') {
      this.save.settings.sound = el.checked;
      setSound(el.checked);
    }
    writeSave(this.save);
  }

  private onKey(e: KeyboardEvent) {
    const tgt = e.target as HTMLElement | null;
    if (tgt?.tagName === 'INPUT') {
      if (e.code === 'Enter' && (tgt as HTMLInputElement).dataset.act === 'name') this.setName();
      if (e.code === 'Escape') tgt.blur();
      return;
    }
    if (this.screen === 'hangar') {
      this.konami.push(e.code);
      if (this.konami.length > KONAMI.length) this.konami.shift();
      if (this.konami.join() === KONAMI.join() && !this.save.flags['konami']) {
        this.save.flags['konami'] = true;
        this.save.skins['retro'] = true;
        toast(`${icon('star', 2)}<div><small>GEHEIMCODE!</small><b>8-Bit-Lackierung + Modul-Slot</b></div>`, '#6fd36f');
        this.commit();
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this.startRun();
      }
    } else if (this.screen === 'results' && !e.repeat) {
      if (e.code === 'Space' || e.code === 'KeyR') {
        e.preventDefault();
        this.startRun();
      } else if (e.code === 'Enter' || e.code === 'Escape') this.showHangar();
    }
  }
}

const game = new Game();
// debugging aid in dev builds only
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
