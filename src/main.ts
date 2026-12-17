import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/700.css';
import '@fontsource/silkscreen/400.css';
import { loadSave, writeSave, wipeSave, exportSave, importSave, normalizeSave, newSave, type SaveData } from './save';
import { computeStats } from './stats';
import { Run } from './run/run';
import { Renderer } from './run/render';
import { Input } from './run/input';
import { Recorder, applyEvents, STEP, EV_ABORT, EV_ENDLESS, EV_LAND } from './run/replay';
import type { RunResult } from './run/types';
import type { AchievementDef } from './data/achievements';
import { applyRun, checkAchievements, migrateSave } from './progress';
import { applyAction, cleanName, type Action } from './rules';
import { play, setSound } from './sfx';
import { hangarHtml, resultsHtml, edgePromptHtml, achievementToast, pullToast, toast, type UIState, type Tab, type ResultBoard } from './ui';
import { entriesFor, fetchOnline, onlineEnabled, submit, type BoardEntry, type BoardId } from './leaderboard';
import { ServerLink, serverEnabled, type Reply, type Ticket } from './server';
import { icon } from './gfx/sprites';

type Screen = 'hangar' | 'run' | 'results';

const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];

const ERRORS: Record<string, string> = {
  offline: 'Keine Verbindung zum Server.',
  name_taken: 'Diesen Namen hat schon jemand.',
  bad_name: 'Ungültiger Name.',
  unknown_player: 'Diesen Code kennt der Server nicht.',
  rate_limited: 'Zu viele Anfragen, bitte kurz warten.',
  bad_ticket: 'Der Flug konnte nicht zugeordnet werden.',
  bad_flight: 'Der Flug ließ sich auf dem Server nicht nachspielen.',
  too_fast: 'Der Flug war schneller als die echte Zeit.',
};
const errorText = (e: string) => ERRORS[e] ?? 'Serverfehler.';
const OFFLINE_STATUS = 'Offline – Fortschritt wird gerade nicht gespeichert.';

class Game {
  /** With a server: online play, the save is the server's. Without (no Supabase configured): local save. */
  server = serverEnabled ? new ServerLink() : null;
  save: SaveData = this.server ? (this.server.cached() ?? newSave()) : loadSave();
  /** Server mode: the server has answered (until then the cached save is only shown). */
  connected = false;
  renderer = new Renderer(document.getElementById('game') as HTMLCanvasElement);
  input = new Input();
  root = document.getElementById('ui') as HTMLDivElement;
  screen: Screen = 'hangar';
  run: Run;
  ui: UIState = {
    tab: 'shop', sel: 'engine', trophyCat: 'all', lastPull: null, boardScope: 'online',
    online: { state: 'idle', boards: {} }, status: '', serverMode: serverEnabled,
  };
  result: RunResult | null = null;
  resultAchs: AchievementDef[] = [];
  resultBoard: ResultBoard = { ranks: null, needName: false };
  /** Local leaderboard entries of the last flight, waiting for a name. */
  private pendingEntries: Array<[BoardId, Omit<BoardEntry, 'name'>]> = [];
  private recorder = new Recorder();
  /** Ticket of the flight in progress (server mode); null = the flight does not count. */
  private flightTicket: Ticket | null = null;
  private edgeShown = false;
  private acc = 0;
  private last = performance.now();
  private konami: string[] = [];
  private moonClicks = 0;

  constructor() {
    if (this.server) {
      // sound/shake/… are kept in this browser
      this.save.settings = loadSave().settings;
    }
    migrateSave(this.save);
    setSound(this.save.settings.sound);
    this.run = this.menuRun();
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('change', (e) => this.onChange(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
    if (this.server) this.connect();
    else this.announce(checkAchievements(this.save)); // achievements that might already be satisfied (e.g. after an update)
    this.showHangar();
    requestAnimationFrame((t) => this.frame(t));
  }

  private menuRun(): Run {
    return new Run(this.save, computeStats(this.save));
  }

  // ───────────────────────── server ─────────────────────────

  private connect() {
    this.ui.status = 'Verbinde mit dem Server …';
    void this.server!.connect().then((r) => {
      if (r.error) {
        this.ui.status = OFFLINE_STATUS;
        if (this.screen === 'hangar') this.renderHangar();
        return;
      }
      this.connected = true;
      this.ui.status = '';
      this.adopt(r);
    });
  }

  /** Take over the save the server sent. Local-only settings (sound, …) stay as they are. */
  private adopt(r: Reply) {
    if (!r.save) return;
    const settings = this.save.settings;
    this.save = normalizeSave(r.save);
    this.save.settings = settings;
    this.save.playerName = r.name ?? '';
    migrateSave(this.save);
    if (this.screen === 'hangar') {
      this.run = this.menuRun();
      this.renderHangar();
    }
  }

  /** Server answer to an action that was already applied here: adopt it once nothing else is pending. */
  private settle(r: Reply) {
    if (r.error) {
      toast(`<div><b>${errorText(r.error)}</b></div>`, '#ff6b6b');
      if (r.error === 'offline') this.ui.status = OFFLINE_STATUS;
    } else if (r.ok === false) toast('<div><b>Der Server hat das abgelehnt.</b></div>', '#ff6b6b');
    if (!this.server!.busy) this.adopt(r);
  }

  // ───────────────────────── loop ─────────────────────────

  private frame(t: number) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (this.screen === 'run') {
      if (this.input.wasPressed('Escape', 'KeyP') && this.run.phase !== 'done') this.run.paused = !this.run.paused;
      if (this.run.paused && this.input.wasPressed('KeyQ')) {
        // quitting is recorded like any other input, so the server replays it at the same moment
        this.run.paused = false;
        this.recorder.event(EV_ABORT);
        const { events } = this.recorder.next(this.input, 0);
        applyEvents(this.run, events);
      }
      this.acc += dt;
      while (this.acc >= STEP) {
        if (!this.run.paused && this.run.phase !== 'done') {
          const { input, events } = this.recorder.next(this.input, this.renderer.screenToWorldX(this.input.pointerX));
          if (applyEvents(this.run, events)) this.run.update(STEP, input);
        }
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
    const edgeChoice = this.save.settings.autoEndless ? 'endless' : 'ask';
    let seed: string | undefined;
    if (this.server) {
      this.flightTicket = this.connected ? this.server.takeTicket() : null;
      seed = this.flightTicket?.seed;
      if (!this.flightTicket) toast('<div><small>OFFLINE</small><b>Dieser Flug zählt nicht.</b></div>', '#ff6b6b');
    }
    this.run = new Run(this.save, computeStats(this.save), edgeChoice, seed);
    this.recorder = new Recorder();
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
    // shown right away; with a server, its own replay of the flight replaces this a moment later
    this.resultAchs = applyRun(this.save, r);
    if (!this.server) writeSave(this.save);
    this.pendingEntries = entriesFor(r, this.save.stats.runs);
    this.resultBoard = { ranks: null, needName: false };
    if (this.save.playerName) this.submitPending();
    else this.resultBoard.needName = this.pendingEntries.length > 0;
    if (this.server) this.confirmFlight();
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

  /** Send the recorded flight to the server, which replays it and books the result. */
  private confirmFlight() {
    const server = this.server!;
    const ticket = this.flightTicket;
    this.flightTicket = null;
    if (!ticket) {
      // the flight did not count: go back to what the server has
      if (this.connected) void server.connect().then((x) => this.adopt(x));
      else this.connect();
      return;
    }
    void server.finish(ticket, this.recorder.steps, this.run.edgeChoice).then((rep) => {
      if (rep.error) {
        toast(`<div><small>FLUG NICHT GEWERTET</small><b>${errorText(rep.error)}</b></div>`, '#ff6b6b');
        if (rep.error === 'offline') this.ui.status = OFFLINE_STATUS;
        void server.connect().then((x) => {
          if (!x.error) {
            this.connected = true;
            this.ui.status = '';
          }
          this.adopt(x);
        });
        return;
      }
      this.ui.online.state = 'idle'; // refetch the boards next time
      if (!server.busy) this.adopt(rep);
    });
  }

  private renderResults() {
    if (this.result) this.root.innerHTML = resultsHtml(this.save, this.result, this.resultAchs, this.resultBoard);
  }

  /** Local (this browser) leaderboard. Online boards are written by the server. */
  private submitPending() {
    if (!this.save.playerName || !this.pendingEntries.length) return;
    this.resultBoard = { ranks: submit(this.save.playerName, this.pendingEntries), needName: false };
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
    const done = () => {
      this.save.playerName = name;
      play('buy');
      if (this.screen === 'results') {
        this.submitPending();
        this.renderResults();
      } else {
        toast(`<div><small>RANGLISTE</small><b>Name: ${name.replace(/[&<>"]/g, '')}</b></div>`, '#2ecc71');
        this.renderHangar();
      }
    };
    if (!this.server) {
      this.save.playerName = name;
      writeSave(this.save);
      done();
      return;
    }
    void this.server.setName(name).then((r) => {
      if (r.error) {
        toast(`<div><b>${errorText(r.error)}</b></div>`, '#ff6b6b');
        return;
      }
      this.ui.online.state = 'idle';
      if (!this.server!.busy) this.adopt(r);
      done();
    });
  }

  /** Fetch the shared online boards, then redraw the leaderboard tab. */
  private loadOnline() {
    if (!onlineEnabled || this.ui.online.state === 'loading') return;
    this.ui.online.state = 'loading';
    Promise.all([fetchOnline('height'), fetchOnline('endless'), fetchOnline('edge'), fetchOnline('completion')])
      .then(([height, endless, edge, completion]) => (this.ui.online = { state: 'ok', boards: { height, endless, edge, completion } }))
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

  /**
   * A hangar action: applied here at once, and with a server also sent there (its answer counts).
   * Capsules wait for the server, because the server rolls the dice.
   */
  private act(a: Action, onOk?: () => void): boolean {
    if (this.server && !this.connected) {
      toast(`<div><b>${errorText('offline')}</b></div>`, '#ff6b6b');
      return false;
    }
    if (this.server && a.type === 'pull') {
      void this.server.act(a).then((r) => {
        if (r.pulls?.length) this.showPulls(r.pulls);
        this.settle(r);
      });
      return true;
    }
    const res = applyAction(this.save, a);
    if (!res.ok) return false;
    if (res.pulls) this.showPulls(res.pulls);
    onOk?.();
    this.announce(res.achievements);
    if (this.server) void this.server.act(a).then((r) => this.settle(r));
    else writeSave(this.save);
    if (this.screen === 'hangar') this.renderHangar();
    return true;
  }

  private showPulls(res: NonNullable<UIState['lastPull']>) {
    this.ui.lastPull = res;
    play(res.some((p) => p.rarity === 'legendary') ? 'legendary' : 'pull');
    const best = res.find((p) => p.rarity === 'legendary') ?? res.find((p) => p.rarity === 'epic');
    if (best) pullToast(best);
  }

  // ───────────────────────── save transfer ─────────────────────────

  private exportCode() {
    if (!this.server) {
      window.prompt('Dein Spielstand (kopieren und sicher aufbewahren):', exportSave(this.save));
      return;
    }
    const code = this.server.key;
    if (!code) return void toast(`<div><b>${errorText('offline')}</b></div>`, '#ff6b6b');
    window.prompt('Dein Übertragungscode. Wer ihn hat, spielt mit deinem Spielstand – geheim halten!', code);
  }

  private downloadCode() {
    const code = this.server ? this.server.key : exportSave(this.save);
    if (!code) return;
    const text = this.server
      ? `Upgradable – Übertragungscode\n\n${code}\n\nIm Spiel unter Statistik → Spielstand → Importieren eingeben.\nGeheim halten: Wer den Code hat, spielt mit deinem Spielstand.\n`
      : code;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = 'upgradable-spielstand.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  private importCode() {
    const raw = window.prompt(this.server ? 'Übertragungscode eingeben:' : 'Spielstand-Code einfügen:');
    if (!raw) return;
    if (!this.server) {
      const loaded = importSave(raw.trim());
      if (loaded) {
        this.save = loaded;
        migrateSave(this.save);
        toast('<div><b>Spielstand geladen</b></div>', '#2ecc71');
        this.showHangar();
      } else toast('<div><b>Ungültiger Code</b></div>', '#ff6b6b');
      return;
    }
    // the whole download file may be pasted: take the word that looks like a code
    const code = raw.split(/\s+/).find((w) => /^[A-Za-z0-9_-]{20,}$/.test(w)) ?? raw.trim();
    void this.server.switchTo(code).then((r) => {
      if (r.error) return void toast(`<div><b>${errorText(r.error)}</b></div>`, '#ff6b6b');
      this.connected = true;
      this.ui.status = '';
      this.ui.lastPull = null;
      this.ui.online.state = 'idle';
      this.adopt(r);
      toast('<div><b>Spielstand geladen</b></div>', '#2ecc71');
      this.showHangar();
    });
  }

  // ───────────────────────── input ─────────────────────────

  private onClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el || el instanceof HTMLInputElement) return;
    // a clicked button keeps the focus and would swallow the next Space as another click
    if (el instanceof HTMLButtonElement) el.blur();
    const act = el.dataset.act!;
    const arg = el.dataset.arg ?? '';
    switch (act) {
      case 'launch':
        this.startRun();
        return;
      case 'hangar':
        this.showHangar();
        return;
      case 'endless':
        if (this.screen === 'run') this.recorder.event(EV_ENDLESS);
        return;
      case 'land':
        if (this.screen === 'run') this.recorder.event(EV_LAND);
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
        if (this.act({ type: 'buy', id: arg })) play('buy');
        else play('nope');
        return;
      case 'rmode':
        this.act({ type: 'rmode', mode: arg }, () => play('buy'));
        return;
      case 'pull':
        this.act({ type: 'pull', n: arg === '10' ? 10 : 1 });
        return;
      case 'equip':
        if (!this.act({ type: 'equip', id: arg }) && (!this.server || this.connected))
          toast('<div><b>Alle Slots belegt</b><small>Rüste zuerst ein anderes Modul ab.</small></div>', '#ff6b6b');
        return;
      case 'crush':
        this.act({ type: 'crush' }, () => play('buy'));
        return;
      case 'skin':
        this.act({ type: 'skin', id: arg });
        return;
      case 'trail':
        this.act({ type: 'trail', id: arg });
        return;
      case 'moon':
        this.moonClicks++;
        if (this.moonClicks >= 7 && !this.save.flags['moonclick']) this.act({ type: 'moon' });
        return;
      case 'export':
        this.exportCode();
        return;
      case 'download':
        this.downloadCode();
        return;
      case 'import':
        this.importCode();
        return;
      case 'wipe':
        if (!window.confirm('Wirklich ALLES löschen? Das kann nicht rückgängig gemacht werden.')) return;
        this.ui.lastPull = null;
        if (this.server) {
          if (!this.connected) return void toast(`<div><b>${errorText('offline')}</b></div>`, '#ff6b6b');
          void this.server.act({ type: 'wipe' }).then((r) => this.settle(r));
        } else {
          this.save = wipeSave();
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
    // settings always live in this browser; in server mode the rest of this local copy is not used
    if (this.server) {
      const local = loadSave();
      local.settings = this.save.settings;
      writeSave(local);
    } else writeSave(this.save);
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
        if (this.act({ type: 'konami' }))
          toast(`${icon('star', 2)}<div><small>GEHEIMCODE!</small><b>8-Bit-Lackierung + Modul-Slot</b></div>`, '#6fd36f');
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
