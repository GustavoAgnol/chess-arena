
const supabaseAuth = window.chessSupabase;

const accountMessage = document.getElementById("account-message");

function mostrarMensagem(texto) {
  accountMessage.textContent = texto;
}

if (!supabaseAuth) {
  mostrarMensagem("Erro: conexão com o Supabase não encontrada.");
} else {
  // CADASTRO
  document.getElementById("register-button").addEventListener("click", async () => {
    const username = document.getElementById("register-username").value.trim();
    const email = document.getElementById("register-email").value.trim();
    const password = document.getElementById("register-password").value;

    if (!username || !email || !password) {
      mostrarMensagem("Preencha todos os campos.");
      return;
    }

    if (username.length < 3 || password.length < 6) {
      mostrarMensagem("Use um nome com 3 caracteres e senha com 6 ou mais.");
      return;
    }

    mostrarMensagem("Criando sua conta...");

    const { error } = await supabaseAuth.auth.signUp({
      email,
      password,
      options: {
  data: { username },
  emailRedirectTo: "https://gustavoagnol.github.io/chess-arena/email-confirmado.html"
}
    });

    mostrarMensagem(error ? error.message : "Cadastro realizado! Verifique seu e-mail.");
  });

  // LOGIN
  document.getElementById("login-button").addEventListener("click", async () => {
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;

    mostrarMensagem("Entrando...");

    const { error } = await supabaseAuth.auth.signInWithPassword({
      email,
      password
    });

    mostrarMensagem(error ? error.message : "Login realizado com sucesso!");
    atualizarConta();
  });

  // SAIR
  document.getElementById("logout-button").addEventListener("click", async () => {
    const { error } = await supabaseAuth.auth.signOut();

    mostrarMensagem(error ? error.message : "Você saiu da sua conta.");
    atualizarConta();
  });

  // ATUALIZAR INTERFACE
 async function atualizarConta() {
  const { data: { user } } = await supabaseAuth.auth.getUser();

  const logoutButton = document.getElementById("logout-button");
  const accountArea = document.getElementById("account-area");
  const lobby = document.getElementById("lobby");

  if (user) {
    accountArea.hidden = true;
    lobby.hidden = false;
    logoutButton.hidden = false;

    lobby.querySelector("h2").textContent =
      `Olá, ${user.user_metadata?.username || "Jogador"}!`;
  } else {
    accountArea.hidden = false;
    lobby.hidden = true;
    logoutButton.hidden = true;

    accountArea.querySelector("h2").textContent = "Conta Chess Arena";
  }
}
