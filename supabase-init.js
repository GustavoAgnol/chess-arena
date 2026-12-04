
const SUPABASE_URL = "https://yfydznydftmbppriiyuk.supabase.co";

const SUPABASE_ANON_KEY = "sb_publishable_4jyl8EbnEqvLRVQUFbJecw_AVZFHrh2";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

window.chessSupabase = supabaseClient;
