# Sprites & Design – Spezifikation und Prompts

Alle Grafiken im Spiel sind im Moment **im Code gezeichnete Pixelart** (`src/gfx/sprites.ts`, Raster aus Zeichen → Palettenfarben).
Das ist spielbar und stilistisch einheitlich, aber bewusst schlicht. Dieses Dokument beschreibt, wie echte Sprites
aussehen müssen, damit sie 1:1 eingebaut werden können, und enthält fertige Prompts.

## Womit erstellen?

Claude (hier im Code-Tab) kann **keine Rasterbilder erzeugen** – auch nicht in einem anderen Modus. Für Pixelart empfehle ich:

| Werkzeug | Wofür | Hinweis |
|---|---|---|
| **PixelLab** (pixellab.ai, Web oder Aseprite-Plugin) | Einzelsprites, Animationen, Rotationen, Stil-Referenz | Kann Größe, Palette und Outline vorgeben – am besten geeignet |
| **Retro Diffusion** (Aseprite-Plugin oder Web) | Einzelsprites, Icons, Hintergründe | Gute Palettentreue, „pixel art“-Modelle |
| **Aseprite** / **LibreSprite** | Nacharbeit: Palette erzwingen, Outline säubern, Frames ausrichten | Pflicht nach jeder KI-Generierung |
| Pixel-Artist (z. B. über itch.io / Fiverr) | Konsistentes Gesamtpaket | Dieses Dokument ist direkt als Briefing nutzbar |

Arbeitsweise: zuerst **das Schiff** generieren und als Stil-Referenz („style reference“) für alle weiteren Sprites benutzen.
Danach jede Datei in Aseprite auf die Palette unten reduzieren (Sprite → Color Mode → Indexed mit dieser Palette).

## Technische Regeln (gelten für alles)

- **Maßstab:** 1 Spielpixel = 3 Welteinheiten; das Bild wird mit ganzzahligem Faktor (meist 2–3×) hochskaliert. Sprites also **in Originalgröße** liefern, nicht hochskaliert.
- **Format:** PNG, transparenter Hintergrund, keine Halbtransparenz (Alpha nur 0 oder 255), kein Anti-Aliasing.
- **Outline:** 1 px, Farbe `#14121c`, außen umlaufend (auch an Ecken nur orthogonal, keine Diagonal-Füllung nötig).
- **Licht:** von **oben links**. Hellste Kante oben links, Schatten unten rechts.
- **Ausrichtung:** Schiff zeigt **nach oben**. Flugzeuge/Jets zeigen **nach rechts** (werden im Code gespiegelt).
- **Animationen:** Frames nebeneinander in einem Streifen (gleiche Breite), 8 fps.
- **Dateiname:** `<schlüssel>.png` bzw. `<schlüssel>_strip.png` (Schlüssel siehe Tabellen).

### Palette (23 Farben)

| Zeichen | Hex | Verwendung |
|---|---|---|
| K | `#14121c` | Outline, tiefster Schatten |
| k | `#2b2838` | Dunkles Metall |
| g | `#565466` | Metall Schatten |
| G | `#8f8ca0` | Metall |
| w | `#c2bfd0` | Metall hell |
| W | `#eeecf4` | Glanzlicht / Weiß |
| R | `#c23a3a` | Rot dunkel |
| r | `#ff6a4d` | Rot hell |
| O | `#ff9a3c` | Orange |
| Y | `#ffd54a` | Gold / Gelb |
| y | `#fff2a8` | Gelb hell |
| d | `#b07a2e` | Gold dunkel |
| D | `#6b4a32` | Braun |
| S | `#e3c08a` | Sand / Pergament |
| B | `#2c4f9e` | Blau dunkel |
| b | `#4f8ee8` | Blau |
| c | `#8fd8ff` | Cyan / Glas |
| N | `#1b2a52` | Nachtblau |
| V | `#6b3fa0` | Violett dunkel |
| v | `#b07ae6` | Violett |
| P | `#ff7ad9` | Pink |
| E | `#2f8f4e` | Grün dunkel |
| e | `#6fd36f` | Grün |

Schiffs-Lackierungen werden per **Palettentausch** gefärbt. Das Schiff deshalb mit diesen **Platzhalterfarben** liefern
(sie werden pro Lackierung ersetzt): Rumpf `#ff00ff`, Rumpf-Schatten `#b000b0`, Akzent `#00ff00`, Akzent-Schatten `#00a000`,
Fenster `#00ffff`, Fenster-Glanz `#a0ffff`. Alles andere aus der Palette oben.

## Was gebraucht wird

### 1. Spieler (höchste Priorität)

| Schlüssel | Größe (px, ohne Outline) | Frames | Beschreibung |
|---|---|---|---|
| `ship` | 11 × 14 | 3 (links geneigt, gerade, rechts geneigt) | Kleine Retro-Rakete mit Bullauge, zwei Finnen, Düse |
| `booster` | 3 × 8 | 1 | Seitlicher Feststoff-Booster (wird links/rechts angedockt) |
| `wingman` | 9 × 7 | 2 | Kleine Begleitdrohne mit zwei Rotoren |

### 2. Gegner

| Schlüssel | Größe | Frames | Beschreibung |
|---|---|---|---|
| `bird` | 15 × 8 | 2 (Flügel hoch/runter) | Kleiner Vogelschwarm aus 3 Silhouetten |
| `balloon` | 9 × 13 | 1 | Partyballon mit Schnur und Körbchen (Ballonfarbe in Platzhalter `#ff00ff`/`#b000b0`) |
| `weather` | 9 × 13 | 1 | Weißer Wetterballon mit orangem Messkasten |
| `drone` | 11 × 6 | 2 (Rotoren) | Graue Quadcopter-Drohne, blinkendes Licht |
| `drone2` | 11 × 6 | 2 | Rote Kampfdrohne |
| `plane` | 15 × 6 | 2 (Propeller) | Gelb-roter Doppeldecker, Seitenansicht, nach rechts |
| `jet` | 18 × 6 | 1 | Grauer Düsenjet, Seitenansicht, nach rechts |
| `mine` | 9 × 9 | 2 (Licht an/aus) | Stachel-Raummine |
| `satellite` | 17 × 5 | 1 | Satellit mit zwei blauen Solarpaneelen, goldener Körper |
| `station` | 39 × 19 | 1 | Raumstation (Boss): Ring, Nabe, große Solarflügel |
| `meteor` | 11 × 11 | 4 (Rotation) | Glühender Meteor (Schweif zeichnet der Code) |
| `asteroid` | 15 × 15 | 4 | Brauner Asteroid mit Kratern |
| `bigrock` | 35 × 35 | 4 | Riesenfels (Boss) |
| `junk` | 9 × 9 | 4 | Weltraumschrott, verbogene Platte mit Schraube |
| `voidling` | 15 × 15 | 2 | Violettes Blob-Wesen mit einem Auge |
| `eye` | 33 × 33 | 2 | „Das Auge“ (Boss): pulsierender Fleischklumpen mit großem Auge (Iris zeichnet der Code) |
| `ghost` | 11 × 14 | 1 | Geisterschiff: das Spielerschiff, blassblau, durchscheinend wirkend |

### 3. Pickups & Effekte

| Schlüssel | Größe | Frames | Beschreibung |
|---|---|---|---|
| `scrap` | 4 × 4 | 2 (Münze dreht) | Goldenes Schrottstück / Münze |
| `fuel` | 6 × 8 | 1 | Grüner Kanister |
| `nitro` | 6 × 9 | 1 | Blaue Nitro-Flasche |
| `repair` | 7 × 7 | 1 | Weißer Kasten mit rotem Kreuz |
| `dust` | 7 × 7 | 2 | Violetter Sternenstaub-Funke |
| `ring` | 27 × 7 | 2 | Boost-Ring (flache Ellipse, cyan) |

### 4. Artefakte (je 9 × 9, 1 Frame)

`feather` Goldene Feder · `kite` Verlorener Drachen · `probe` Wettersonde · `meteorite` Gefrorener Meteorit (glüht innen) ·
`plaque` Goldene Plakette mit Gravur · `glove` Astronautenhandschuh · `moonrock` Mondgestein · `crystal` Singender Kristall ·
`signal` Antenne mit Funkwellen · `map` Schatzkarte mit rotem X

### 5. UI-Icons (je max. 12 × 12, 1 Frame)

Upgrades: `flame` Triebwerk · `fuel` Tank · `injector` Einspritzdüse · `booster` Booster · `nitro` Nitro-Flasche · `nitrotank` Doppel-Flasche ·
`reserve` Mini-Rakete mit Plus · `stage` Zweistufen-Rakete · `quantum` Atom · `armor` Panzerplatte mit Nieten · `wing` Flügelprofil ·
`plates` gestapelte Platten · `shield` Wappenschild · `spike` Rammsporn · `spring` Sprungfeder · `bullet` Patrone · `bolt` Blitz ·
`barrels` drei Läufe · `crosshair` Fadenkreuz · `shock` Druckwellen-Ringe · `missile` Rakete · `drone` Drohne · `laser` Strahlenemitter ·
`tower` Startturm · `thruster` Doppelpfeil · `magnet` Hufeisenmagnet · `coins` Münzstapel · `chain` Kette · `scoop` Trichter · `radar` Radarschirm · `clover` Kleeblatt

Oberfläche: `credit` Münze mit C · `dust` Sternenstaub · `wrench` Schraubenschlüssel · `capsule` Gacha-Kapsel · `brush` Pinsel ·
`trophy` Pokal · `bars` Balkendiagramm · `lock` Schloss · `check` Haken · `skull` Totenkopf · `flag` Zielflagge · `star` Stern · `question` Fragezeichen

Medaillen: Band + Scheibe, **13 × 17**, Scheibe in Platzhalterfarbe `#ff00ff` (wird zu Bronze/Silber/Gold/Platin getauscht),
in der Mitte ein 5 × 5-Symbol je Kategorie: Höhe (Pfeil hoch), Kampf (gekreuzt), Wirtschaft (Münze/S), Sammeln (Edelstein), Können (Stern), Geheim (?).

### 6. Hintergründe (optional, später)

Wolken (3 Varianten, 20–44 px breit, 2 Weißtöne), Hügel-Streifen (kachelbar, 256 × 32), Startrampe mit Turm (48 × 40),
Mond (Kugel, 32 px, für den Code wird er skaliert gerastert), Erde-Horizont (kachelbarer Streifen 256 × 24).
Der Himmel bleibt prozedural (gebänderter Verlauf mit Bayer-Dithering) – dafür braucht es nichts.

## Prompts

Für PixelLab / Retro Diffusion. Immer dazu einstellen: **Größe exakt wie in der Tabelle**, *Outline: single color black outline*,
*Shading: basic / medium*, *Detail: low/medium*, *View: side* (Gegner) bzw. *top-down/front* (Schiff), Palette als Bild hochladen (die Tabelle oben).

**Stil-Basis (an jeden Prompt anhängen):**
```
pixel art, 16-bit retro arcade style, clean 1px dark outline (#14121c), limited palette, light from top-left,
flat colors with one shade step, no anti-aliasing, no gradients, transparent background, game sprite, crisp
```

**Schiff (Stil-Referenz für alles Weitere):**
```
tiny cute retro rocket ship pointing straight up, 11x14 pixels, round porthole window near the top, two small fins at the bottom,
pointed nose cone in accent color, metal nozzle, magenta body (#ff00ff) with darker magenta shading (#b000b0), green accent (#00ff00),
cyan window (#00ffff) — placeholder colors for palette swap. Three frames: leaning left, upright, leaning right.
```

**Gegner – Himmel (Beispiel, Rest analog aus der Tabelle):**
```
small yellow and red biplane, side view facing right, 15x6 pixels, two animation frames with spinning propeller,
cartoony, readable at tiny size
```
```
flock of three tiny black birds in a loose V, 15x8 pixels, two frames: wings up and wings down
```
```
grey quadcopter drone seen from the front, 11x6 pixels, four rotors on arms, small blinking green light, two frames for rotor blur
```

**Gegner – Weltraum:**
```
space station boss, 39x19 pixels, central round hub with red core light, outer ring, two large blue solar panel wings with grid lines,
seen from the front, symmetrical, metallic grey and blue
```
```
brown rocky asteroid with craters, 15x15 pixels, lumpy silhouette, light from top-left, 4 frames rotating 90 degrees each
```
```
cute but creepy purple void blob creature with one big eye, 15x15 pixels, wobbly outline, two frames of pulsing
```
```
giant fleshy dark purple eyeball boss, 33x33 pixels, lumpy organic edge, large white eye in the middle, leave the iris area empty white
```

**Pickups:**
```
small green fuel jerrycan, 6x8 pixels, white highlight stripe, game pickup icon
```
```
blue nitro bottle with cyan highlight, 6x9 pixels, small grey valve on top, game pickup icon
```
```
tiny purple sparkle star, 7x7 pixels, pink core, two frames twinkling
```

**Artefakte (Beispiel):**
```
golden feather collectible, 9x9 pixels, diagonal, shiny highlight, treasure item icon
```
```
old treasure map scroll with a red X, 9x7 pixels, sand colored parchment, brown ink path
```

**UI-Icons (Sammel-Prompt, ein Icon pro Durchlauf):**
```
game UI icon, 12x12 pixels, <MOTIV>, bold readable silhouette, centered, 1px dark outline, 2-3 colors from the palette
```
Motive: „rocket engine flame“, „green fuel can“, „blue nitro bottle“, „metal armor plate with rivets“, „heater shield“, „lightning bolt“,
„three gun barrels“, „red crosshair“, „concentric shockwave rings“, „homing missile“, „horseshoe magnet“, „stack of gold coins“,
„chain links“, „radar screen with sweep“, „four leaf clover“, „gold coin with letter C“, „wrench“, „gacha capsule red and white“,
„paint brush“, „gold trophy cup“, „bar chart“, „padlock“, „green check mark“, „skull“, „red flag“ …

**Medaille:**
```
achievement medal, 13x17 pixels, short ribbon on top in red and blue stripes, round medal disc in magenta placeholder color (#ff00ff)
with darker rim, leave a 5x5 empty center for a symbol
```

## Nach der Generierung (Checkliste)

1. In Aseprite öffnen, auf **exakte Größe** zuschneiden (Canvas Size), nicht skalieren.
2. *Sprite → Color Mode → Indexed* mit der Palette oben; Streupixel entfernen.
3. Outline prüfen: geschlossen, 1 px, `#14121c`.
4. Halbtransparente Pixel entfernen (Alpha 0 oder 255).
5. Animationen als horizontaler Streifen exportieren.
6. Dateien nach `src/assets/sprites/` legen – das Einbinden (Bild statt Code-Raster, gleicher Schlüssel) ist ein kleiner Umbau in `src/gfx/sprites.ts`.
