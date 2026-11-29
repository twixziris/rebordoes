# FC Rebordões · Gestão

App de gestão da equipa de futsal feminino do FC Rebordões: plantel, jogos e calendário (com treinos e eventos), estatísticas e quadro tático com jogadas animadas.

## Segurança

- O código é público, mas **não contém dados da equipa**. Fotos, nomes, jogos e calendário estão só na base de dados (Supabase).
- Para ver ou alterar alguma coisa é preciso **iniciar sessão**. Só as contas registadas na tabela `membros` têm acesso:
  - `editor` — vê e altera tudo;
  - `leitura` — só vê.
- As regras de acesso são aplicadas pela própria base de dados (Row Level Security), não apenas pela app.
- A app grava com verificação de versão: se duas pessoas alterarem ao mesmo tempo, ninguém apaga o trabalho da outra sem aviso.
- Cópia de segurança automática diária (últimos 30 dias) e exportação/importação manual em **Conta**.

## Configuração (uma vez)

1. Supabase → **SQL Editor**: cola `supabase-setup.sql`, troca `O_TEU_EMAIL` pelo email do administrador e carrega em *Run*.
2. Supabase → **Authentication → Sign In / Providers**: desliga *Allow new users to sign up*.
3. Supabase → **Authentication → URL Configuration**: em *Site URL* põe `https://twixziris.github.io/rebordoes/`.
4. Supabase → **Authentication → Users → Add user → Create new user**: cria a conta do administrador com palavra-passe forte e *Auto Confirm User* ligado.
5. Para dar acesso a outra pessoa: cria-lhe a conta (ou usa *Invite user*) e acrescenta o email à tabela `membros` com o papel `editor` ou `leitura`.

## Instalar no telemóvel

Abre `https://twixziris.github.io/rebordoes/` e:
- **iPhone (Safari):** Partilhar → Adicionar ao ecrã principal.
- **Android (Chrome):** menu ⋮ → Instalar app.
