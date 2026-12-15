![alt text](assets/image.png)

# ♟️ Chess Arena

> Entre no tabuleiro. Planeje seu movimento. Domine a arena.

**Chess Arena** é um projeto de xadrez digital inspirado na emoção dos jogos competitivos. Desenvolvido para proporcionar partidas estratégicas, uma interface envolvente e uma experiência divertida para jogadores iniciantes e experientes.

![Status](https://img.shields.io/badge/status-em%20desenvolvimento-blue)
![Licença](https://img.shields.io/badge/licença-a%20definir-lightgrey)

## 🎮 Sobre o projeto

O Chess Arena transforma o clássico jogo de xadrez em uma experiência moderna e competitiva. Cada partida é um novo campo de batalha, onde pensamento estratégico, paciência e antecipação fazem toda a diferença.

### 🏆 Objetivos

- Criar partidas de xadrez intuitivas e responsivas
- Oferecer uma interface clara e temática
- Garantir regras consistentes e feedback imediato
- Proporcionar uma experiência divertida em qualquer dispositivo

## ✨ Recursos

- Tabuleiro interativo
- Movimento das peças
- Validação de jogadas
- Destaque visual das posições disponíveis
- Histórico de movimentos
- Detecção de xeque e xeque-mate
- Layout responsivo
- Tema visual inspirado em arenas e competições
- Sistema ranqueado por conta (Supabase) com tiers e leaderboard
- Efeitos sonoros gerados via Web Audio (com botão de mute)
- Emblema SVG próprio e favicon

> Os recursos disponíveis podem variar conforme o estágio atual do desenvolvimento.

## 🧰 Tecnologias

O projeto é 100% estático (HTML + CSS + JavaScript), sem build e sem instalação:

- HTML5, CSS3 e JavaScript puro
- [chess.js](https://github.com/jhlywa/chess.js) para as regras do xadrez
- [Firebase Realtime Database + Auth](https://firebase.google.com/) para o modo online
- [Stockfish 19 Lite (single-thread WASM)](https://github.com/nmrugg/stockfish.js) para o bot e a análise (`engine/`)

## 🏆 Sistema ranqueado

Cada conta acumula pontos e sobe de tier:

| Resultado | Pontos |
| --- | --- |
| Vitória contra outro jogador (online) | **3** |
| Vitória contra o bot | **2** |
| Empate | **1** |
| Derrota | **0** |

Os tiers são: Bronze, Prata, Ouro, Platina, Diamante, Mestre e Grão-Mestre.
O lobby mostra seu progresso e um leaderboard com os 5 melhores jogadores.

### Configuração do ranking no Supabase

1. Abra o **SQL Editor** do seu projeto Supabase.
2. Cole e execute o conteúdo de [`supabase/schema.sql`](supabase/schema.sql).
3. Pronto: a tabela `profiles`, as políticas RLS, a trigger de cadastro e a
   função `registrar_resultado` serão criadas automaticamente.

> O app também tenta criar o perfil no primeiro login, caso a trigger ainda
> não exista. Sem a tabela configurada, o jogo funciona normalmente, mas os
> pontos não são salvos.

## 🚀 Como executar

Não é necessário instalar nada. Basta servir os arquivos estáticos:

```bash
# opção 1
npx http-server -c-1 .

# opção 2 (Python)
python -m http.server 8080
```

Depois abra `http://localhost:8080`.

> Não abra o `index.html` direto como arquivo: o Worker do Stockfish e o Firebase precisam de um servidor HTTP.

### Configuração do Firebase

No [console do Firebase](https://console.firebase.google.com/) do projeto:

1. **Authentication → Sign-in method**: habilite o provedor **Anônimo**.
2. **Authentication → Settings → Authorized domains**: adicione `localhost` e o domínio do site (ex.: `SEU-USUARIO.github.io`).
3. **Realtime Database → Rules**: publique o conteúdo de `database.rules.json`.
4. Em **Configurações do projeto → Seus apps → Web**, copie a configuração e confira `firebase-init.js`
   (principalmente `apiKey`, `authDomain`, `databaseURL`, `projectId` e `appId`).

### Configuração do Supabase Auth

No painel do Supabase, em **Authentication → URL Configuration**:

1. **Site URL:** `https://gustavoagnol.github.io/chess-arena/`
2. **Redirect URLs:** adicione
   - `https://gustavoagnol.github.io/chess-arena/`
   - `http://localhost:8080/`
   - `http://127.0.0.1:8080/`

O link de confirmação do e-mail é gerado com a raiz do site atual
(`emailRedirectTo` em `auth.js`). Se a URL não estiver na lista de Redirect
URLs, o Supabase usa o Site URL e o usuário pode cair em uma página antiga.

> Ao trocar de porta ou domínio, adicione a nova URL na lista. Cadastros feitos
> antes da correção precisam de um novo e-mail de confirmação.

### Login por nome de usuário (Edge Function)

O login aceita **e-mail ou nome de usuário**. Para o nome funcionar, publique a
Edge Function `login-com-usuario` e mantenha o `schema.sql` aplicado (coluna
`username_norm` + índice único):

```bash
npm install -g supabase
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase functions deploy login-com-usuario --no-verify-jwt
```

> As variáveis `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_ANON_KEY`
> (ou as novas `SUPABASE_SECRET_KEY`/`SUPABASE_PUBLISHABLE_KEY`) são injetadas
> automaticamente no ambiente da função.

### Deploy no GitHub Pages

1. Envie os arquivos para o repositório.
2. Em **Settings → Pages**, selecione a branch (ex.: `main`) e a pasta `/ (root)`.
3. Acesse `https://SEU-USUARIO.github.io/chess-arena/`.

## 🕹️ Como jogar

1. Escolha uma peça no tabuleiro.
2. Observe as casas disponíveis para movimento.
3. Faça seu movimento por turno.
4. Proteja seu rei e ataque as peças adversárias.
5. Dê xeque-mate para conquistar a vitória.

No modo online, crie uma sala, copie o convite e envie para o adversário.
Para testar sozinho, use **dois navegadores/perfis diferentes** (o login anônimo é por navegador).

## 🗂️ Estrutura do projeto

```text
chess-arena/
├── index.html            # Interface
├── style.css             # Estilos
├── script.js             # Tabuleiro, bot e integração com o Stockfish
├── auth.js               # Conta (Supabase)
├── ranked.js             # Pontos, tiers e leaderboard
├── sounds.js             # Efeitos sonoros (Web Audio)
├── assets/               # Emblema SVG e favicon
├── supabase/
│   └── schema.sql        # Tabela de perfis, RLS, trigger e RPC
├── firebase-init.js      # Configuração do Firebase
├── online.js             # Salas e sincronização em tempo real
├── database.rules.json   # Regras do Realtime Database
├── engine/               # Stockfish 19 Lite (JS + WASM + licença GPL)
└── README.md
```

## 🧪 Testes

Não há suíte automatizada. Para validar o código:

```bash
node --check script.js
node --check online.js
node --check auth.js
node --check ranked.js
node --check sounds.js
node --check firebase-init.js
```

Depois faça um teste manual: criar/entrar em sala em dois navegadores, jogadas, desfazer,
classificação das jogadas, virar tabuleiro, os níveis do bot, o fim de jogo pontuando
e o leaderboard.

## 🤝 Como contribuir

Toda contribuição ajuda a melhorar a Chess Arena!

1. Faça um fork do projeto.
2. Crie uma branch para sua funcionalidade:

```bash
git checkout -b feature/nova-funcionalidade
```

3. Faça seus commits:

```bash
git commit -m "feat: adiciona nova funcionalidade"
```

4. Envie a branch:

```bash
git push origin feature/nova-funcionalidade
```

5. Abra um Pull Request descrevendo claramente as alterações.

## 📜 Licença

Este projeto ainda não possui uma licença definida. Adicione uma licença antes de distribuir ou reutilizar o código.

## 👑 Créditos

Criado com dedicação, estratégia e vontade de vencer.

> Bom jogo, estrategista. Que suas melhores jogadas aconteçam na arena! ♞
