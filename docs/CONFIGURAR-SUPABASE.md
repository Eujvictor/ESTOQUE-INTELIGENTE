# Como configurar o Supabase (Fase 3)

## 1. Criar o projeto
1. Acesse https://supabase.com e crie uma conta gratuita.
2. Clique em **New project**. Escolha um nome (ex.: estoque-inteligente), uma **senha forte para o banco**
   (guarde em um gerenciador de senhas — você não vai precisar dela no código) e a região **South America (São Paulo)**.
3. Aguarde alguns minutos até o projeto ficar pronto.

## 2. Criar as tabelas
No painel do Supabase: **SQL Editor → New query**. Para cada arquivo abaixo, **nesta ordem**,
copie todo o conteúdo, cole no editor e clique em **Run**. Cada um deve terminar com "Success".

**Instalação nova (projeto vazio):** rode **um único arquivo**, `supabase/INSTALAR_TUDO.sql`
(reúne as migrações 0001 a 0016 já na ordem certa). Cole tudo e clique em **Run**.

**Projeto que já tem as primeiras migrações:** rode só as que faltam, uma por vez e em ordem
(`supabase/migrations/0009_...` em diante). As migrações 0011 a 0016 podem ser repetidas sem erro;
as 0001 a 0010 **não** (dariam erro de "já existe").

Lista completa: 0001 base · 0002 cadastros · 0003 estoque · 0004 operação · 0005 auditoria · 0006 RLS ·
0007 funções · 0008 armazenamento · 0009 permissões · 0010 dashboard · 0011 lotes · 0012 entradas e saídas ·
0013 locais e reposição · 0014 perdas, tarefas e equipe · 0015 relatórios · 0016 endurecimento de segurança.

## 3. Testar o isolamento entre empresas
Cole `supabase/tests/rls_isolamento.sql` em uma nova query e execute.
Deve aparecer "TODOS OS TESTES PASSARAM". O teste desfaz tudo no final.

## 4. Conectar o sistema
1. No painel: **Project Settings → API**.
2. Copie a **Project URL** e a chave **anon / public**.
3. Na pasta do projeto, copie `.env.example` para `.env.local` e preencha:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
4. **NUNCA** use a chave `service_role` nem a senha do banco aqui, e nunca as envie a ninguém.
5. Rode `npm run dev` e abra http://localhost:5173.

## 5. Ajustes de autenticação recomendados
Em **Authentication → URL Configuration**:
- **Site URL**: `http://localhost:5173` (troque pelo endereço real quando publicar).
- **Redirect URLs**: adicione `http://localhost:5173/redefinir-senha`.

Em **Authentication → Providers → Email**: mantenha **Confirm email** ligado (recomendado em produção).
Para testar mais rápido no desenvolvimento, você pode desligar temporariamente.
