# Como configurar o Supabase (Fase 3)

## 1. Criar o projeto
1. Acesse https://supabase.com e crie uma conta gratuita.
2. Clique em **New project**. Escolha um nome (ex.: estoque-inteligente), uma **senha forte para o banco**
   (guarde em um gerenciador de senhas — você não vai precisar dela no código) e a região **South America (São Paulo)**.
3. Aguarde alguns minutos até o projeto ficar pronto.

## 2. Criar as tabelas
No painel do Supabase: **SQL Editor → New query**. Para cada arquivo abaixo, **nesta ordem**,
copie todo o conteúdo, cole no editor e clique em **Run**. Cada um deve terminar com "Success".

1. `supabase/migrations/0001_base.sql`
2. `supabase/migrations/0002_cadastros.sql`
3. `supabase/migrations/0003_estoque.sql`
4. `supabase/migrations/0004_operacao.sql`
5. `supabase/migrations/0005_auditoria.sql`
6. `supabase/migrations/0006_rls.sql`
7. `supabase/migrations/0007_funcoes.sql`
8. `supabase/migrations/0008_storage.sql`

Não rode o mesmo arquivo duas vezes (daria erro de "já existe").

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
