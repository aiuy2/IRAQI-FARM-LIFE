-- الإعلانات: شغّله مرة وحدة بعد gems.sql
alter table public.gem_settings add column if not exists ad_url text not null default '';
alter table public.gem_settings add column if not exists ad_client text not null default '';
create or replace function public.gem_ads() returns table (url text, client text) language sql security definer set search_path = public as
$$ select ad_url, ad_client from gem_settings where id = 1 $$;
create or replace function public.gem_admin_ads(p_url text, p_client text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not gem_is_admin() then raise exception 'not admin'; end if;
  update gem_settings set ad_url = trim(p_url), ad_client = trim(p_client) where id = 1;
end $$;
revoke all on function public.gem_ads(), public.gem_admin_ads(text,text) from public, anon;
grant execute on function public.gem_ads(), public.gem_admin_ads(text,text) to authenticated;
