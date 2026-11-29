# FC Rebordões · Gestão

App de gestão da equipa de futsal feminino do FC Rebordões (ACFAST 26/27): plantel, jogos e calendário (com treinos e eventos), estatísticas e quadro tático com 30 jogadas animadas.

## Instalar no telemóvel

Abre o endereço do GitHub Pages (`https://twixziris.github.io/rebordoes/`) e:
- **iPhone (Safari):** Partilhar → Adicionar ao ecrã principal.
- **Android (Chrome):** menu ⋮ → Instalar app / Adicionar ao ecrã principal.

Fica com o ícone do Rebordões e abre em ecrã inteiro, sem barras do navegador.

## Pôr a funcionar (uma vez)

1. **Base de dados (Supabase, grátis):** cria um projeto em supabase.com, abre o *SQL Editor*, cola o conteúdo de `supabase-setup.sql` e carrega em *Run*. (Pode correr-se outra vez sem perder dados.)
2. Em *Project Settings → API*, copia o **Project URL** e a chave **anon public** e coloca-os em `index.html`, na linha `const SUPA={url:'',key:''};`.
3. No Supabase, em *Authentication → URL Configuration*, põe em **Site URL** o endereço da app (`https://twixziris.github.io/rebordoes/`), para os links dos emails abrirem a app.
4. Em *Authentication → Sign In / Providers → Email*, desliga **Confirm email** (assim as contas que crias funcionam logo, sem emails de confirmação).
5. **GitHub Pages:** no repositório, *Settings → Pages → Deploy from a branch → main / (root) → Save*.
6. Em *Authentication → Auth Hooks*, adiciona um **Before User Created hook** do tipo Postgres com a função `hook_so_convidados` (assim só se criam contas que o administrador adicionou).
7. Abre a app e carrega em **Primeira vez? Criar a conta de administrador**. A primeira conta criada fica administrador.

O plantel, os jogos, a agenda e as fotos das jogadoras estão só na base de dados (não no GitHub), por isso só quem tem conta os vê.

## Contas e papéis

- **Administrador (só um):** vê e altera tudo e é o único que cria e gere contas (botão com o teu nome no topo → *Gerir contas*).
- **Equipa técnica:** vê e altera.
- **Jogadora:** só vê.

Em *Gerir contas* escolhes o nome, o email, o papel e uma password inicial; a app mostra uma mensagem pronta a enviar à pessoa. Cada pessoa pode mudar a password em *A minha conta*. As regras ficam na base de dados, por isso uma jogadora não consegue alterar nada mesmo que mexa no código.

## Ficheiros

- `index.html` — a app.
- `logos.json` — emblemas do clube e dos adversários.
- `manifest.webmanifest`, `sw.js`, `icons/` — instalação como app e funcionamento sem rede.
- `supabase-setup.sql` — cria a tabela da base de dados.

Nota: a chave *anon* fica visível no código, mas sem conta não dá acesso aos dados. Só os emblemas (`logos.json`) e os ícones são públicos.
