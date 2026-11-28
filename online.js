// online.js

const ChessOnline = (() => {

  const { auth, database } = window.chessFirebase;

  let usuario = null;
  let salaAtual = null;
  let listenerAtual = null;

  // Autenticação anônima
  async function conectar() {
    if (auth.currentUser) {
      usuario = auth.currentUser;
    } else {
      const resultado = await auth.signInAnonymously();
      usuario = resultado.user;
    }

    return usuario;
  }

  // Gerar código da sala
  function gerarCodigo() {
    return Math.random()
      .toString(36)
      .substring(2, 8)
      .toUpperCase();
  }

  // Criar sala
  async function criarSala() {

    await conectar();

    let codigo;
    let criada = false;

    while (!criada) {

      codigo = gerarCodigo();

      const referencia = database.ref("rooms/" + codigo);

      const resultado = await referencia.transaction(atual => {

        if (atual !== null) return;

        return {
          createdAt: firebase.database.ServerValue.TIMESTAMP,
          status: "waiting",

          players: {
            white: usuario.uid,
            black: null
          },

          game: {
            fen: new Chess().fen(),
            moves: [],
            classifications: {},
            version: 0
          }
        };

      });

      criada = resultado.committed;
    }

    salaAtual = codigo;

    return codigo;
  }

  // Entrar em uma sala
  async function entrarSala(codigo) {

    await conectar();

    codigo = codigo.trim().toUpperCase();

    const referencia = database.ref("rooms/" + codigo);

    const resultado = await referencia.transaction(atual => {

      if (!atual) return;

      if (atual.players.white === usuario.uid) {
        return atual;
      }

      if (atual.players.black === usuario.uid) {
        return atual;
      }

      if (atual.players.black !== null) {
        return;
      }

      atual.players.black = usuario.uid;
      atual.status = "playing";

      return atual;
    });

    if (!resultado.committed) {
      throw new Error("Sala inexistente ou já preenchida.");
    }

    salaAtual = codigo;

    return {
      codigo,
      cor: resultado.snapshot.val().players.white === usuario.uid
        ? "w"
        : "b"
    };
  }

  // Escutar alterações da partida
  function ouvirSala(callback) {

    if (!salaAtual) {
      throw new Error("Nenhuma sala selecionada.");
    }

    if (listenerAtual) {
      listenerAtual.off();
    }

    listenerAtual = database.ref("rooms/" + salaAtual);

    listenerAtual.on("value", snapshot => {

      if (!snapshot.exists()) return;

      callback(snapshot.val());

    });
  }

  // Registrar movimento com transação
  async function registrarMovimento(dados) {

    if (!salaAtual || !usuario) {
      throw new Error("Você não está conectado a uma sala.");
    }

    const referencia = database.ref("rooms/" + salaAtual);

    const resultado = await referencia.transaction(atual => {

      if (!atual || atual.status !== "playing") return;

      const jogadores = atual.players;
      const partida = atual.game;

      const vez = partida.fen.split(" ")[1];

      const jogadorDaVez = vez === "w"
        ? jogadores.white
        : jogadores.black;

      if (jogadorDaVez !== usuario.uid) return;

      if (partida.version !== dados.version) return;

      partida.moves.push(dados.san);
      partida.fen = dados.fen;
      partida.version++;

      if (dados.classificacao) {
        partida.classifications[partida.moves.length] =
          dados.classificacao;
      }

      return atual;
    });

    if (!resultado.committed) {
      throw new Error(
        "Movimento recusado. Verifique se é sua vez ou se a partida foi atualizada."
      );
    }
  }

  function sairDaEscuta() {
    if (listenerAtual) {
      listenerAtual.off();
      listenerAtual = null;
    }
  }

  function obterUsuario() {
    return usuario;
  }

  function obterSala() {
    return salaAtual;
  }

  return {
    conectar,
    criarSala,
    entrarSala,
    ouvirSala,
    registrarMovimento,
    sairDaEscuta,
    obterUsuario,
    obterSala
  };

})();

window.ChessOnline = ChessOnline;