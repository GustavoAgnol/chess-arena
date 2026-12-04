/* =====================================
   CHESS ARENA — EFEITOS SONOROS
   Sons gerados via Web Audio (sem arquivos)
   ===================================== */

const ChessSounds = (() => {

  const STORAGE_KEY = "chess-arena-sound";

  let contexto = null;
  let habilitado = true;

  try {
    habilitado = localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    habilitado = true;
  }

  function garantirContexto() {
    if (!contexto) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      contexto = new AudioCtx();
    }

    if (contexto.state === "suspended") {
      contexto.resume().catch(() => {});
    }

    return contexto;
  }

  function tocarNota({ freq, inicio = 0, duracao = 0.12, tipo = "sine", volume = 0.16, deslize = null }) {
    const ctx = garantirContexto();
    if (!ctx) return;

    const t0 = ctx.currentTime + inicio;
    const osc = ctx.createOscillator();
    const ganho = ctx.createGain();

    osc.type = tipo;
    osc.frequency.setValueAtTime(freq, t0);

    if (deslize) {
      osc.frequency.exponentialRampToValueAtTime(deslize, t0 + duracao);
    }

    ganho.gain.setValueAtTime(0.0001, t0);
    ganho.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
    ganho.gain.exponentialRampToValueAtTime(0.0001, t0 + duracao);

    osc.connect(ganho).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duracao + 0.03);
  }

  function tocarRuido({ duracao = 0.12, volume = 0.14 }) {
    const ctx = garantirContexto();
    if (!ctx) return;

    const amostras = Math.floor(ctx.sampleRate * duracao);
    const buffer = ctx.createBuffer(1, amostras, ctx.sampleRate);
    const dados = buffer.getChannelData(0);

    for (let i = 0; i < amostras; i++) {
      dados[i] = (Math.random() * 2 - 1) * (1 - i / amostras);
    }

    const fonte = ctx.createBufferSource();
    const filtro = ctx.createBiquadFilter();
    const ganho = ctx.createGain();

    filtro.type = "bandpass";
    filtro.frequency.value = 1400;
    ganho.gain.value = volume;

    fonte.buffer = buffer;
    fonte.connect(filtro).connect(ganho).connect(ctx.destination);
    fonte.start();
  }

  const efeitos = {
    click() {
      tocarNota({ freq: 620, duracao: 0.05, tipo: "triangle", volume: 0.06 });
    },
    move() {
      tocarNota({ freq: 340, deslize: 250, duracao: 0.1, tipo: "sine", volume: 0.12 });
    },
    capture() {
      tocarRuido({ duracao: 0.13, volume: 0.13 });
      tocarNota({ freq: 180, deslize: 120, duracao: 0.14, tipo: "square", volume: 0.08 });
    },
    check() {
      tocarNota({ freq: 880, duracao: 0.1, tipo: "triangle", volume: 0.12 });
      tocarNota({ freq: 1180, inicio: 0.09, duracao: 0.12, tipo: "triangle", volume: 0.12 });
    },
    win() {
      [523, 659, 784, 1047].forEach((freq, i) => {
        tocarNota({ freq, inicio: i * 0.1, duracao: 0.22, tipo: "triangle", volume: 0.14 });
      });
    },
    lose() {
      [392, 330, 262].forEach((freq, i) => {
        tocarNota({ freq, inicio: i * 0.12, duracao: 0.24, tipo: "sine", volume: 0.12 });
      });
    },
    draw() {
      tocarNota({ freq: 440, duracao: 0.16, tipo: "triangle", volume: 0.11 });
      tocarNota({ freq: 440, inicio: 0.18, duracao: 0.18, tipo: "triangle", volume: 0.11 });
    }
  };

  function play(nome) {
    if (!habilitado) return;
    const efeito = efeitos[nome];
    if (efeito) {
      try {
        efeito();
      } catch (erro) {
        console.error("ChessSounds:", erro);
      }
    }
  }

  function atualizarBotao() {
    const botao = document.getElementById("sound-toggle");
    if (!botao) return;

    botao.classList.toggle("is-muted", !habilitado);
    botao.setAttribute("aria-pressed", String(habilitado));
    botao.setAttribute(
      "aria-label",
      habilitado ? "Desativar efeitos sonoros" : "Ativar efeitos sonoros"
    );
    botao.title = habilitado ? "Som ligado" : "Som desligado";
  }

  function toggle() {
    habilitado = !habilitado;

    try {
      localStorage.setItem(STORAGE_KEY, habilitado ? "on" : "off");
    } catch {
      /* armazenamento indisponível */
    }

    atualizarBotao();
    if (habilitado) play("click");
    return habilitado;
  }

  function init() {
    atualizarBotao();

    const botao = document.getElementById("sound-toggle");
    if (botao) {
      botao.addEventListener("click", toggle);
    }

    // Desbloqueia o áudio na primeira interação do usuário.
    const desbloquear = () => garantirContexto();
    document.addEventListener("pointerdown", desbloquear, { once: true });
    document.addEventListener("keydown", desbloquear, { once: true });

    // Clique sutil em botões.
    document.addEventListener("click", event => {
      const alvo = event.target?.closest?.("button");
      if (alvo && alvo.id !== "sound-toggle") play("click");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  return {
    play,
    toggle,
    isEnabled: () => habilitado
  };

})();

window.ChessSounds = ChessSounds;
