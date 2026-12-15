/* =====================================
   CHESS ARENA — CONTA E SESSÃO
   ===================================== */

const supabaseAuth = window.chessSupabase;

const accountMessage = document.getElementById("account-message");

const authTabLogin = document.getElementById("auth-tab-login");
const authTabRegister = document.getElementById("auth-tab-register");
const loginPanel = document.getElementById("login-panel");
const registerPanel = document.getElementById("register-panel");

// URL base do site (raiz), usada no link de confirmação do e-mail.
function urlBaseDoSite() {
  if (location.pathname.endsWith("/")) {
    return location.origin + location.pathname;
  }

  // Sem extensão no último segmento: trata como pasta (ex.: /chess-arena).
  if (!/\.[^/]+$/.test(location.pathname)) {
    return location.origin + location.pathname + "/";
  }

  return location.origin + location.pathname.replace(/[^/]*$/, "");
}

function mostrarMensagem(texto, erro = false) {
  if (!accountMessage) return;

  accountMessage.textContent = texto;
  accountMessage.classList.toggle("is-error", Boolean(erro));
}

function trocarAba(aba) {
  const loginAtivo = aba === "login";

  authTabLogin?.classList.toggle("is-active", loginAtivo);
  authTabRegister?.classList.toggle("is-active", !loginAtivo);
  authTabLogin?.setAttribute("aria-selected", String(loginAtivo));
  authTabRegister?.setAttribute("aria-selected", String(!loginAtivo));

  if (loginPanel) loginPanel.hidden = !loginAtivo;
  if (registerPanel) registerPanel.hidden = loginAtivo;

  mostrarMensagem("");
}

authTabLogin?.addEventListener("click", () => trocarAba("login"));
authTabRegister?.addEventListener("click", () => trocarAba("register"));

if (!supabaseAuth) {
  mostrarMensagem("Erro: conexão com o Supabase não encontrada.", true);
} else {

  // CADASTRO
  document.getElementById("register-button").addEventListener("click", async () => {
    const username = document.getElementById("register-username").value.trim();
    const email = document.getElementById("register-email").value.trim();
    const password = document.getElementById("register-password").value;

    if (!username || !email || !password) {
      mostrarMensagem("Preencha todos os campos.", true);
      return;
    }

    if (username.length < 3 || password.length < 6) {
      mostrarMensagem("Use um nome com 3 caracteres e senha com 6 ou mais.", true);
      return;
    }

    mostrarMensagem("Criando sua conta...");

    const { error } = await supabaseAuth.auth.signUp({
      email,
      password,
      options: {
        data: { username },
        emailRedirectTo: urlBaseDoSite()
      }
    });

    if (error) {
      const duplicado =
        /duplicate key|already registered|user already exists|database error saving new user/i
          .test(error.message || "");

      mostrarMensagem(
        duplicado ? "Nome de usuário ou e-mail já cadastrado." : error.message,
        true
      );
      return;
    }

    mostrarMensagem("Cadastro realizado! Verifique seu e-mail para confirmar.");
  });

  // LOGIN
  document.getElementById("login-button").addEventListener("click", async () => {
    const identificador = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;

    if (!identificador || !password) {
      mostrarMensagem("Informe e-mail (ou usuário) e senha.", true);
      return;
    }

    mostrarMensagem("Entrando...");

    try {
      // E-mail: fluxo direto do Supabase.
      if (identificador.includes("@")) {
        const { error } = await supabaseAuth.auth.signInWithPassword({
          email: identificador,
          password
        });

        if (error) {
          mostrarMensagem(error.message, true);
          return;
        }
      } else {
        // Usuário: a Edge Function resolve o e-mail e devolve a sessão.
        const { data, error } = await supabaseAuth.functions.invoke(
          "login-com-usuario",
          { body: { nome: identificador, senha: password } }
        );

        if (error || !data?.access_token || !data?.refresh_token) {
          mostrarMensagem(await mensagemErroLogin(error, data), true);
          return;
        }

        const { error: erroSessao } = await supabaseAuth.auth.setSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token
        });

        if (erroSessao) {
          mostrarMensagem(erroSessao.message, true);
          return;
        }
      }

      mostrarMensagem("Login realizado com sucesso!");
      await atualizarConta();
    } catch (erro) {
      console.error("Erro ao entrar:", erro);
      mostrarMensagem("Não foi possível entrar. Tente novamente.", true);
    }
  });

  async function mensagemErroLogin(error, data) {
    if (data?.erro) return data.erro;
    if (error?.context?.status === 404) {
      return "Login por usuário indisponível. Configure a Edge Function.";
    }

    if (error?.context && typeof error.context.json === "function") {
      try {
        const corpo = await error.context.json();
        if (corpo?.erro) return corpo.erro;
      } catch {
        // Mantém a mensagem padrão.
      }
    }

    return "Usuário ou senha inválidos.";
  }

  // SAIR
  document.getElementById("logout-button").addEventListener("click", async () => {
    if (window.ChessOnline?.obterCodigo?.()) {
      try {
        await window.ChessOnline.sair();
      } catch (erro) {
        console.error("Erro ao sair da sala:", erro);
      }
    }

    window.resetParaLobby?.(false);

    const { error } = await supabaseAuth.auth.signOut();

    if (error) {
      mostrarMensagem(error.message, true);
      window.resetParaLobby?.();
      return;
    }

    document.getElementById("login-email").value = "";
    document.getElementById("login-password").value = "";
    document.getElementById("register-username").value = "";
    document.getElementById("register-email").value = "";
    document.getElementById("register-password").value = "";

    mostrarMensagem("Você saiu da sua conta.");
    await atualizarConta();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // ATUALIZAR INTERFACE
  async function atualizarConta() {
    const { data: { user } } = await supabaseAuth.auth.getUser();

    const authShell = document.getElementById("auth-shell");
    const lobby = document.getElementById("lobby");
    const userChip = document.getElementById("user-chip");
    const gameArea = document.getElementById("game-area");
    const roomInfo = document.getElementById("room-info");

    const emPartida =
      (gameArea && !gameArea.hidden) ||
      (roomInfo && !roomInfo.hidden);

    if (user) {
      if (authShell) authShell.hidden = true;
      if (userChip) userChip.hidden = false;

      if (!emPartida && lobby) lobby.hidden = false;

      const nome =
        user.user_metadata?.username ||
        (user.email ? user.email.split("@")[0] : "Jogador");

      const saudacao = document.getElementById("lobby-greeting");
      if (saudacao) saudacao.textContent = `Olá, ${nome}!`;

      await window.Ranked?.carregarPerfil();
    } else {
      if (authShell) authShell.hidden = false;
      if (lobby) lobby.hidden = true;
      if (userChip) userChip.hidden = true;
      window.Ranked?.limpar?.();
    }
  }

  // Restaura a sessão ao carregar e reage a login/logout.
  supabaseAuth.auth.onAuthStateChange(() => {
    atualizarConta();
  });

  atualizarConta();
}
