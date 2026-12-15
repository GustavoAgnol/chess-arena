/* =====================================
   CHESS ARENA — SISTEMA RANQUEADO
   Vitória vs humano = 3 pontos
   Vitória vs bot    = 2 pontos
   Empate            = 1 ponto
   Derrota           = 0 ponto
   ===================================== */

const Ranked = (() => {

  const TIERS = [
    { name: "Bronze", min: 0, color: "#cd7f32" },
    { name: "Prata", min: 20, color: "#cbd5e1" },
    { name: "Ouro", min: 60, color: "#f5c451" },
    { name: "Platina", min: 120, color: "#7dd3fc" },
    { name: "Diamante", min: 200, color: "#a78bfa" },
    { name: "Mestre", min: 300, color: "#f472b6" },
    { name: "Grão-Mestre", min: 500, color: "#34d399" }
  ];

  const PONTOS = {
    vitoria_humano: 3,
    vitoria_bot: 2,
    empate: 1,
    derrota: 0
  };

  const STORAGE_GAMES = "chess-arena-ranked-games";

  function carregarJogosPontuados() {
    try {
      const bruto = JSON.parse(localStorage.getItem(STORAGE_GAMES) || "[]");
      return Array.isArray(bruto) ? bruto : [];
    } catch {
      return [];
    }
  }

  const jogosPontuados = new Set(carregarJogosPontuados());

  let perfil = null;
  let usuario = null;

  const $ = id => document.getElementById(id);

  function salvarJogosPontuados() {
    try {
      localStorage.setItem(
        STORAGE_GAMES,
        JSON.stringify([...jogosPontuados].slice(-25))
      );
    } catch (erro) {
      console.error("Ranked: não foi possível salvar o histórico:", erro);
    }
  }

  function tierDe(pontos) {
    const total = Number(pontos) || 0;
    let atual = TIERS[0];
    let proximo = null;

    for (let i = 0; i < TIERS.length; i++) {
      if (total >= TIERS[i].min) {
        atual = TIERS[i];
        proximo = TIERS[i + 1] || null;
      }
    }

    return { atual, proximo };
  }

  function calcularProgresso(pontos) {
    const total = Number(pontos) || 0;
    const { atual, proximo } = tierDe(total);

    if (!proximo) return 100;

    const faixa = proximo.min - atual.min;
    const dentro = total - atual.min;

    return Math.max(0, Math.min(100, (dentro / faixa) * 100));
  }

  function nomeDoUsuario(user) {
    return (
      perfil?.username ||
      user?.user_metadata?.username ||
      (user?.email ? user.email.split("@")[0] : "Jogador")
    );
  }

  function aplicarCorDoTier(elemento, cor) {
    if (elemento) elemento.style.setProperty("--tier-color", cor);
  }

  function render() {
    const pontos = Number(perfil?.points) || 0;
    const { atual, proximo } = tierDe(pontos);
    const progresso = calcularProgresso(pontos);
    const nome = nomeDoUsuario(usuario);

    // Chip do topo
    const chip = $("user-chip");
    if (chip) chip.hidden = !usuario;

    if ($("user-name")) $("user-name").textContent = nome;
    if ($("user-rank")) $("user-rank").textContent = atual.name;
    if ($("user-points")) $("user-points").textContent = pontos;

    aplicarCorDoTier($("user-rank"), atual.color);

    // Card de ranking no lobby
    const card = $("rank-card");
    if (card) {
      card.hidden = !usuario;
      card.style.setProperty("--tier-color", atual.color);
    }

    if ($("rank-name")) $("rank-name").textContent = atual.name;
    if ($("rank-tier-badge")) {
      $("rank-tier-badge").textContent = atual.name;
      $("rank-tier-badge").style.setProperty("--tier-color", atual.color);
    }

    if ($("rank-points")) $("rank-points").textContent = pontos;

    if ($("rank-fill")) {
      $("rank-fill").style.width = progresso + "%";
      $("rank-fill").style.background = atual.color;
    }

    if ($("rank-progress-label")) {
      $("rank-progress-label").textContent = proximo
        ? `${proximo.min - pontos} pts para ${proximo.name}`
        : "Nível máximo alcançado";
    }

    if ($("rank-wins")) $("rank-wins").textContent = Number(perfil?.wins) || 0;
    if ($("rank-draws")) $("rank-draws").textContent = Number(perfil?.draws) || 0;
    if ($("rank-losses")) $("rank-losses").textContent = Number(perfil?.losses) || 0;
    if ($("rank-games")) $("rank-games").textContent = Number(perfil?.games) || 0;
  }

  async function carregarPerfil() {
    const sb = window.chessSupabase;

    if (!sb) {
      perfil = null;
      usuario = null;
      render();
      return null;
    }

    try {
      const { data: auth } = await sb.auth.getUser();
      usuario = auth?.user || null;

      if (!usuario) {
        perfil = null;
        render();
        return null;
      }

      const { data, error } = await sb
        .from("profiles")
        .select("*")
        .eq("id", usuario.id)
        .maybeSingle();

      if (error) {
        console.error("Ranked: erro ao carregar perfil:", error.message);
      }

      perfil = data || null;

      // Fallback: cria o perfil se a trigger ainda não existir.
      if (!perfil) {
        const { data: criado, error: erroCriacao } = await sb
          .from("profiles")
          .upsert(
            { id: usuario.id, username: nomeDoUsuario(usuario) },
            { onConflict: "id" }
          )
          .select()
          .maybeSingle();

        if (erroCriacao) {
          console.error("Ranked: erro ao criar perfil:", erroCriacao.message);
        }

        perfil = criado || null;
      }

      render();
      carregarLeaderboard();
      return perfil;
    } catch (erro) {
      console.error("Ranked: falha inesperada:", erro);
      perfil = null;
      render();
      return null;
    }
  }

  async function carregarLeaderboard() {
    const sb = window.chessSupabase;
    const lista = $("leaderboard-list");
    const vazio = $("leaderboard-empty");

    if (!sb || !lista) return;

    try {
      const { data, error } = await sb
        .from("profiles")
        .select("username, points")
        .order("points", { ascending: false })
        .limit(5);

      if (error) throw error;

      lista.innerHTML = "";

      const jogadores = (data || []).filter(j => Number(j.points) > 0);

      if (!jogadores.length) {
        if (vazio) vazio.hidden = false;
        return;
      }

      if (vazio) vazio.hidden = true;

      jogadores.forEach((jogador, indice) => {
        const item = document.createElement("li");
        item.className = "leaderboard-row";

        const posicao = document.createElement("span");
        posicao.className = "leaderboard-pos";
        posicao.textContent = indice + 1;

        const nome = document.createElement("span");
        nome.className = "leaderboard-name";
        nome.textContent = jogador.username || "Jogador";

        const pontos = document.createElement("span");
        pontos.className = "leaderboard-points";
        pontos.textContent = `${Number(jogador.points) || 0} pts`;

        item.append(posicao, nome, pontos);
        lista.appendChild(item);
      });
    } catch (erro) {
      console.error("Ranked: erro no leaderboard:", erro.message);
      if (vazio) {
        vazio.hidden = false;
        vazio.textContent = "Leaderboard indisponível. Configure a tabela no Supabase.";
      }
    }
  }

  async function registrarResultado(tipo) {
    const sb = window.chessSupabase;
    const pontos = PONTOS[tipo] || 0;

    if (!sb) return { ok: false, erro: "Supabase não conectado." };

    try {
      const { data: auth } = await sb.auth.getUser();
      if (!auth?.user) {
        return { ok: false, erro: "Faça login para registrar pontos." };
      }

      const { data, error } = await sb.rpc("registrar_resultado", {
        tipo
      });

      if (error) {
        console.error("Ranked: erro ao registrar resultado:", error.message);
        return { ok: false, erro: error.message };
      }

      const linha = Array.isArray(data) ? data[0] : data;
      if (linha) perfil = linha;

      render();
      carregarLeaderboard();

      return { ok: true, tipo, pontos };
    } catch (erro) {
      console.error("Ranked: falha ao registrar resultado:", erro);
      return { ok: false, erro: erro?.message || String(erro) };
    }
  }

  async function processarFimDeJogo({ assinatura, resultado }) {
    if (!assinatura || !resultado) return null;

    if (jogosPontuados.has(assinatura)) return null;

    const som = resultado === "empate"
      ? "draw"
      : resultado === "derrota"
        ? "lose"
        : "win";

    if (window.ChessSounds) window.ChessSounds.play(som);

    const resposta = await registrarResultado(resultado);

    if (!resposta.ok) {
      // Só marca como pontuado quando o servidor confirmar, permitindo retry.
      window.aoFalharPontuacao?.(resposta.erro);
      return resposta;
    }

    jogosPontuados.add(assinatura);
    salvarJogosPontuados();

    window.aoRegistrarPontuacao?.(resultado, resposta.pontos);
    return resposta;
  }

  function getPerfil() {
    return perfil;
  }

  function limpar() {
    perfil = null;
    usuario = null;
    render();
  }

  function getTier() {
    return tierDe(Number(perfil?.points) || 0).atual;
  }

  return {
    TIERS,
    PONTOS,
    carregarPerfil,
    carregarLeaderboard,
    registrarResultado,
    processarFimDeJogo,
    getPerfil,
    getTier,
    limpar,
    render
  };

})();

window.Ranked = Ranked;
