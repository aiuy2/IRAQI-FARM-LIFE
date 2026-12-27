-- متجر الجواهر: شغّله بعد social.sql من Supabase ← SQL Editor
create table if not exists public.gem_admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table if not exists public.gem_orders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  pack text, gems int not null check (gems between 1 and 1000000),
  status text not null default 'pending' check (status in ('pending','approved','claimed','rejected')),
  created_at timestamptz not null default now());
create table if not exists public.gem_settings (id int primary key default 1 check (id = 1), whatsapp text not null default '');
insert into public.gem_settings (id) values (1) on conflict do nothing;
-- ماكو وصول مباشر للجداول، كلشي عبر الدوال
alter table public.gem_admins enable row level security;
alter table public.gem_orders enable row level security;
alter table public.gem_settings enable row level security;

create or replace function public.gem_is_admin() returns boolean language sql security definer set search_path = public as
$$ select exists(select 1 from gem_admins where user_id = auth.uid()) $$;
create or replace function public.gem_whatsapp() returns text language sql security definer set search_path = public as
$$ select whatsapp from gem_settings where id = 1 $$;

create or replace function public.gem_order(p_pack text) returns void language plpgsql security definer set search_path = public as $$
declare g int; b int;
begin
  select v.g, v.b into g, b from (values ('gt100',100,5),('gt300',300,25),('gt500',500,35),('gt1000',1000,75),('gt1400',1400,100),('gt2000',2000,160)) v(p,g,b) where v.p = p_pack;
  if g is null or auth.uid() is null then raise exception 'bad order'; end if;
  if exists(select 1 from gem_orders where user_id = auth.uid() and pack = p_pack and status = 'pending') then return; end if;
  if exists(select 1 from gem_orders where user_id = auth.uid() and pack = p_pack and status <> 'rejected') then b := 0; end if;
  insert into gem_orders (user_id, pack, gems) values (auth.uid(), p_pack, g + b);
end $$;

create or replace function public.gem_claim() returns table (gems int, pack text) language sql security definer set search_path = public as
$$ update gem_orders o set status = 'claimed' where o.user_id = auth.uid() and o.status = 'approved' returning o.gems, o.pack $$;

create or replace function public.gem_admin_list() returns table (id bigint, code text, name text, gems int, status text, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not gem_is_admin() then raise exception 'not admin'; end if;
  return query select o.id, p.friend_code, p.name, o.gems, o.status, o.created_at from gem_orders o
    left join social_profiles p on p.id = o.user_id order by (o.status = 'pending') desc, o.id desc limit 100;
end $$;

create or replace function public.gem_admin_decide(p_id bigint, p_ok boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not gem_is_admin() then raise exception 'not admin'; end if;
  update gem_orders set status = case when p_ok then 'approved' else 'rejected' end where id = p_id and status = 'pending';
end $$;

create or replace function public.gem_admin_grant(p_code text, p_gems int) returns text language plpgsql security definer set search_path = public as $$
declare u uuid; n text;
begin
  if not gem_is_admin() then raise exception 'not admin'; end if;
  select id, name into u, n from social_profiles where upper(friend_code) = upper(trim(p_code));
  if u is null then raise exception 'no player'; end if;
  insert into gem_orders (user_id, gems, status) values (u, p_gems, 'approved');
  return n;
end $$;

create or replace function public.gem_admin_whatsapp(p_num text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not gem_is_admin() then raise exception 'not admin'; end if;
  update gem_settings set whatsapp = regexp_replace(p_num, '\D', '', 'g') where id = 1;
end $$;

do $$ declare f text; begin
  foreach f in array array['gem_is_admin()','gem_whatsapp()','gem_order(text)','gem_claim()','gem_admin_list()','gem_admin_decide(bigint,boolean)','gem_admin_grant(text,int)','gem_admin_whatsapp(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- الأدمن: سوِّ مستخدم من Authentication ← Users ← Add user، وبعدها بدّل الإيميل هنا وشغّل السطر
insert into public.gem_admins select id from auth.users where email = 'admin@example.com' on conflict do nothing;
