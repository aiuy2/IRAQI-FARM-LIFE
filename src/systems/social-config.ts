const MY_URL = 'https://eohnxnpdbaxmfkxzmwfh.supabase.co';
const MY_KEY = 'sb_publishable_0Ouz1h0G47NbX2-Ip4040A_ZzCw0vS4';
export const SUPABASE_URL: string = (MY_URL || (import.meta.env.VITE_SUPABASE_URL as string | undefined) || '').replace(/\/+$/, '');
export const SUPABASE_KEY: string = MY_KEY || (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '';
