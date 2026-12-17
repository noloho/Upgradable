-- Upgradable: game server tables. Run once AFTER leaderboard.sql (and leaderboard-hardening.sql, if used):
-- Supabase → SQL Editor → New query → paste → Run. Safe to run again.
--
-- From now on the game server (Edge Function "game", see docs/server.md) owns every save and is the only
-- one that writes scores. The browser can only read the leaderboards.
--
-- Old scores (from before the server) stay on the leaderboard as "old entries": they belong to no player
-- (player_id is null) and are marked in the game. A backup copy goes to public.scores_archive (private).
-- Delete obvious fakes beforehand or afterwards in the Table Editor (table scores).

-- ───────── players (private: only the server's secret key can read or write) ─────────
create table if not exists public.players (
  id          uuid primary key default gen_random_uuid(),
  key_hash    text not null unique,            -- SHA-256 of the transfer code; the code itself is never stored
  save        jsonb not null,
  rev         integer not null default 0,      -- optimistic locking
  name        text check (name is null or (char_length(name) between 1 and 16 and name !~ '[<>]')),
  name_key    text generated always as (lower(name)) stored,
  ticket      jsonb,                           -- seed + id of the next flight
  pending     jsonb,                           -- scores of the last flight while the player has no name yet
  completion  real not null default 0,         -- % of the game collected (computed by the server)
  edge_runs   integer,                         -- start number on which the edge of the map was first reached
  created_ip  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists players_name_key on public.players (name_key) where name_key is not null;
create index if not exists players_created_ip on public.players (created_ip, created_at);
create index if not exists players_edge on public.players (edge_runs) where edge_runs is not null;
create index if not exists players_completion on public.players (completion desc);
alter table public.players enable row level security;   -- no policies: no access with the publishable key
revoke all on public.players from anon, authenticated;

-- ───────── scores: from now on written only by the server ─────────
-- backup of the old scores (first run only)
do $$
begin
  if not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'scores_archive') then
    create table public.scores_archive as select * from public.scores;
    alter table public.scores_archive enable row level security;
    revoke all on public.scores_archive from anon, authenticated;
  end if;
end $$;

alter table public.scores add column if not exists player_id uuid references public.players (id) on delete cascade;
create index if not exists scores_player on public.scores (board, player_id);

drop policy if exists "anyone can add a score" on public.scores;
revoke insert, update, delete on public.scores from anon, authenticated;

-- leftovers of an earlier draft (flight tickets as SQL functions), if they were ever created
drop function if exists public.submit_score(uuid, text, integer, double precision, double precision, integer);
drop function if exists public.start_run();
drop function if exists public.client_ip();
drop table if exists public.score_runs;

-- ───────── public read views ─────────
-- Best flight per player and board, shown under the player's current name.
-- Old entries (no player) are grouped by their name and marked with legacy = true.
drop view if exists public.leaderboard;
create view public.leaderboard as
select distinct on (s.board, coalesce(s.player_id::text, 'old:' || lower(s.name)))
  s.board, coalesce(p.name, s.name) as name, s.score, s.run, s.sector, s.created_at, (s.player_id is null) as legacy
from public.scores s
left join public.players p on p.id = s.player_id
where s.player_id is null or p.name is not null
order by s.board, coalesce(s.player_id::text, 'old:' || lower(s.name)), s.score desc, s.run asc;

-- Player boards: fewest starts to the edge of the map, and completion.
create or replace view public.player_boards as
select name, edge_runs, completion, updated_at
from public.players
where name is not null;

-- These two views run with the owner's rights (they read the private players table) and only show
-- the columns above.
alter view public.leaderboard set (security_invoker = false);
alter view public.player_boards set (security_invoker = false);
revoke all on public.leaderboard, public.player_boards from anon, authenticated;
grant select on public.leaderboard, public.player_boards to anon, authenticated;

-- The game server works with the secret key (role service_role). Newer Supabase projects no longer grant
-- table rights to it automatically, so grant them explicitly.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.players, public.scores to service_role;
grant usage, select on all sequences in schema public to service_role;
