// الصق هنا بيانات مشروع Supabase (Project Settings → API) بين علامتي الاقتباس.
// مفتاح anon عام ومصمم يكون ظاهر بالتطبيق، والحماية تجي من قواعد RLS اللي بملف supabase/social.sql
const MY_URL = '';   // مثال: https://abcdxyz.supabase.co
const MY_KEY = '';   // مفتاح anon / publishable
export const SUPABASE_URL: string = (MY_URL || (import.meta.env.VITE_SUPABASE_URL as string | undefined) || '').replace(/\/+$/, '');
export const SUPABASE_KEY: string = MY_KEY || (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '';
