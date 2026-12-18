-- صور اللاعبين (شغّل هذا الجزء مرة وحدة بـ Supabase → SQL Editor، آمن لو شغّلته أكثر من مرة)
alter table public.social_profiles add column if not exists avatar text;
alter table public.social_profiles drop constraint if exists social_profiles_avatar_len;
alter table public.social_profiles add constraint social_profiles_avatar_len check (avatar is null or char_length(avatar) < 30000);

revoke update on public.social_profiles from anon, authenticated;
grant update (name, avatar) on public.social_profiles to authenticated;

-- جلب صور مجموعة لاعبين بالـ id (للدردشة العامة): ترجع الصورة فقط، مو بقية بياناتهم
create or replace function public.get_social_avatars(p_ids uuid[])
returns table (id uuid, avatar text)
language sql security definer set search_path = public stable as $$
  select id, avatar from public.social_profiles where id = any(p_ids) and avatar is not null limit 100;
$$;
revoke all on function public.get_social_avatars(uuid[]) from public, anon;
grant execute on function public.get_social_avatars(uuid[]) to authenticated;

notify pgrst, 'reload schema';
