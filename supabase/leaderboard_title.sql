-- يعرض اللقب اللي يختاره اللاعب بترتيب اللاعبين (شغّله مرة وحدة بعد leaderboard.sql)
alter table public.leaderboard add column if not exists title text check (char_length(title) <= 40);
drop function if exists public.get_leaderboard();
create function public.get_leaderboard()
returns table (user_id uuid, name text, avatar text, level int, progress int, play_seconds bigint, pos bigint, title text)
language sql security definer set search_path = public stable as $$
  with r as (
    select l.user_id, p.name, p.avatar, l.level, l.progress, l.play_seconds,
      row_number() over (order by (l.progress = 100) desc,
        case when l.progress = 100 then l.play_seconds end desc nulls last,
        l.level desc, l.xp desc, l.play_seconds desc) as pos,
      l.title
    from public.leaderboard l join public.social_profiles p on p.id = l.user_id
  )
  select * from r where r.pos <= 100 or r.user_id = auth.uid() order by r.pos;
$$;
revoke all on function public.get_leaderboard() from public, anon;
grant execute on function public.get_leaderboard() to authenticated;
notify pgrst, 'reload schema';
