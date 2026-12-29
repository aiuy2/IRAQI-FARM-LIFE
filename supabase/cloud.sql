-- الحفظ السحابي + حذف الحساب (شغّله مرة وحدة بـ SQL Editor)
create table if not exists public.cloud_backup (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (pg_column_size(data) < 1000000),
  updated_at timestamptz not null default now()
);
alter table public.cloud_backup enable row level security;
drop policy if exists "cloud_backup: mine" on public.cloud_backup;
create policy "cloud_backup: mine" on public.cloud_backup for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update on public.cloud_backup to authenticated;

create or replace function public.delete_my_account() returns void
language sql security definer set search_path = public as
$$ delete from auth.users where id = auth.uid(); $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
