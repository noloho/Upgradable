-- Upgradable: plausibility rules for the online leaderboard.
-- Run once after leaderboard.sql: Supabase → SQL Editor → New query → paste → Run. Safe to run again.
-- This stops impossible values and spam. It cannot stop a determined cheater: the game runs in the browser.

-- 1) Impossible values
alter table public.scores drop constraint if exists scores_height_max;
alter table public.scores add constraint scores_height_max
  check (board <> 'height' or (score <= 100000000 and sector is null));
  -- the height board ends at the edge of the map (100,000 km)

alter table public.scores drop constraint if exists scores_endless_sane;
alter table public.scores add constraint scores_endless_sane
  check (board <> 'endless' or (
    score <= 1000000000                                   -- 1,000,000 km past the edge
    and sector is not null
    and sector between floor(score / 150000) and floor(score / 150000) + 1
  ));
  -- one sector = 1,500 world units = 150 km; sector and distance must match

-- 2) Players may only send these columns (no backdated created_at)
revoke insert on public.scores from anon, authenticated;
grant insert (board, name, score, run, sector) on public.scores to anon, authenticated;

-- 3) Spam limits: a flight takes well over 10 seconds and sends at most 2 rows
create or replace function public.scores_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.scores
      where lower(name) = lower(new.name) and created_at > now() - interval '1 minute') >= 8 then
    raise exception 'too many scores for this name, try again later';
  end if;
  if (select count(*) from public.scores where created_at > now() - interval '1 minute') >= 200 then
    raise exception 'leaderboard busy, try again later';
  end if;
  if new.board = 'height' and exists (
      select 1 from public.scores
      where board = 'height' and lower(name) = lower(new.name) and run = new.run) then
    raise exception 'this flight is already on the board';
  end if;
  return new;
end $$;

drop trigger if exists scores_rate_limit on public.scores;
create trigger scores_rate_limit before insert on public.scores
  for each row execute function public.scores_rate_limit();
