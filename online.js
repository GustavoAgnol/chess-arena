
const ChessOnline = (() => {

  const { auth, database } = window.chessFirebase;

  let usuario = null;
  let codigoSala = null;
  let referencia = null;
  let listener = null;
  let estadoAtual = null;
  let corJogador = null;

  const inicial = new Chess().fen();

  function emitirEstado(dados) {
    estadoAtual = dados;

    if (typeof window.aplicarEstadoOnline === "function") {
      window.aplicarEstadoOnline(dados);
    }
  }

  async function conectar() {
    if (auth.currentUser) {
      usuario = auth.currentUser;
    } else {
      const resultado = await auth.signInAnonymously();
      usuario = resultado.user;
    }

    document.getElementById("connection-status").textContent =
      "Conectado";

    return usuario;
  }

  function gerarCodigo() {
    const caracteres = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let codigo = "";

    for (let i = 0; i < 6; i++) {
      codigo += caracteres[
        Math.floor(Math.random() * caracteres.length)
      ];
    }

    return codigo;
  }

  function reconstruir(movimentos) {
    const partida = new Chess();

    for (const movimento of movimentos || []) {
      const resultado = partida.move({
        from: movimento.slice(0, 2),
        to: movimento.slice(2, 4),
        promotion: movimento[4] || "q"
      });

      if (!resultado) {
        throw new Error("Histórico de partida inválido.");
      }
    }

    return partida;
  }

  function observar() {
    if (listener) listener.off();

    listener = referencia;

    listener.on("value", snapshot => {
      if (!snapshot.exists()) return;

      const sala = snapshot.val();

      if (!sala.players ||
          (sala.players.white !== usuario.uid &&
           sala.players.black !== usuario.uid)) {
        return;
      }

      corJogador =
        sala.players.white === usuario.uid ? "w" : "b";

      emitirEstado(sala);
    });
  }

  async function criarSala() {
    await conectar();

    let codigo;
    let sucesso = false;

    while (!sucesso) {
      codigo = gerarCodigo();

      const ref = database.ref("rooms/" + codigo);

      const resultado = await ref.transaction(atual => {
        if (atual !== null) return;

        return {
          status: "waiting",
          createdAt: firebase.database.ServerValue.TIMESTAMP,

          players: {
            white: usuario.uid,
            black: null
          },

          game: {
            fen: inicial,
            moves: [],
            classifications: {},
            version: 0
          },

          undo: null
        };
      });

      sucesso = resultado.committed;

      if (sucesso) {
        codigoSala = codigo;
        referencia = ref;
      }
    }

    corJogador = "w";
    observar();

    return {
      codigo,
      cor: corJogador
    };
  }

  async function entrarSala(codigo) {
    await conectar();

    codigo = codigo.trim().toUpperCase();

    const ref = database.ref("rooms/" + codigo);

    const resultado = await ref.transaction(atual => {

      if (!atual || !atual.players) return;

      if (atual.players.white === usuario.uid ||
          atual.players.black === usuario.uid) {
        return atual;
      }

      if (atual.status !== "waiting" ||
          atual.players.black !== null) {
        return;
      }

      atual.players.black = usuario.uid;
      atual.status = "playing";

      return atual;
    });

    if (!resultado.committed) {
      throw new Error("Sala inexistente ou já ocupada.");
    }

    codigoSala = codigo;
    referencia = ref;

    const sala = resultado.snapshot.val();

    corJogador =
      sala.players.white === usuario.uid ? "w" : "b";

    observar();

    return {
      codigo,
      cor: corJogador
    };
  }

  async function jogar(origem, destino, promocao = "q") {
    if (!estadoAtual || !usuario) {
      throw new Error("Partida não conectada.");
    }

    if (partida.version !== dados.version) return;

    const ref = referencia;

    const resultado = await ref.transaction(atual => {

      if (!atual ||
          atual.status !== "playing" ||
          atual.undo) return;

      const partida = atual.game;
      const vez = partida.fen.split(" ")[1];

      const donoDaVez =
        vez === "w"
          ? atual.players.white
          : atual.players.black;

      if (donoDaVez !== usuario.uid) return;

      const jogo = reconstruir(partida.moves);

      const movimento = jogo.move({
        from: origem,
        to: destino,
        promotion: promocao
      });

      if (!movimento) return;

      const uci = movimento.from +
        movimento.to +
        (movimento.promotion || "");

      partida.moves.push(uci);
      partida.fen = jogo.fen();
      partida.version++;

      return atual;
    });

    if (!resultado.committed) {
      throw new Error(
        "Movimento não permitido. Verifique a vez de jogar."
      );
    }
  }

  async function salvarClassificacao(numero, classificacao) {
    const resultado = await referencia.transaction(atual => {
      if (!atual || !atual.game) return;

      if (atual.game.moves.length < numero) return;

      atual.game.classifications =
        atual.game.classifications || {};

      atual.game.classifications[numero] = classificacao;

      return atual;
    });

    return resultado.committed;
  }

  async function solicitarDesfazer() {
    const resultado = await referencia.transaction(atual => {
      if (!atual ||
          atual.status !== "playing" ||
          atual.undo ||
          atual.game.moves.length === 0) return;

      if (atual.players.white !== usuario.uid &&
          atual.players.black !== usuario.uid) return;

      const adversario =
        atual.players.white === usuario.uid
          ? atual.players.black
          : atual.players.white;

      if (!adversario) return;

      atual.undo = {
        requester: usuario.uid,
        recipient: adversario,
        status: "pending",
        createdAt: firebase.database.ServerValue.TIMESTAMP,
        version: atual.game.version
      };

      return atual;
    });

    if (!resultado.committed) {
      throw new Error("Não foi possível solicitar o desfazer.");
    }
  }

  async function responderDesfazer(aceitar) {
    const resultado = await referencia.transaction(atual => {

      if (!atual || !atual.undo ||
          atual.undo.status !== "pending") return;

      if (atual.undo.recipient !== usuario.uid) return;

      if (aceitar) {

        const movimentos = atual.game.moves.slice(0, -1);

        const jogo = reconstruir(movimentos);

        atual.game.moves = movimentos;
        atual.game.fen = jogo.fen();
        atual.game.version++;

        if (atual.game.classifications) {
          delete atual.game.classifications[
            movimentos.length + 1
          ];
        }
      }

      atual.undo = null;

      return atual;
    });

    if (!resultado.committed) {
      throw new Error("Não foi possível responder à solicitação.");
    }
  }

  async function cancelarDesfazer() {
    const resultado = await referencia.transaction(atual => {
      if (!atual || !atual.undo ||
          atual.undo.requester !== usuario.uid ||
          atual.undo.status !== "pending") return;

      atual.undo = null;
      return atual;
    });

    if (!resultado.committed) {
      throw new Error("Não foi possível cancelar o pedido.");
    }
  }

  async function sair() {
    if (listener) {
      listener.off();
      listener = null;
    }

    codigoSala = null;
    referencia = null;
    estadoAtual = null;
    corJogador = null;
  }

  function obterCor() {
    return corJogador;
  }

  function obterEstado() {
    return estadoAtual;
  }

  function obterCodigo() {
    return codigoSala;
  }

  return {
    conectar,
    criarSala,
    entrarSala,
    jogar,
    salvarClassificacao,
    solicitarDesfazer,
    responderDesfazer,
    cancelarDesfazer,
    sair,
    obterCor,
    obterEstado,
    obterCodigo,
    obterUsuario: () => usuario
  };

})();

window.ChessOnline = ChessOnline;
