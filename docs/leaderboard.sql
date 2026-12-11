-- Upgradable: online leaderboard. Run once in Supabase → SQL Editor → New query → Run.

create table if not exists public.scores (
  id          bigint generated always as identity primary key,
  board       text        not null check (board in ('height', 'endless')),
  name        text        not null check (char_length(name) between 1 and 16 and name !~ '[<>]'),
  score       double precision not null check (score >= 0 and score < 1e13),
  run         integer     not null check (run between 1 and 10000000),
  sector      integer              check (sector is null or sector between 0 and 100000),
  created_at  timestamptz not null default now()
);

create index if not exists scores_board_score on public.scores (board, score desc);

-- Row level security: anyone may read and add scores, nobody may change or delete them.
alter table public.scores enable row level security;

drop policy if exists "scores are public" on public.scores;
create policy "scores are public" on public.scores for select to anon, authenticated using (true);

drop policy if exists "anyone can add a score" on public.scores;
create policy "anyone can add a score" on public.scores for insert to anon, authenticated with check (true);

grant select, insert on public.scores to anon, authenticated;

-- Best flight per name and board (ties: fewer starts win). The game reads this view.
create or replace view public.leaderboard with (security_invoker = true) as
select distinct on (board, lower(name)) board, name, score, run, sector, created_at
from public.scores
order by board, lower(name), score desc, run asc;

grant select on public.leaderboard to anon, authenticated;
