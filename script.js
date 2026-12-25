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
// GERENCIAMENTO DE FIM DE JOGO
// =====================================
function processarFimDeJogo() {
  if (resultadoProcessado) return;
  
  let resultado = "empate";
  if (jogo.in_checkmate()) {
    // Se for o turno do oponente, o jogador atual ganhou
    // Nota: 'minhaCor' deve ser a cor do jogador humano
    const corJogador = typeof minhaCor !== 'undefined' ? minhaCor : 'w';
    resultado = (jogo.turn() !== corJogador) ? "vitoria" : "derrota";
  }
  
  if (typeof Ranked !== 'undefined') {
    Ranked.registrarResultado(resultado, !onlineMode);
  }
  
  resultadoProcessado = true;
}
