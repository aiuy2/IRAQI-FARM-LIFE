-- زيارة مزارع اللاعبين (شغّله مرة وحدة بـ Supabase → SQL Editor، آمن لو شغّلته أكثر من مرة)
-- لازم تكون شغّلت social.sql و avatars.sql قبله.

-- لقطة من شكل مزرعة كل لاعب (مزروعات/بيت/أرصفة/بوابة…) — بدون فلوس ولا جواهر ولا مخزون
create table if not exists public.farm_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  check (pg_column_size(data) < 400000)
);
alter table public.farm_snapshots enable row level security;

drop policy if exists "farm: read own" on public.farm_snapshots;
create policy "farm: read own" on public.farm_snapshots for select to authenticated using (user_id = auth.uid());
drop policy if exists "farm: insert own" on public.farm_snapshots;
create policy "farm: insert own" on public.farm_snapshots for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "farm: update own" on public.farm_snapshots;
create policy "farm: update own" on public.farm_snapshots for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update on public.farm_snapshots to authenticated;

-- زيارة لاعب بالـ id (من الدردشة العامة): ترجع اسمه وصورته ولقطة مزرعته فقط
create or replace function public.get_farm_visit(p_id uuid)
returns table (id uuid, name text, avatar text, data jsonb, updated_at timestamptz)
language sql security definer set search_path = public stable as $$
  select p.id, p.name, p.avatar, s.data, s.updated_at
  from public.social_profiles p
  left join public.farm_snapshots s on s.user_id = p.id
  where p.id = p_id limit 1;
$$;
revoke all on function public.get_farm_visit(uuid) from public, anon;
grant execute on function public.get_farm_visit(uuid) to authenticated;

notify pgrst, 'reload schema';
