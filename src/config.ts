// Online leaderboard (Supabase). Leave both empty to keep the leaderboard local only.
// Setup: see docs/leaderboard.md. The publishable (anon) key is meant to be public –
// what anyone may do with it is limited by the row level security rules in docs/leaderboard.sql.
// VITE_SUPABASE_URL / VITE_SUPABASE_KEY at build time override the values below.

const URL = 'https://maumyxmcumnmfuyxlvly.supabase.co';
const KEY = 'sb_publishable_0GOS4YkDKqnygpQ3ovoZCQ_n8km16HB';

export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || URL;
export const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) || KEY;
