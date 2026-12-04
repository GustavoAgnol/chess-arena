
const supabaseAuth = window.chessSupabase;

const accountMessage = document.getElementById("account-message");

function mostrarMensagem(texto) {
  accountMessage.textContent = texto;
}

// CADASTRO
document.getElementById("register-button").addEventListener("click", async () => {
  const username = document.getElementById("register-username").value.trim();
  const email = document.getElementById("register-email").value.trim();
  const password = document.getElementById("register-password").value;

  if (!username || !email || !password) {
    mostrarMensagem("Preencha todos os campos.");
    return;
  }

  if (username.length < 3) {
    mostrarMensagem("O nome precisa ter pelo menos 3 caracteres.");
    return;
  }

  if (password.length < 6) {
    mostrarMensagem("A senha precisa ter pelo menos 6 caracteres.");
    return;
  }

  mostrarMensagem("Criando sua conta...");

  const { error } = await supabaseAuth.auth.signUp({
    email,
    password,
    options: {
      data: { username }
    }
  });

  if (error) {
    mostrarMensagem(error.message);
    return;
  }

  mostrarMensagem("Cadastro realizado! Verifique seu e-mail, se solicitado.");
});

// LOGIN
document.getElementById("login-button").addEventListener("click", async () => {
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;

  if (!email || !password) {
    mostrarMensagem("Preencha seu e-mail e sua senha.");
    return;
  }

  mostrarMensagem("Entrando...");

  const { error } = await supabaseAuth.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    mostrarMensagem(error.message);
    return;
  }

  mostrarMensagem("Login realizado com sucesso!");
});

// LOGOUT
document.getElementById("logout-button").addEventListener("click", async () => {
  const { error } = await supabaseAuth.auth.signOut();

  if (error) {
    mostrarMensagem(error.message);
    return;
  }

  mostrarMensagem("Você saiu da sua conta.");
});

// ATUALIZAR INTERFACE
async function atualizarConta() {
  const { data: { user } } = await supabaseAuth.auth.getUser();

  const logoutButton = document.getElementById("logout-button");
  const accountArea = document.getElementById("account-area");

  logoutButton.hidden = !user;

  if (user) {
    const username = user.user_metadata?.username || "Jogador";
    accountArea.querySelector("h2").textContent = `Olá, ${username}!`;
  } else {
    accountArea.querySelector("h2").textContent = "Conta Chess Arena";
  }
}

supabaseAuth.auth.onAuthStateChange(() => {
  atualizarConta();
});

atualizarConta();
