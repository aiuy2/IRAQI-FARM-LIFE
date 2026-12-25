-- إطار صورة اللاعب: حتى يبين للكل بالدردشة العامة والأصدقاء وترتيب اللاعبين
-- شغّله مرة وحدة بـ Supabase → SQL Editor بعد social.sql و avatars.sql (آمن لو شغّلته أكثر من مرة)
-- إذا أعدت تشغيل social.sql أو avatars.sql، شغّل هذا الملف بعدهم مرة ثانية.
alter table public.social_profiles add column if not exists frame smallint check (frame between 0 and 4);
grant update (frame) on public.social_profiles to authenticated;

-- صورة وإطار مجموعة لاعبين بالـ id: ترجع الشكل فقط، مو بقية بياناتهم
create or replace function public.get_social_looks(p_ids uuid[])
returns table (id uuid, avatar text, frame smallint)
language sql security definer set search_path = public stable as $$
  select id, avatar, frame from public.social_profiles
  where id = any(p_ids) and (avatar is not null or frame is not null) limit 100;
$$;
revoke all on function public.get_social_looks(uuid[]) from public, anon;
grant execute on function public.get_social_looks(uuid[]) to authenticated;

notify pgrst, 'reload schema';
