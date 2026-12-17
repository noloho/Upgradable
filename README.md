# Upgradable

Ein Upgrade-Raketenspiel im Browser: Starte vom Boden, kämpfe dich durch 10 Himmelsschichten bis zum „Rand der Karte“,
verdiene Credits und rüste dein Schiff auf. Easy to learn, hard to master.

```
npm install
npm run dev        # Spiel unter http://localhost:5173
npm run build      # Produktions-Build nach dist/
npm run sim        # Balance-Simulation: node tools/sim.mjs <Flüge> <Skill 0..1>
```

## Steuerung
| Taste | Aktion |
|---|---|
| Leertaste / Klick (beim Start) | Zünden – die Nadel pendelt, bis du drückst. Im grünen Feld = **Perfekter Start**. Hindernisse bewegen sich schon vorher in ihren festen Mustern – time deinen Start! |
| A / D, ← / →, Maus halten | Lenken |
| S / ↓ | Schub aus (Treibstoff sparen, z. B. für dünnere Luft) |
| Leertaste / Shift (halten) | Nitro – eigener Tank, unabhängig vom Treibstoff (Upgrade) |
| W / ↑ | Reserverakete zünden – eigener Tank, aufteilbar als Salve (4×), Doppel (2×) oder Dauerbrenner (1×) |
| E | Schockwelle – räumt die Umgebung frei (Upgrade) |
| F | Waffen an/aus |
| P / Esc | Pause (Q = Flug abbrechen) |

## Systeme
- **Physik:** Schub vs. Schwerkraft vs. Luftwiderstand. Die Luft wird nach oben dünner, dadurch wird das Schiff schneller.
  Höhe ≈ Geschwindigkeit × Brenndauer, also bringen Upgrades abnehmende Erträge.
- **24 Upgrades** in 4 Kategorien (Antrieb, Hülle, Waffen, Technik), ~280 Stufen, teils hinter Schichten/Upgrades gesperrt,
  plus 1 geheimes Upgrade.
- **Waffen feuern automatisch** (Zielhilfe, Lenkraketen, Laser) – Skill heißt Positionieren, Ausweichen, Einsammeln, Timing.
- **10 Schichten** mit eigener Physik, eigenen Gegnern und Belohnungen; die letzten zwei sind geheim.
- **93 Erfolge** (Bronze → Platin) mit Belohnungen, davon 13 versteckte. Sie werden als Medaillen im Trophäenraum angezeigt.
- **Speedrun-Splits** im Statistik-Tab: auf welchem Start jede Schicht zuerst erreicht wurde (gezählt in Starts, nicht in Zeit).
- **10 Artefakte** (seltene Sammelobjekte pro Schicht) mit kleinen Dauerboni. Alle zusammen schalten etwas frei …
- **Gacha:** Kosmo-Kapseln für Sternenstaub ✦ → Module (max. +10% pro Wert, gedeckelt) und Lackierungen/Abgasstrahlen.
  Pity-System (Episch ≤ 20, Legendär ≤ 80). Die **Schrottpresse** wandelt Credits in ✦ zu steigendem Preis (Grind-Ventil).
- **Endlos-Modus:** Am Rand der Karte fragt das Spiel: landen oder endlos weiter? Endlos gibt einen vollen Tank,
  danach wird jeder Sektor (1.500 u) härter (mehr Gegner, mehr HP und Schaden, mehr Beute).
- **Rangliste:** Tab „Rangliste“ mit Namenseingabe. Höchster Flug (bis zum Rand, Gleichstand → weniger Starts),
  Endlos (Strecke hinter dem Rand), Speedrun (wenigste Starts bis zum Rand) und Sammler (Spielfortschritt in %).
- **Spielserver (gegen Cheats):** Spielstände liegen auf dem Server (Supabase Edge Function). Jeder Flug wird dort mit
  demselben Seed und den aufgezeichneten Eingaben nachgespielt; nur das Ergebnis des Servers zählt.
  Spielstand mitnehmen per Übertragungscode. Einrichtung: `docs/server.md`.
- **Geheimnisse:** u. a. ein Code im Hangar, der Mond, ein Geisterschiff, 1337 m …

## Code
- `src/data/` – alle Spielwerte (Schichten, Upgrades, Erfolge, Artefakte, Module). **Balancing passiert hier.**
- `src/run/` – Flugsimulation (`run.ts`), Gegner, Eingabe, Pixel-Renderer (`render.ts`, Low-Res-Canvas, 1 px = 3 Einheiten).
- `src/gfx/` – Pixelart-Werkzeug: Palette & Sprite-Raster (`pixel.ts`), alle Sprites & Icons (`sprites.ts`), eigene 5×7-Bitmapschrift (`font.ts`).
- `docs/sprites.md` – Spezifikation & Prompts, um die Code-Sprites später durch echte Pixelart zu ersetzen.
- `src/progress.ts` – Regeln, die den Spielstand ändern (Belohnungen, Shop, Gacha, Erfolge).
- `src/ui.ts` – Hangar & Ergebnis-Screen (DOM-Overlay), `src/sfx.ts` – prozedurale Sounds.
- `src/rules.ts` – alle Hangar-Aktionen (Kaufen, Kapseln, …) als eine Funktion, die Browser und Server gemeinsam nutzen.
- `src/run/replay.ts` – Aufzeichnen und Nachspielen von Flügen; `src/dmath.ts` – reproduzierbare Mathematik und Zufall.
- `server/` – Spielserver (Edge Function), gebaut nach `supabase/functions/game/index.ts` mit `npm run build:server`.
- `tools/` – Headless-Balance-Simulation mit Bot, Server-Test (`npm run test:server`).
