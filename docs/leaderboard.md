# Online-Rangliste mit Supabase

Ohne Einrichtung speichert das Spiel die Rangliste nur im Browser. So wird sie weltweit geteilt:

1. Auf <https://supabase.com> kostenlos anmelden und **New project** anlegen (Name egal, Region z. B. Frankfurt).
2. Im Projekt links **SQL Editor** → **New query**, den Inhalt von [`leaderboard.sql`](leaderboard.sql) einfügen, **Run**.
3. **Project Settings → API Keys** (bzw. **Data API**): die **Project URL** (`https://xxxx.supabase.co`)
   und den **Publishable key** (`sb_publishable_…`, alternativ den alten `anon`-Key) kopieren.
4. Beide Werte in `src/config.ts` bei `URL` und `KEY` eintragen, committen, pushen.
   Die GitHub Action baut das Spiel neu, danach ist die Rangliste „Weltweit“ aktiv.

Der Publishable Key ist dafür gedacht, öffentlich im Browser zu stehen. Er erlaubt nur, was die Regeln in
`leaderboard.sql` zulassen: Einträge lesen und neue hinzufügen, aber nichts ändern oder löschen.
Den **Secret key** (`sb_secret_…` / `service_role`) niemals ins Spiel eintragen.

Hinweis: Wie bei jedem Browserspiel lassen sich Punkte mit etwas Aufwand fälschen. Einzelne Einträge kannst du
im Supabase-Dashboard unter **Table Editor → scores** löschen.

## Schutz vor plumpen Fakes

Zusätzlich einmal [`leaderboard-hardening.sql`](leaderboard-hardening.sql) im SQL Editor ausführen. Danach lehnt Supabase ab:
Höhen über dem Rand der Karte, Endlos-Strecken, die nicht zum Sektor passen oder über 1.000.000 km liegen,
zurückdatierte Einträge, und mehr als 8 Einträge pro Name und Minute (200 insgesamt).
Wer gezielt fälscht (z. B. plausible Werte von Hand schickt), kommt trotzdem durch: solche Einträge im Table Editor löschen.

## Spielserver (aktuell)

Seit der Server-Version schreibt **nur noch der Spielserver** in die Rangliste. Er verwaltet auch alle Spielstände
und spielt jeden Flug selbst nach. Einrichtung: [`server.md`](server.md).
