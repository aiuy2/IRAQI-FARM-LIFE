-- ترتيب اللاعبين (شغّله مرة وحدة بـ Supabase → SQL Editor بعد social.sql و avatars.sql و visit.sql)
create table if not exists public.leaderboard (
  user_id uuid primary key references auth.users(id) on delete cascade,
  level int not null check (level between 1 and 500),
  xp bigint not null check (xp >= 0),
  progress int not null check (progress between 0 and 100),
  play_seconds bigint not null check (play_seconds >= 0)
);
alter table public.leaderboard enable row level security;
drop policy if exists "lb own" on public.leaderboard;
create policy "lb own" on public.leaderboard for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.leaderboard to authenticated;

-- الترتيب: المكمّل 100% أولاً وبينهم الأطول لعباً، وبعدهم حسب اللفل
create or replace function public.get_leaderboard()
returns table (user_id uuid, name text, avatar text, level int, progress int, play_seconds bigint, pos bigint)
language sql security definer set search_path = public stable as $$
  with r as (
    select l.user_id, p.name, p.avatar, l.level, l.progress, l.play_seconds,
      row_number() over (order by (l.progress = 100) desc,
        case when l.progress = 100 then l.play_seconds end desc nulls last,
        l.level desc, l.xp desc, l.play_seconds desc) as pos
    from public.leaderboard l join public.social_profiles p on p.id = l.user_id
  )
  select * from r where r.pos <= 100 or r.user_id = auth.uid() order by r.pos;
$$;
revoke all on function public.get_leaderboard() from public, anon;
grant execute on function public.get_leaderboard() to authenticated;
notify pgrst, 'reload schema';
