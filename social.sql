-- نظام الأصدقاء والمراسلة (شغّله مرة وحدة من Supabase → SQL Editor)
-- قبلها: Authentication → Sign In / Providers → فعّل "Allow anonymous sign-ins"

-- ========== الملفات الشخصية (ID اللاعب + الاسم) ==========
create table if not exists public.social_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  friend_code text not null unique,
  name text not null check (char_length(name) between 2 and 16),
  created_at timestamptz not null default now()
);

-- ========== الصداقة ==========
create table if not exists public.friendships (
  id bigint generated always as identity primary key,
  from_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  to_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create unique index if not exists friendships_pair_uniq
  on public.friendships (least(from_id, to_id), greatest(from_id, to_id));

-- ========== الرسائل (receiver_id فارغ = دردشة عامة) ==========
create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  receiver_id uuid references auth.users(id) on delete cascade,
  sender_name text not null default '',
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists chat_global_idx on public.chat_messages (id) where receiver_id is null;
create index if not exists chat_dm_idx on public.chat_messages (receiver_id, id);
create index if not exists chat_sender_idx on public.chat_messages (sender_id, receiver_id, id);

-- يثبّت اسم المرسل من الملف الشخصي (ما يكدر أحد يزوّر الاسم) + يمنع الإغراق (رسالة كل ثانية)
create or replace function public.chat_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.sender_id := auth.uid();
  select name into new.sender_name from public.social_profiles where id = new.sender_id;
  if new.sender_name is null then raise exception 'no profile'; end if;
  if exists (select 1 from public.chat_messages
             where sender_id = new.sender_id and created_at > now() - interval '1 second') then
    raise exception 'slow down';
  end if;
  return new;
end $$;
drop trigger if exists chat_before_insert on public.chat_messages;
create trigger chat_before_insert before insert on public.chat_messages
  for each row execute function public.chat_before_insert();

-- ========== دوال ==========
create or replace function public.create_social_profile(p_name text)
returns public.social_profiles language plpgsql security definer set search_path = public as $$
declare v_code text; v_row public.social_profiles; v_name text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into v_row from public.social_profiles where id = auth.uid();
  if found then return v_row; end if;
  loop
    v_code := (floor(random() * 90000000) + 10000000)::bigint::text;
    exit when not exists (select 1 from public.social_profiles where friend_code = v_code);
  end loop;
  v_name := left(trim(coalesce(p_name, '')), 16);
  if char_length(v_name) < 2 then v_name := 'مزارع'; end if;
  insert into public.social_profiles (id, friend_code, name) values (auth.uid(), v_code, v_name)
    returning * into v_row;
  return v_row;
end $$;

-- البحث عن لاعب بالـ ID فقط (ما يكدر أحد يطلّع قائمة كل اللاعبين)
create or replace function public.find_social_profile(p_code text)
returns table (id uuid, friend_code text, name text)
language sql security definer set search_path = public stable as $$
  select id, friend_code, name from public.social_profiles where friend_code = p_code limit 1;
$$;

-- ========== الأمان (RLS) ==========
alter table public.social_profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists "profiles: own or related" on public.social_profiles;
create policy "profiles: own or related" on public.social_profiles for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.friendships f
    where (f.from_id = auth.uid() and f.to_id = social_profiles.id)
       or (f.to_id = auth.uid() and f.from_id = social_profiles.id))
);
drop policy if exists "profiles: update own" on public.social_profiles;
create policy "profiles: update own" on public.social_profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.social_profiles from anon, authenticated;
grant update (name) on public.social_profiles to authenticated;

drop policy if exists "friendships: read mine" on public.friendships;
create policy "friendships: read mine" on public.friendships for select to authenticated
  using (from_id = auth.uid() or to_id = auth.uid());
drop policy if exists "friendships: send request" on public.friendships;
create policy "friendships: send request" on public.friendships for insert to authenticated
  with check (from_id = auth.uid() and status = 'pending');
drop policy if exists "friendships: accept" on public.friendships;
create policy "friendships: accept" on public.friendships for update to authenticated
  using (to_id = auth.uid()) with check (to_id = auth.uid() and status = 'accepted');
revoke update on public.friendships from anon, authenticated;
grant update (status) on public.friendships to authenticated;
drop policy if exists "friendships: delete mine" on public.friendships;
create policy "friendships: delete mine" on public.friendships for delete to authenticated
  using (from_id = auth.uid() or to_id = auth.uid());

drop policy if exists "chat: read" on public.chat_messages;
create policy "chat: read" on public.chat_messages for select to authenticated
  using (receiver_id is null or sender_id = auth.uid() or receiver_id = auth.uid());
drop policy if exists "chat: send" on public.chat_messages;
create policy "chat: send" on public.chat_messages for insert to authenticated with check (
  sender_id = auth.uid()
  and (receiver_id is null or exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.from_id = auth.uid() and f.to_id = receiver_id)
        or (f.to_id = auth.uid() and f.from_id = receiver_id))))
);

-- صلاحيات الوصول عبر الـ API (مشاريع Supabase الجديدة ما تمنحها تلقائياً → هذا سبب خطأ "permission denied")
grant usage on schema public to authenticated;
grant select on public.social_profiles to authenticated;
grant select, insert, delete on public.friendships to authenticated;
grant select, insert on public.chat_messages to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke all on function public.create_social_profile(text) from public, anon;
revoke all on function public.find_social_profile(text) from public, anon;
grant execute on function public.create_social_profile(text) to authenticated;
grant execute on function public.find_social_profile(text) to authenticated;

-- (اختياري) تنظيف الدردشة العامة القديمة كل فترة حتى ما يكبر الجدول:
-- delete from public.chat_messages where receiver_id is null and created_at < now() - interval '3 days';

-- تحديث كاش الـ API بعد التشغيل
notify pgrst, 'reload schema';
