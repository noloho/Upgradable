# Spielserver einrichten (Supabase)

Der Spielserver verwaltet alle Spielstände und schreibt als Einziger in die Rangliste. Er läuft als
Supabase **Edge Function** namens `game`. Voraussetzung: Die Online-Rangliste ist eingerichtet
([`leaderboard.md`](leaderboard.md), also `leaderboard.sql` und am besten `leaderboard-hardening.sql`).

## So funktioniert der Schutz

- Jeder Spieler bekommt beim ersten Besuch automatisch einen geheimen **Übertragungscode**. Ein Login braucht man nicht.
  Der Server speichert nur einen Hash davon. Mit dem Code spielt man auf einem anderen Gerät weiter
  (Statistik → Spielstand → Code anzeigen / herunterladen / eingeben).
- Credits, Sternenstaub, Upgrades, Module usw. liegen auf dem Server. Der Browser schickt nur Aktionen
  („Upgrade X kaufen“, „Kapsel ziehen“), und der Server prüft sie mit demselben Regelcode (`src/rules.ts`).
  Kapseln würfelt der Server.
- Vor jedem Flug bekommt das Spiel vom Server ein **Ticket mit Zufalls-Seed**. Während des Flugs werden nur die
  Eingaben aufgezeichnet. Am Ende spielt der Server den Flug mit Seed + Eingaben nach (`src/run/replay.ts`) und
  bucht **sein** Ergebnis. Was der Browser über Höhe oder Credits behauptet, wird nie übernommen.
- Ein Flug darf in echter Zeit nicht schneller sein als im Spiel. Jedes Ticket gilt nur einmal.
- Die Rangliste lesen darf jeder. Schreiben darf nur der Server mit seinem geheimen Schlüssel.

Grenzen: Ein Bot, der das Spiel selbst perfekt spielt, erzeugt echte, gültige Flüge. Das lässt sich in keinem Spiel
ganz verhindern. Wer seinen Übertragungscode weitergibt, gibt seinen Spielstand weiter.

## Einrichtung (einmalig)

1. **Datenbank:** Supabase → **SQL Editor** → **New query** → Inhalt von [`server.sql`](server.sql) einfügen → **Run**.
   Die bisherigen Ranglisten-Einträge bleiben in der Rangliste und werden im Spiel als „LEGACY“ markiert
   (ungeprüft, sie gehören zu keinem Spielstand). Eine Sicherungskopie landet in der privaten Tabelle `scores_archive`.
   Offensichtliche Fakes vorher oder danach im **Table Editor → scores** löschen.
2. **Edge Function anlegen** (eine der beiden Varianten):
   - **Im Dashboard:** **Edge Functions** → **Deploy a new function** → **Via Editor**. Name: `game`.
     Den kompletten Inhalt von `supabase/functions/game/index.ts` in den Editor kopieren → **Deploy function**.
   - **Mit der CLI:** `npx supabase login`, dann im Repo-Ordner
     `npx supabase functions deploy game --project-ref <deine-projekt-id> --no-verify-jwt`.
3. **JWT-Prüfung ausschalten:** Bei der Funktion `game` unter **Details/Settings** die Option
   **Verify JWT / Enforce JWT verification** ausschalten. (Die Spieler haben kein Supabase-Login; der Server prüft
   selbst. Mit der CLI erledigt das `--no-verify-jwt`.)
4. Danach das Spiel deployen (pushen). Erst ab dann spielen alle über den Server.

Bisherige Spielstände aus dem Browser werden **nicht** übernommen, weil der Server sie nicht prüfen kann.
Alle starten mit ihrem Spielstand neu; ihre alten Ranglisten-Einträge bleiben stehen. Ein neuer Spieler darf
denselben Namen wie ein alter Eintrag wählen, dann stehen beide getrennt in der Liste (der alte mit LEGACY markiert).

## Nach Änderungen am Spiel

Der Server nutzt denselben Code wie das Spiel (Physik, Gegner, Preise, Erfolge). Ändert sich davon etwas,
müssen Spiel **und** Server neu: `npm run build` baut beides (`supabase/functions/game/index.ts` wird neu erzeugt),
dann die Funktion wie oben erneut deployen und das Spiel pushen. Laufen Spiel und Server mit verschiedenem Code,
werden Flüge anders nachgespielt und zählen anders als angezeigt.

Test der Server-Logik ohne Supabase: `npm run test:server`.
