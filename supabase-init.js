
const SUPABASE_URL = "https://pizjkrcjufbxqfuxrzos.supabase.co";

const SUPABASE_ANON_KEY = "sb_publishable_h7qiu46zdgBw7k9Gbcl0tg_zJnVj7TZ";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

window.chessSupabase = supabaseClient;
