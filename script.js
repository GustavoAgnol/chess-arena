let jogo = new Chess();

const tabuleiro = document.getElementById("board");
const status = document.getElementById("game-status");
const mensagem = document.getElementById("message");
const historico = document.getElementById("history");

let selecionada = null;
let movimentosPossiveis = [];
let tabuleiroInvertido = false;
let ultimaJogada = null;
let pensandoBot = false;

let assinaturaPartida = null;
let resultadoProcessado = false;

let onlineMode = false;
let onlineColor = null;
let onlineVersion = 0;
let ultimoTotalOnline = 0;
let processandoOnline = false;

const camadaPecas = document.createElement("div");
camadaPecas.className = "piece-layer";

const pecasDOM = new Map();

const classificacoesJogadas = new Map();

// =====================================
// LIVRO DE ABERTURAS
// =====================================

const livroAberturas = [
  "e4 e5 Nf3 Nc6 Bc4 Bc5",
  "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6",
  "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6",
  "e4 e6 d4 d5 Nc3 Bb4",
  "e4 c6 d4 d5 Nc3 dxe4 Nxe4",
  "e4 e5 Nf3 Nc6 d4 exd4 Nxd4",
  "e4 e5 Nf3 Nf6",
  "e4 d5 exd5 Qxd5 Nc3 Qa5",
  "d4 d5 c4 e6 Nc3 Nf6",
  "d4 d5 c4 c6 Nf3 Nf6 Nc3",
  "d4 d5 Bf4 Nf6 e3 e6 Nf3",
  "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6",
  "c4 e5 Nc3 Nf6",
  "Nf3 d5 c4",
  "e4 d6 d4 Nf6 Nc3 g6",
  "e4 e5 Nc3 Nf6"
];

function ehLanceDeLivro(numeroJogada) {
  const historico = jogo.history().slice(0, numeroJogada);

  return livroAberturas.some(linha => {
    const lances = linha.split(" ");

    return historico.length <= lances.length &&
      historico.every((lance, i) => lance === lances[i]);
  });
}


const simbolos = {
  w: {
    k: "white_king.png",
    q: "white_queen.png",
    r: "white_rook.png",
    b: "white_bishop.png",
    n: "white_knight.png",
    p: "white_pawn.png"
  },
  b: {
    k: "black_king.png",
    q: "black_queen.png",
    r: "black_rook.png",
    b: "black_bishop.png",
    n: "black_knight.png",
    p: "black_pawn.png"
  }
};
// =====================================
// CONEXÃO COM STOCKFISH
// =====================================

let motor;
let motorPronto = false;
let filaMotor = Promise.resolve();

try {
  motor = new Worker("./engine/stockfish-19-lite-single.js");

  motor.onmessage = event => {
    const linha = event.data;

    if (linha === "uciok") {
      motor.postMessage("isready");
    }

    if (linha === "readyok") {
      motorPronto = true;
      console.log("Chess Arena: Stockfish pronto!");
    }
  };

  motor.onerror = erro => {
    console.error("Erro ao carregar Stockfish:", erro);
    mensagem.textContent = "Não foi possível carregar o motor de xadrez.";
  };

  motor.postMessage("uci");

} catch (erro) {
  console.error("Erro ao iniciar Stockfish:", erro);
}

const niveisBot = {
  novato: 1320,
  facil: 1600,
  medio: 1900,
  dificil: 2200,
  especialista: 2850
};

// Pedir uma análise ao Stockfish


function buscarNoMotor(fen, profundidade = 14, forca = null) {
  const tarefa = () => new Promise(resolve => {
    if (!motorPronto) {
      resolve(null);
      return;
    }

    let melhorPontuacao = 0;

    if (forca) {
      motor.postMessage("setoption name UCI_LimitStrength value true");
      motor.postMessage("setoption name UCI_Elo value " + forca);
    } else {
      motor.postMessage("setoption name UCI_LimitStrength value false");
    }

    const receberMensagem = event => {
      const linha = event.data;

      if (linha.startsWith("info ") && linha.includes(" score ")) {
        const resultado = linha.match(
          /score (cp|mate) (-?\d+)/
        );

        if (resultado) {
          const tipo = resultado[1];
          const valor = Number(resultado[2]);

          melhorPontuacao = tipo === "mate"
            ? (valor > 0 ? 100000 : -100000)
            : valor;
        }
      }

      if (linha.startsWith("bestmove")) {
        motor.removeEventListener("message", receberMensagem);

        if (forca) {
          motor.postMessage("setoption name UCI_LimitStrength value false");
        }

        resolve({
          pontuacao: melhorPontuacao,
          melhorJogada: linha.split(" ")[1]
        });
      }
    };

    motor.addEventListener("message", receberMensagem);

    motor.postMessage("position fen " + fen);
    motor.postMessage("go depth " + profundidade);
  });

  filaMotor = filaMotor.then(tarefa, tarefa);
  return filaMotor;
}



// Converter avaliação para a perspectiva das brancas
function pontuacaoBrancas(resultado, fen) {
  if (!resultado) return 0;

  const pontuacao = resultado.pontuacao;
  const vez = fen.split(" ")[1];

  return vez === "w" ? pontuacao : -pontuacao;
}

// =====================================
// AVALIAÇÃO DAS JOGADAS
// =====================================

function salvarClassificacao(numero, classificacao) {

  classificacoesJogadas.set(numero, classificacao);

  atualizarHistorico();

  if (onlineMode) {
    ChessOnline.salvarClassificacao(
      numero,
      classificacao
    ).catch(console.error);
  }
}

async function avaliarJogada(fenAntes, fenDepois, corJogador, numeroJogada) {
  // Primeiro, verificar se o lance é de abertura
  console.log("AVALIAÇÃO INICIADA:", numeroJogada, fenDepois);
  if (ehLanceDeLivro(numeroJogada)) {
    salvarClassificacao(numeroJogada, "Livro");
    return;
  }

  // Verificar se o lance terminou a partida em xeque-mate
  const jogoDepois = new Chess(fenDepois);

  if (jogoDepois.in_checkmate()) {
    salvarClassificacao(numeroJogada, "Xeque-mate");
    return;
  }

  if (!motorPronto) return;

  // Analisar a posição antes e depois do lance
  const antes = await buscarNoMotor(fenAntes, 14);
  const depois = await buscarNoMotor(fenDepois, 14);

  if (!antes || !depois) return;

  // Converter as avaliações para a perspectiva das brancas
  const avaliacaoAntes = pontuacaoBrancas(antes, fenAntes);
  const avaliacaoDepois = pontuacaoBrancas(depois, fenDepois);

  // Calcular quanto o jogador perdeu com seu lance
  const perda = corJogador === "w"
    ? avaliacaoAntes - avaliacaoDepois
    : avaliacaoDepois - avaliacaoAntes;

  const perdaCentipeoes = Math.max(0, perda);

  let classificacao;

  if (perdaCentipeoes <= 10) {
    classificacao = "Excelente";
  } else if (perdaCentipeoes <= 30) {
    classificacao = "Boa";
  } else if (perdaCentipeoes <= 70) {
    classificacao = "Imprecisão";
  } else if (perdaCentipeoes <= 130) {
    classificacao = "Erro";
  } else {
    classificacao = "Capivarada";
  }

  salvarClassificacao(numeroJogada, classificacao);
}
// =====================================
// CRIAÇÃO DO TABULEIRO
// =====================================

function criarTabuleiro() {
  tabuleiro.innerHTML = "";
  pecasDOM.clear();

  for (let linha = 0; linha < 8; linha++) {
    for (let coluna = 0; coluna < 8; coluna++) {
      const casa = document.createElement("div");

      casa.classList.add("square");

      const letra = "abcdefgh"[coluna];
      const numero = 8 - linha;
      const nomeCasa = letra + numero;

      casa.dataset.square = nomeCasa;

      if ((linha + coluna) % 2 === 0) {
        casa.classList.add("light");
      } else {
        casa.classList.add("dark");
      }

      casa.addEventListener("click", () => {
        clicarCasa(nomeCasa);
      });

      casa.addEventListener("dragover", event => {
        event.preventDefault();
      });

      casa.addEventListener("drop", event => {
        event.preventDefault();

        const origem = event.dataTransfer.getData("text");

        if (origem) {
          moverPeca(origem, nomeCasa);
        }
      });

      tabuleiro.appendChild(casa);
    }
  }

  tabuleiro.appendChild(camadaPecas);
}

// =====================================
// DESENHAR PEÇAS
// =====================================

function desenharPecas() {
  const casasOcupadas = new Set();

  for (let linha = 0; linha < 8; linha++) {
    for (let coluna = 0; coluna < 8; coluna++) {
      const nome = "abcdefgh"[coluna] + (8 - linha);
      const peca = jogo.get(nome);

      if (!peca) continue;

      casasOcupadas.add(nome);

      let elemento = pecasDOM.get(nome);

      if (!elemento) {
        elemento = document.createElement("span");
        elemento.className = "piece";
        elemento.draggable = true;
        elemento.dataset.square = nome;
        elemento.innerHTML = '<span class="move-count"></span>';

        elemento.addEventListener("dragstart", event => {
          if (pensandoBot || processandoOnline) {
            event.preventDefault();
            return;
          }

          const casaAtual = elemento.dataset.square;
          const pecaAtual = jogo.get(casaAtual);

          if (onlineMode && (!pecaAtual ||
              pecaAtual.color !== onlineColor ||
              jogo.turn() !== onlineColor)) {
            event.preventDefault();
            return;
          }

          event.dataTransfer.setData("text", casaAtual);
          selecionada = casaAtual;

          mostrarMovimentos(casaAtual);

          elemento.addEventListener("drop", event => {
            event.preventDefault();
            const origem = event.dataTransfer.getData("text");
            if (origem) {
              moverPeca(origem, evento.target.dataset.square);
            }
          });
        });

        elemento.addEventListener("click", event => {
          event.stopPropagation();
          clicarCasa(elemento.dataset.square);
        });

        camadaPecas.appendChild(elemento);
        pecasDOM.set(nome, elemento);
      }

      elemento.dataset.square = nome;
     let imagem = elemento.querySelector("img");

if (!imagem) {
  elemento.innerHTML = '<img class="piece-image" draggable="false">';
  imagem = elemento.querySelector("img");
}

imagem.src = simbolos[peca.color][peca.type];
imagem.alt = `${peca.color === "w" ? "Branca" : "Preta"} - ${peca.type}`;

      elemento.classList.toggle("white-piece", peca.color === "w");
      elemento.classList.toggle("black-piece", peca.color === "b");

      const colunaVis = tabuleiroInvertido ? 7 - coluna : coluna;
      const linhaVis = tabuleiroInvertido ? 7 - linha : linha;

      elemento.style.transform =
        `translate(${colunaVis * 100}%, ${linhaVis * 100}%)`;
    }
  }

  for (const [casa, elemento] of pecasDOM) {
    if (!casasOcupadas.has(casa)) {
      elemento.remove();
      pecasDOM.delete(casa);
    }
  }
}

// =====================================
// DESENHAR TABULEIRO
// =====================================

function desenharTabuleiro() {
  const casas = document.querySelectorAll(".square");

  casas.forEach(casa => {
    const nome = casa.dataset.square;
    const peca = jogo.get(nome);

    casa.innerHTML = "";

    casa.classList.remove("selected", "last-move", "in-check", "checkmate");

    if (nome[0] === "a") {
      const coordenada = document.createElement("span");
      coordenada.className = "coordinates";
      coordenada.textContent = nome[1];
      casa.appendChild(coordenada);
    }

    if (nome[1] === "1") {
      const coordenada = document.createElement("span");
      coordenada.className = "coordinates";
      coordenada.textContent = nome[0];
      casa.appendChild(coordenada);
    }

    if (
      ultimaJogada &&
      (nome === ultimaJogada.from || nome === ultimaJogada.to)
    ) {
      casa.classList.add("last-move");
    }

    if (nome === selecionada) {
      casa.classList.add("selected");
    }

    const movimento = movimentosPossiveis.find(m => m.to === nome);

    if (movimento) {
      const marcador = document.createElement("div");

      marcador.className = peca
        ? "capture-dot"
        : "move-dot";

      casa.appendChild(marcador);
    }
  });
 if (jogo.in_check()) {
  const tabuleiroAtual = jogo.board();
  const colunas = "abcdefgh";
  let casaRei = null;

  for (let linha = 0; linha < 8; linha++) {
    for (let coluna = 0; coluna < 8; coluna++) {
      const peca = tabuleiroAtual[linha][coluna];

      if (peca && peca.type === "k" && peca.color === jogo.turn()) {
        const nomeCasa = colunas[coluna] + (8 - linha);

        casaRei = document.querySelector(
          `.square[data-square="${nomeCasa}"]`
        );

        break;
      }
    }

    if (casaRei) break;
  }

  if (casaRei) {
    casaRei.classList.add("in-check");

    if (jogo.in_checkmate()) {
      casaRei.classList.add("checkmate");
    }
  }
}
  desenharPecas();
  atualizarInformacoes();
}

// =====================================
// SELEÇÃO DE PEÇAS
// =====================================

function clicarCasa(casa) {
  if (pensandoBot || processandoOnline) return;

  if (onlineMode) {
    if (jogo.turn() !== onlineColor) return;
  } else if (jogo.turn() === "b") {
    return;
  }

  const peca = jogo.get(casa);

  if (selecionada === casa) {
    selecionada = null;
    movimentosPossiveis = [];
    desenharTabuleiro();
    return;
  }

  if (peca && peca.color === jogo.turn()) {
    mostrarMovimentos(casa);
    return;
  }

  if (selecionada) {
    moverPeca(selecionada, casa);
  }
}

function mostrarMovimentos(casa) {
  // Esconder todos os indicadores antes de mostrar o novo
  document.querySelectorAll(".move-count").forEach(el => {
    el.style.opacity = "0";
    el.textContent = "";
  });

  selecionada = casa;

  movimentosPossiveis = jogo.moves({
    square: casa,
    verbose: true
  });

  // Atualizar indicador de contagem de lances da peça selecionada
  const pecaEl = document.querySelector(`.piece[data-square="${casa}"]`);
  if (pecaEl) {
    const countEl = pecaEl.querySelector(".move-count");
    if (countEl) {
      countEl.textContent = movimentosPossiveis.length;
      countEl.style.opacity = "1";
    }
  }
desenharTabuleiro();
}

// =====================================
// MOVIMENTAR PEÇAS
// =====================================

async function moverPeca(origem, destino, movimentoDoBot = false) {
  if (onlineMode && !movimentoDoBot) {

    if (processandoOnline) return;

    if (jogo.turn() !== onlineColor) {
      mensagem.textContent = "Aguarde sua vez de jogar.";
      return;
    }

    processandoOnline = true;

    try {
      await ChessOnline.jogar(origem, destino, "q");
    } catch (erro) {
      mensagem.textContent = erro.message;
    } finally {
      processandoOnline = false;
    }

    return;
  }

  const fenAntes = jogo.fen();
  const corJogador = jogo.turn();

  let movimento;

  try {
    movimento = jogo.move({
      from: origem,
      to: destino,
      promotion: "q"
    });

    if (!movimento) {
      mensagem.textContent = "Movimento inválido. Escolha uma casa destacada.";
      return;
    }
  } catch (erro) {
    mensagem.textContent = "Esse movimento não é permitido.";
    return;
  }

  const fenDepois = jogo.fen();
  const numeroJogada = jogo.history().length;

  classificacoesJogadas.set(numeroJogada, "Analisando...");

  // Atualizar última jogada
  ultimaJogada = movimento;
  selecionada = null;
  movimentosPossiveis = [];

  desenharTabuleiro();

  if (movimento.captured) {
    window.ChessSounds?.play("capture");
  } else {
    window.ChessSounds?.play("move");
  }

  if (jogo.in_check() && !jogo.game_over()) {
    window.ChessSounds?.play("check");
  }

  // Criar espaço para a classificação
  avaliarJogada(fenAntes, fenDepois, corJogador, numeroJogada);

  if (
    !onlineMode &&
    jogo.turn() === "b" &&
    !jogo.game_over()
  ) {
    setTimeout(jogadaBot, 300);
  }
}

// =====================================
// BOT COM STOCKFISH
// =====================================

async function jogadaBot() {
  if (jogo.turn() !== "b" || jogo.game_over() || pensandoBot) return;

  if (!motorPronto) {
    mensagem.textContent = "Aguardando o Stockfish carregar...";
    setTimeout(jogadaBot, 1000);
    return;
  }

  pensandoBot = true;
  mensagem.textContent = "O Stockfish está pensando...";

  const nivel = document.getElementById("bot-level").value;
  const forca = niveisBot[nivel] || niveisBot.medio;

  const resultado = await buscarNoMotor(jogo.fen(), 12, forca);

  pensandoBot = false;

  if (!resultado || !resultado.melhorJogada || jogo.turn() !== "b") {
    return;
  }

  const jogada = resultado.melhorJogada;

  const origem = jogada.substring(0, 2);
  const destino = jogada.substring(2, 4);

  await moverPeca(origem, destino, true);
}

// =====================================
// INFORMAÇÕES DA PARTIDA
// =====================================

function novaAssinaturaBot() {
  const aleatorio = (window.crypto && typeof crypto.randomUUID === "function")
    ? crypto.randomUUID()
    : Date.now() + "-" + Math.random().toString(16).slice(2);

  assinaturaPartida = "bot:" + aleatorio;
  resultadoProcessado = false;
}

function verificarFimDeJogo() {
  if (resultadoProcessado) return;

  const mate = jogo.in_checkmate();
  const empate = jogo.in_draw();

  if (!mate && !empate) return;

  let resultado;

  if (empate) {
    resultado = "empate";
  } else {
    const vencedor = jogo.turn() === "w" ? "b" : "w";

    if (onlineMode) {
      resultado = vencedor === onlineColor ? "vitoria_humano" : "derrota";
    } else {
      resultado = vencedor === "w" ? "vitoria_bot" : "derrota";
    }
  }

  resultadoProcessado = true;

  const assinatura = onlineMode
    ? "online:" + (ChessOnline.obterCodigo?.() || "sala") + ":" + jogo.history().length
    : assinaturaPartida;

  window.Ranked?.processarFimDeJogo({ assinatura, resultado });
}

function atualizarInformacoes() {
  const vez = jogo.turn() === "w" ? "Brancas" : "Pretas";

  status.textContent = vez + " jogam";

  document.getElementById("white-status").textContent =
    jogo.turn() === "w" ? "Sua vez!" : "Aguardando...";

  document.getElementById("black-status").textContent =
    jogo.turn() === "b" ? "Pensando..." : "Aguardando...";

  if (jogo.in_checkmate()) {
    status.textContent = "Xeque-mate!";
    mensagem.textContent =
      "Fim de jogo! " +
      (jogo.turn() === "w" ? "Pretas" : "Brancas") +
      " venceram.";
  } else if (jogo.in_draw()) {
    status.textContent = "Empate!";
    mensagem.textContent = "A partida terminou empatada.";
  } else if (jogo.in_check()) {
    mensagem.textContent = "Xeque! O rei está ameaçado.";
  } else if (!pensandoBot) {
    mensagem.textContent = "Selecione uma peça e escolha seu destino.";
  }

  verificarFimDeJogo();

  atualizarHistorico();
}

// =====================================
// HISTÓRICO
// =====================================


function atualizarHistorico() {
  historico.innerHTML = "";

  const jogadas = jogo.history();

  for (let i = 0; i < jogadas.length; i += 2) {
    const numero = document.createElement("span");
    numero.className = "move-number";
    numero.textContent = (i / 2 + 1) + ".";

    const branca = document.createElement("span");
    branca.className = "move";
    const classificacaoBranca = classificacoesJogadas.get(i + 1);
    branca.textContent = jogadas[i] +
      (classificacaoBranca ? " • " + classificacaoBranca : "");

    const preta = document.createElement("span");
    preta.className = "move";

    if (jogadas[i + 1]) {
      const classificacaoPreta = classificacoesJogadas.get(i + 2);
      preta.textContent = jogadas[i + 1] +
        (classificacaoPreta ? " • " + classificacaoPreta : "");
    } else {
      preta.textContent = "";
    }

    historico.appendChild(numero);
    historico.appendChild(branca);
    historico.appendChild(preta);
  }
}
// =======================================


window.aplicarEstadoOnline = function(sala) {

  if (!sala || !sala.game) return;

  const uid = ChessOnline.obterUsuario?.()?.uid;

  const movimentos = sala.game.moves || [];

  const partida = new Chess();

  const undoPendente =
    !!sala.undo && sala.undo.status === "pending";

  const souDestinatario = undoPendente && sala.undo.recipient === uid;
  const souRequerente = undoPendente && sala.undo.requester === uid;

  document.getElementById("cancel-undo").hidden = !souRequerente;

  for (const uci of movimentos) {
    const resultado = partida.move({
      from: uci.substring(0, 2),
      to: uci.substring(2, 4),
      promotion: uci.substring(4) || "q"
    });

    if (!resultado) {
      mensagem.textContent =
        "Erro ao reconstruir a partida online.";
      return;
    }
  }

  const totalAnterior = ultimoTotalOnline;

  jogo = partida;
  onlineVersion = sala.game.version || 0;

  ultimaJogada = jogo.history({ verbose: true }).slice(-1)[0] || null;

  classificacoesJogadas.clear();

  const classificacoes = sala.game.classifications || {};

  Object.entries(classificacoes).forEach(([numero, valor]) => {
    classificacoesJogadas.set(Number(numero), valor);
  });

  selecionada = null;
  movimentosPossiveis = [];

  ultimoTotalOnline = movimentos.length;

  if (movimentos.length > totalAnterior) {
    if (ultimaJogada?.captured) {
      window.ChessSounds?.play("capture");
    } else {
      window.ChessSounds?.play("move");
    }

    if (jogo.in_check() && !jogo.game_over()) {
      window.ChessSounds?.play("check");
    }
  }

  desenharTabuleiro();

  const aguardando = sala.status === "waiting";

  const corAdversaria = onlineColor === "w" ? "black" : "white";
  const adversarioOnline =
    !sala.presence || sala.presence[corAdversaria] !== false;

  document.getElementById("room-message").textContent =
    aguardando
      ? "Aguardando o segundo jogador..."
      : adversarioOnline
        ? "Os dois jogadores estão conectados à sala."
        : "Adversário desconectado. Aguardando o retorno...";

  document.getElementById("black-status").textContent =
    !sala.players.black
      ? "Aguardando adversário..."
      : jogo.turn() === "b"
        ? (onlineColor === "b" ? "Sua vez!" : "Jogando...")
        : "Aguardando...";

  document.getElementById("white-status").textContent =
    !sala.players.white
      ? "Aguardando adversário..."
      : jogo.turn() === "w"
        ? (onlineColor === "w" ? "Sua vez!" : "Jogando...")
        : "Aguardando...";

  const areaUndo = document.getElementById("undo-request");
  const mensagemUndo = document.getElementById("undo-message");
  const aceitarUndo = document.getElementById("accept-undo");
  const recusarUndo = document.getElementById("reject-undo");

  if (undoPendente) {
    areaUndo.hidden = false;

    if (souDestinatario) {
      mensagemUndo.textContent =
        "Seu adversário solicitou desfazer a última jogada.";

      aceitarUndo.hidden = false;
      recusarUndo.hidden = false;
    } else {
      mensagemUndo.textContent =
        "Aguardando resposta do adversário ao pedido de desfazer.";

      aceitarUndo.hidden = true;
      recusarUndo.hidden = true;
    }
  } else {
    areaUndo.hidden = true;
  }

  // Analisar somente o último lance feito pelo próprio jogador.
  if (
    movimentos.length > 0 &&
    movimentos.length > totalAnterior &&
    onlineColor === (movimentos.length % 2 === 1 ? "w" : "b")
  ) {
    const numero = movimentos.length;

    if (!classificacoesJogadas.has(numero)) {

      const antes = new Chess();

      movimentos.slice(0, -1).forEach(uci => {
        antes.move({
          from: uci.substring(0, 2),
          to: uci.substring(2, 4),
          promotion: uci.substring(4) || "q"
        });
      });

      classificacoesJogadas.set(numero, "Analisando...");

      atualizarHistorico();

      avaliarJogada(
        antes.fen(),
        jogo.fen(),
        onlineColor,
        numero
      );
    }
  }
};



// =====================================
// BOTÕES
// =====================================

document.getElementById("restart").addEventListener("click", async () => {
  
  if (onlineMode) {
    await ChessOnline.sair();
    resetParaLobby();
    document.getElementById("lobby-message").textContent =
      "Crie uma nova sala para começar outra partida.";
    return;
  }

  jogo.reset();
  novaAssinaturaBot();

  pensandoBot = false;
  selecionada = null;
  movimentosPossiveis = [];
  ultimaJogada = null;

  desenharTabuleiro();
});

document.getElementById("undo").addEventListener("click", async () => {

  if (pensandoBot || processandoOnline) return;

  if (onlineMode) {
    try {
      await ChessOnline.solicitarDesfazer();

      mensagem.textContent =
        "Solicitação enviada ao adversário.";

    } catch (erro) {
      mensagem.textContent = erro.message;
    }

    return;
  }

  // Modo contra o Bot: desfazer a rodada normalmente.
  if (jogo.history().length >= 2) {
    jogo.undo();
    jogo.undo();
  } else {
    jogo.undo();
  }

  const historicoCompleto = jogo.history({ verbose: true });

  ultimaJogada = historicoCompleto.length
    ? historicoCompleto[historicoCompleto.length - 1]
    : null;

  selecionada = null;
  movimentosPossiveis = [];

  desenharTabuleiro();
});

document.getElementById("accept-undo").addEventListener(
  "click",
  async () => {
    try {
      await ChessOnline.responderDesfazer(true);
    } catch (erro) {
      mensagem.textContent = erro.message;
    }
  }
);

document.getElementById("reject-undo").addEventListener(
  "click",
  async () => {
    try {
      await ChessOnline.responderDesfazer(false);
    } catch (erro) {
      mensagem.textContent = erro.message;
    }
  }
);

document.getElementById("cancel-undo").addEventListener(
  "click",
  async () => {
    try {
      await ChessOnline.cancelarDesfazer();
    } catch (erro) {
      mensagem.textContent = erro.message;
    }
  }
);

document.getElementById("cancel-undo").hidden = true;

document.getElementById("flip").addEventListener("click", () => {
  definirOrientacao(!tabuleiroInvertido);
  desenharTabuleiro();
});
// =====================================


const lobby = document.getElementById("lobby");
const gameArea = document.getElementById("game-area");
const roomInfo = document.getElementById("room-info");

function indiceNaturalCasa(casa) {
  const nome = casa.dataset.square;
  const arquivo = "abcdefgh".indexOf(nome[0]);
  const rank = Number(nome[1]);

  return (8 - rank) * 8 + arquivo;
}

function definirOrientacao(invertido) {
  tabuleiroInvertido = invertido;

  const casas = [...document.querySelectorAll(".square")]
    .sort((a, b) => indiceNaturalCasa(a) - indiceNaturalCasa(b));

  const ordenadas = invertido ? casas.slice().reverse() : casas;

  ordenadas.forEach(casa => {
    tabuleiro.appendChild(casa);
  });

  tabuleiro.appendChild(camadaPecas);
}

function resetParaLobby(mostrarLobby = true) {
  onlineMode = false;
  onlineColor = null;
  ultimoTotalOnline = 0;
  processandoOnline = false;
  pensandoBot = false;
  resultadoProcessado = false;
  assinaturaPartida = null;

  lobby.hidden = !mostrarLobby;
  roomInfo.hidden = true;
  gameArea.hidden = true;

  document.getElementById("undo-request").hidden = true;
  document.getElementById("room-code").value = "";
  document.getElementById("lobby-message").textContent = "";
}

// Mensagens disparadas pelo sistema de ranking após salvar o resultado.
window.aoRegistrarPontuacao = (resultado, pontos) => {
  const rotulo = resultado === "empate"
    ? "Empate"
    : resultado === "derrota"
      ? "Derrota"
      : "Vitória";

  mensagem.textContent =
    `${rotulo} registrado: +${pontos} ponto${pontos === 1 ? "" : "s"}.`;
};

window.aoFalharPontuacao = (erro) => {
  console.error("Ranked: não foi possível registrar a pontuação:", erro);
  mensagem.textContent =
    "Não foi possível registrar a pontuação (" + (erro || "erro no servidor") +
    "). Verifique a conexão e tente novamente.";
};

// Volta ao lobby mantendo a sessão (não faz logout).
document.getElementById("back-to-lobby").addEventListener("click", async () => {
  if (onlineMode) {
    try {
      await ChessOnline.sair();
    } catch (erro) {
      console.error("Erro ao sair da sala:", erro);
    }
  }

  resetParaLobby(true);

  await window.Ranked?.carregarPerfil?.();
  window.Ranked?.carregarLeaderboard?.();
});

window.aoEncerrarSalaOnline = function() {
  Promise.resolve(ChessOnline.sair()).catch(() => {});

  resetParaLobby();
  document.getElementById("lobby-message").textContent =
    "A sala foi encerrada pelo outro jogador.";
};

document.getElementById("leave-room").addEventListener("click", async () => {
  try {
    await ChessOnline.sair();
  } catch (erro) {
    console.error("Erro ao sair da sala:", erro);
  }

  resetParaLobby();
});

function mostrarPartida(codigo, cor) {

  onlineMode = true;
  onlineColor = cor;
  resultadoProcessado = false;
  assinaturaPartida = null;

  lobby.hidden = true;
  roomInfo.hidden = false;
  gameArea.hidden = false;

  document.getElementById("room-display").textContent = codigo;

  document.getElementById("message").textContent =
    cor === "w"
      ? "Você joga com as brancas."
      : "Você joga com as pretas.";

  definirOrientacao(cor === "b");

  const estadoAtual = ChessOnline.obterEstado();

  if (estadoAtual) {
    aplicarEstadoOnline(estadoAtual);

    // Detectar xeque e xeque-mate após o estado ser aplicado
    const jogoTemp = new Chess(estadoAtual.game.fen);
    if (jogoTemp.in_checkmate()) {
      document.getElementById("message").textContent =
        "Xeque-mate! " +
        (estadoAtual.players.white === ChessOnline.obterUsuario?.()?.uid ? "Pretas" : "Brancas") +
        " venceram.";
    } else if (jogoTemp.in_check()) {
      document.getElementById("message").textContent = "Xeque! O rei está ameaçado.";
    }
  } else {
    desenharTabuleiro();
  }
}

document.getElementById("create-room").addEventListener(
  "click",
  async () => {

    const botao = document.getElementById("create-room");

    try {
      botao.disabled = true;

      const sala = await ChessOnline.criarSala();

      mostrarPartida(sala.codigo, sala.cor);

    } catch (erro) {
      document.getElementById("lobby-message").textContent =
        erro.message;
    } finally {
      botao.disabled = false;
    }
  }
);

document.getElementById("join-room").addEventListener(
  "click",
  async () => {

    const codigo = document.getElementById("room-code").value;

    try {
      const sala = await ChessOnline.entrarSala(codigo);

      mostrarPartida(sala.codigo, sala.cor);

    } catch (erro) {
      document.getElementById("lobby-message").textContent =
        erro.message;
    }
  }
);

document.getElementById("copy-room").addEventListener(
  "click",
  async () => {

    const codigo = ChessOnline.obterCodigo();

    const convite =
      location.origin + location.pathname +
      "?sala=" + codigo;

    try {
      await navigator.clipboard.writeText(convite);

      document.getElementById("room-message").textContent =
        "Link da partida copiado!";
    } catch {
      document.getElementById("room-message").textContent =
        "Código da sala: " + codigo;
    }
  }
);

// Jogar contra o computador
document.getElementById("play-bot").addEventListener(
  "click",
  () => {

    onlineMode = false;
    onlineColor = null;

    lobby.hidden = true;
    roomInfo.hidden = true;
    gameArea.hidden = false;

    jogo.reset();
    novaAssinaturaBot();

    classificacoesJogadas.clear();

    selecionada = null;
    movimentosPossiveis = [];
    ultimaJogada = null;

    document.getElementById("undo-request").hidden = true;

    definirOrientacao(false);

    desenharTabuleiro();
  }
);

// Entrar automaticamente pelo link de convite
const parametros = new URLSearchParams(location.search);
const salaConvite = parametros.get("sala");

if (salaConvite) {
  const codigoConvite = salaConvite.trim().toUpperCase();

  document.getElementById("room-code").value = codigoConvite;

  (async () => {
    try {
      const sala = await ChessOnline.entrarSala(codigoConvite);

      mostrarPartida(sala.codigo, sala.cor);
    } catch (erro) {
      document.getElementById("lobby-message").textContent =
        erro.message;
    }
  })();
}



// =====================================
// INICIAR
// =====================================

criarTabuleiro();
desenharTabuleiro();

// Conectar ao Firebase já na abertura para liberar o modo online.
ChessOnline.conectar().catch(erro => {
  console.error("Falha ao conectar ao Firebase:", erro);
});
