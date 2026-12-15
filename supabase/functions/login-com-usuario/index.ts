// ============================================================
// CHESS ARENA — LOGIN POR NOME DE USUÁRIO
// Resolve username -> e-mail no servidor (service role) e devolve
// apenas os tokens de sessão. O e-mail nunca chega ao navegador.
// Deploy: supabase functions deploy login-com-usuario --no-verify-jwt
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function respostaJson(corpo, status = 200) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return respostaJson({ erro: "Método não permitido." }, 405);
  }

  try {
    const corpo = await req.json().catch(() => ({}));

    const usuario = typeof corpo?.nome === "string" ? corpo.nome.trim() : "";
    const senha = typeof corpo?.senha === "string" ? corpo.senha : "";

    if (!usuario || !senha) {
      return respostaJson({ erro: "Informe usuário e senha." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
      Deno.env.get("SUPABASE_SECRET_KEY");
    const anonKey =
      Deno.env.get("SUPABASE_ANON_KEY") ??
      Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

    if (!supabaseUrl || !serviceKey || !anonKey) {
      console.error("Configuração do Supabase incompleta.");
      return respostaJson({ erro: "Falha ao entrar." }, 500);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data: perfil, error: erroPerfil } = await admin
      .from("profiles")
      .select("id")
      .eq("username_norm", usuario.toLowerCase())
      .maybeSingle();

    if (erroPerfil) {
      console.error("Erro ao buscar perfil:", erroPerfil.message);
      return respostaJson({ erro: "Falha ao entrar." }, 500);
    }

    if (!perfil) {
      return respostaJson({ erro: "Usuário ou senha inválidos." }, 401);
    }

    const { data: dadosUsuario, error: erroUsuario } =
      await admin.auth.admin.getUserById(perfil.id);

    const email = dadosUsuario?.user?.email;

    if (erroUsuario || !email) {
      return respostaJson({ erro: "Usuário ou senha inválidos." }, 401);
    }

    // Troca e-mail + senha por uma sessão dentro do próprio GoTrue.
    const tokenResp = await fetch(
      `${supabaseUrl}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey
        },
        body: JSON.stringify({ email, password: senha })
      }
    );

    if (!tokenResp.ok) {
      const texto = await tokenResp.text().catch(() => "");
      console.error("Falha na autenticação:", tokenResp.status, texto);

      let codigo = "";
      try {
        codigo = JSON.parse(texto)?.error_code || "";
      } catch {
        // Resposta não-JSON: mantém o código vazio.
      }

      if (codigo === "email_not_confirmed") {
        return respostaJson({ erro: "Confirme seu e-mail antes de entrar." }, 403);
      }

      return respostaJson({ erro: "Usuário ou senha inválidos." }, 401);
    }

    const sessao = await tokenResp.json();

    return respostaJson({
      access_token: sessao.access_token,
      refresh_token: sessao.refresh_token,
      expires_in: sessao.expires_in,
      token_type: sessao.token_type
    });
  } catch (erro) {
    console.error("Erro inesperado no login:", erro);
    return respostaJson({ erro: "Falha ao entrar." }, 500);
  }
});
