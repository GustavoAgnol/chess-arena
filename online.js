
const ChessOnline = (() => {

  const { auth, database } = window.chessFirebase;

  let usuario = null;
  let codigoSala = null;
  let referencia = null;
  let listener = null;
  let estadoAtual = null;
  let corJogador = null;
  let promessaConexao = null;

  const inicial = new Chess().fen();

  function emitirEstado(dados) {
    estadoAtual = dados;

    if (typeof window.aplicarEstadoOnline === "function") {
      window.aplicarEstadoOnline(dados);
    }
  }

  function definirStatusConexao(texto) {
    const elemento = document.getElementById("connection-status");

    if (elemento) elemento.textContent = texto;
  }

  function conectar() {
    if (usuario) {
      definirStatusConexao("Conectado");
      return Promise.resolve(usuario);
    }

    if (auth.currentUser) {
      usuario = auth.currentUser;
      definirStatusConexao("Conectado");
      return Promise.resolve(usuario);
    }

    if (!promessaConexao) {
      promessaConexao = auth.signInAnonymously()
        .then(resultado => {
          usuario = resultado.user;
          definirStatusConexao("Conectado");
          return usuario;
        })
        .catch(erro => {
          promessaConexao = null;
          definirStatusConexao("Falha na conexão");
          throw erro;
        });
    }

    return promessaConexao;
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
      if (!snapshot.exists()) {
        if (estadoAtual) {
          estadoAtual = null;

          if (typeof window.aoEncerrarSalaOnline === "function") {
            window.aoEncerrarSalaOnline();
          }
        }

        return;
      }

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

  function registrarPresenca() {
    if (!referencia || !corJogador) return;

    const no = referencia.child(
      "presence/" + (corJogador === "w" ? "white" : "black")
    );

    no.set(true).catch(erro => {
      console.error("Erro ao registrar presença:", erro);
    });

    no.onDisconnect().set(false).catch(erro => {
      console.error("Erro ao registrar presença:", erro);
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
          createdAt: Date.now(),

          players: {
            white: usuario.uid,
            black: null
          },

          presence: {
            white: true,
            black: false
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
    registrarPresenca();

    return {
      codigo,
      cor: corJogador
    };
  }

  async function entrarSala(codigo) {
    await conectar();

    codigo = codigo.trim().toUpperCase();

    const ref = database.ref("rooms/" + codigo);

    // O Firebase executa a transação primeiro contra o cache local. Num
    // navegador que ainda não leu a sala esse cache está vazio e devolver
    // undefined abortaria a transação sem consultar o servidor. Um once()
    // não aquece esse cache; é preciso manter um listener ativo enquanto
    // a transação roda. Por isso abrimos um listener temporário, esperamos
    // o primeiro valor e só o removemos depois da transação.
    let aoValor;

    const leituraInicial = new Promise((resolve, reject) => {
      aoValor = resolve;
      ref.on("value", aoValor, reject);
    });

    let inicial;

    try {
      const inicialSnap = await leituraInicial;
      inicial = inicialSnap.val();
    } catch (erro) {
      ref.off("value", aoValor);
      throw new Error("Sala inexistente ou já ocupada.");
    }

    if (!inicial || !inicial.players) {
      ref.off("value", aoValor);
      throw new Error("Sala inexistente ou já ocupada.");
    }

    let resultado;

    try {
      resultado = await ref.transaction(atual => {

        if (!atual || !atual.players) return;

        atual.presence = atual.presence || {};

        if (atual.players.white === usuario.uid) {
          atual.presence.white = true;
          return atual;
        }

        if (atual.players.black === usuario.uid) {
          atual.presence.black = true;
          return atual;
        }

        if (atual.players.black) return;

        atual.players.black = usuario.uid;
        atual.presence.black = true;
        atual.status = "playing";

        return atual;
      });
    } finally {
      ref.off("value", aoValor);
    }

    let sala = resultado.snapshot ? resultado.snapshot.val() : null;

    if (!resultado.committed) {
      let snapshot = null;

      try {
        snapshot = await new Promise((resolve, reject) => {
          ref.once("value", resolve, reject);
        });
      } catch (erro) {
        throw new Error("Sala inexistente ou já ocupada.");
      }

      sala = snapshot.val();

      const jaSouJogador = sala && sala.players &&
        (sala.players.white === usuario.uid ||
         sala.players.black === usuario.uid);

      if (!jaSouJogador) {
        throw new Error("Sala inexistente ou já ocupada.");
      }
    }

    if (!sala || !sala.players) {
      throw new Error("Sala inexistente ou já ocupada.");
    }

    codigoSala = codigo;
    referencia = ref;

    corJogador =
      sala.players.white === usuario.uid ? "w" : "b";

    observar();
    registrarPresenca();

    return {
      codigo,
      cor: corJogador
    };
  }

  async function jogar(origem, destino, promocao = "q") {
    if (!estadoAtual || !usuario || !referencia) {
      throw new Error("Partida não conectada.");
    }

    const ref = referencia;

    const resultado = await ref.transaction(atual => {

    if (!atual ||
        atual.status !== "playing" ||
        atual.undo) return;

      const partida = atual.game;
      if (!partida.moves) partida.moves = [];
      if (!partida.classifications) partida.classifications = {};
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
    if (!referencia) return false;

    const resultado = await referencia.transaction(atual => {
    if (!atual || !atual.game) return;

    atual.game.moves = atual.game.moves || [];
    atual.game.classifications = atual.game.classifications || {};

    if (atual.game.moves.length < numero) return;

    atual.game.classifications[numero] = classificacao;

      return atual;
    });

    return resultado.committed;
  }

  async function solicitarDesfazer() {
    if (!referencia || !usuario) {
      throw new Error("Partida não conectada.");
    }

    const resultado = await referencia.transaction(atual => {
      if (!atual ||
          atual.status !== "playing" ||
          atual.undo ||
          atual.game.moves.length === 0) return;

      if (atual.players.white !== usuario.uid &&
          atual.players.black !== usuario.uid) return;

      const corUsuario =
        atual.players.white === usuario.uid ? "w" : "b";

      const vez = atual.game.fen.split(" ")[1];

      // Só é possível desfazer o próprio último lance.
      if (vez === corUsuario) return;

      const adversario =
        atual.players.white === usuario.uid
          ? atual.players.black
          : atual.players.white;

      if (!adversario) return;

      atual.undo = {
        requester: usuario.uid,
        recipient: adversario,
        status: "pending",
        createdAt: Date.now(),
        version: atual.game.version
      };

      return atual;
    });

    if (!resultado.committed) {
      throw new Error("Não foi possível solicitar o desfazer.");
    }
  }

  async function responderDesfazer(aceitar) {
    if (!referencia || !usuario) {
      throw new Error("Partida não conectada.");
    }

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
    if (!referencia || !usuario) {
      throw new Error("Partida não conectada.");
    }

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

  function obterPresencaRef() {
    if (!referencia || !corJogador) return null;

    return referencia.child(
      "presence/" + (corJogador === "w" ? "white" : "black")
    );
  }

  async function sair() {
    const ref = referencia;
    const presenca = obterPresencaRef();

    if (listener) {
      listener.off();
      listener = null;
    }

    estadoAtual = null;
    codigoSala = null;
    referencia = null;
    corJogador = null;

    if (presenca) {
      try {
        await presenca.onDisconnect().cancel();
      } catch (erro) {
        console.error("Erro ao cancelar presença:", erro);
      }
    }

    if (ref) {
      try {
        await ref.remove();
      } catch (erro) {
        console.error("Erro ao remover a sala:", erro);
      }
    }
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
