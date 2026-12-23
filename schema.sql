-- Optional online profile/cloud-save foundation. Core gameplay remains offline.
create table if not exists public.player_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Farmer',
  created_at timestamptz not null default now()
);
create table if not exists public.cloud_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  save_version integer not null default 1,
  save_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.player_profiles enable row level security;
alter table public.cloud_saves enable row level security;
create policy "read own profile" on public.player_profiles for select using (auth.uid() = id);
create policy "insert own profile" on public.player_profiles for insert with check (auth.uid() = id);
create policy "update own profile" on public.player_profiles for update using (auth.uid() = id);
create policy "manage own cloud save" on public.cloud_saves for all using (auth.uid() = user_id) with check (auth.uid() = user_id);