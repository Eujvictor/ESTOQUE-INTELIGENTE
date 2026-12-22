# Publicar e manter o sistema

> O sistema é um site estático (HTML/JS) que conversa com o Supabase. Não há servidor próprio para cuidar.
> A hospedagem **ainda não foi escolhida** — veja as opções no fim.

## Antes de publicar (obrigatório)
Conclua o checklist de [SEGURANCA.md](SEGURANCA.md), principalmente: **ligar "Confirm email"**,
trocar a **Site URL** e as **Redirect URLs** do Supabase pelo endereço real, e rodar o **ROTEIRO-DE-TESTES**.

## Gerar o site
No terminal, na pasta do projeto:
```
npm install
npm run build
```
Isso cria a pasta `dist/` — é ela que vai para a internet. Ela já inclui:
- `_headers` (proteções de segurança e cache). O `wrangler.jsonc` (na raiz do projeto) faz qualquer endereço do sistema abrir direto na Cloudflare; em outras hospedagens, crie a regra equivalente (`/*  /index.html  200`).

## Variáveis de ambiente (na hospedagem, NUNCA no código)
| Nome | Valor |
|---|---|
| `VITE_SUPABASE_URL` | URL do projeto (Project Settings → API) |
| `VITE_SUPABASE_ANON_KEY` | chave **pública** (publishable/anon) |

Nunca configure `service_role` nem a senha do banco na hospedagem do site.

## Hospedagem simples (qualquer uma serve; **Cloudflare Pages** e **Netlify** leem `_headers` e `_redirects` sozinhos)
1. Crie conta e escolha "importar do GitHub" (ou envie a pasta `dist`).
2. Comando de build: `npm run build` · Pasta de saída: `dist`.
3. Cadastre as duas variáveis acima.
4. Publique, abra o endereço e confira: login, criar empresa, câmera e envio de foto (testar a política de segurança em produção).
5. Volte ao Supabase e ajuste **Site URL** / **Redirect URLs** (`https://seu-endereco/redefinir-senha`).

## Atualizar o sistema depois
1. Alterações de código: `npm run build` e publicar de novo (a hospedagem pelo GitHub faz isso sozinha a cada envio).
2. Alterações no banco: aplicar **só as migrações novas**, em ordem, no *SQL Editor* (as 0011 em diante podem ser repetidas sem erro).
3. Depois de mexer no banco, rodar `supabase/tests/seguranca.sql` (deve dar *Success*).

## Rotina de manutenção
- **Semanal:** conferir se há backup recente (Supabase → Database → Backups).
- **Mensal:** `npm audit` (deve dar 0 vulnerabilidades) e `npm outdated`; atualizar com calma e testar.
- **Sempre que mudar permissões:** rodar `supabase/tests/seguranca.sql` e `rls_isolamento.sql`.
- **Uso do plano gratuito:** acompanhar espaço de banco e de fotos no painel (Settings → Usage).

## Se algo der errado
- **Tela branca ou erro depois de publicar:** abra o console do navegador (F12). Erro "Content Security Policy" = alguma conexão nova precisa ser liberada em `public/_headers`.
- **Ninguém consegue entrar:** confira as duas variáveis de ambiente e a Site URL no Supabase.
- **"permission denied":** falta rodar uma migração de permissões; rode `INSTALAR_TUDO.sql` num projeto de teste e compare.

## Opções de hospedagem (decisão pendente)
| Opção | Custo inicial | Observação |
|---|---|---|
| Cloudflare Pages | grátis | Rápido, ótimo para estático, lê `_headers`/`_redirects`. |
| Netlify | grátis (limites) | Muito simples para iniciantes. |
| Vercel | grátis (uso pessoal) | Exigiria um `vercel.json` equivalente (posso criar). |
