# Segurança e privacidade (LGPD) — Estoque Inteligente

Este documento resume como o sistema se protege e o que **você** precisa conferir antes de usar com clientes reais.

## Como o sistema se protege

| Risco | Proteção |
|---|---|
| Ver dados de outra empresa | **RLS** (segurança por linha) no banco: cada consulta só enxerga as empresas do usuário logado. Testado em `supabase/tests/rls_isolamento.sql` e em cada fase. |
| Burlar regras pelo navegador | O navegador **só lê** estoque, lotes, entradas, perdas etc. Toda alteração passa por funções do servidor que conferem login, empresa e papel (dono, gerente, funcionário). |
| Gravar estoque duas vezes (duplo clique, internet ruim) | **Chave de idempotência**: repetir o mesmo envio nunca duplica o registro. |
| Estoque negativo ou quantidades inválidas | Validações dentro do banco, não só na tela. |
| Vazamento de chaves | O site usa apenas a chave **pública** (publishable/anon). A chave secreta (`service_role`) e a senha do banco **nunca** entram no projeto. `.env.local` não é versionado. Verificado: nenhuma chave secreta no código, no histórico do Git ou no site gerado. |
| Injeção de script (XSS) | O React escapa todo texto; não há `innerHTML`. Além disso, `public/_headers` define uma política de segurança de conteúdo (CSP) que bloqueia scripts e conexões não autorizados (testado em navegador real). |
| Planilha maliciosa (CSV) | Textos que começam com `=`, `+`, `-` ou `@` são neutralizados na exportação. |
| Site aberto dentro de outro (clickjacking) | Cabeçalhos `frame-ancestors 'none'` e `X-Frame-Options`. |
| Bibliotecas com falhas conhecidas | `npm audit`: 0 vulnerabilidades. |
| Funções do banco abertas por engano | O teste `supabase/tests/seguranca.sql` audita todas as tabelas e funções; foi sabotado de propósito para provar que acusa falhas. |
| Rastreabilidade | Tabela `historico_auditoria` guarda quem criou, alterou ou apagou o quê. Movimentações, perdas e tarefas guardam o responsável. |

## Quem pode fazer o quê

- **Dono:** tudo, inclusive gerenciar a equipe.
- **Gerente:** cadastros, tarefas, adicionar funcionários, relatórios.
- **Funcionário:** entradas, saídas, perdas, transferências e as tarefas dele. Não vê relatórios com valores nem e-mails da equipe.

## Checklist ANTES de publicar (você faz no painel do Supabase)

1. **Authentication → Providers → Email → Confirm email: LIGADO.** (Hoje está desligado para facilitar os testes.)
   Os convites por e-mail só são seguros com isso ligado, porque garantem que a pessoa é dona do e-mail.
2. **Authentication → URL Configuration:** troque `http://localhost:5173` pelo endereço real do site.
3. **Authentication → Policies (senha):** exija pelo menos 8 caracteres (ideal 10+). Se o seu plano permitir, ligue a proteção contra senhas vazadas.
4. **Project Settings → API:** confira que só a chave pública está no site. Nunca copie a `service_role` para lugar nenhum.
5. **Database → Backups:** confirme se há backup automático no seu plano (ou agende exportações).
6. Conferir os cabeçalhos no endereço publicado (https://securityheaders.com) e testar câmera e envio de foto uma vez em produção.

## Pontos de atenção conhecidos (honestidade)

- **Convite revela se um e-mail já tem conta** (para dono/gerente que convida). É um compromisso aceitável para equipes pequenas.
- **Notificações são geradas quando alguém abre o sistema**, não por um relógio automático. Se ninguém abrir o sistema, nada é gerado (e nada se perde: gera tudo na próxima abertura).
- **Não há limite de tamanho por empresa ainda** (fotos, registros). Entra na Fase 12 junto com os planos.
- **A CSP usa `style-src 'unsafe-inline'`** porque o sistema aplica larguras de barras de gráfico por estilo. Scripts continuam 100% bloqueados fora do próprio site.
- **Ajuste manual de estoque e cancelamento de entrada ainda não existem.** Erros de digitação numa entrada precisam ser compensados com saída ou perda.

## LGPD — dados pessoais tratados

- **Dados:** nome e e-mail dos usuários; nome e CNPJ/CPF (opcional) da empresa; nomes e e-mails de convidados; registros de quem fez cada operação.
- **Finalidade:** operar o controle de estoque e a segurança do acesso. Não há venda ou compartilhamento de dados.
- **Armazenamento:** Supabase (região escolhida na criação do projeto; recomendado São Paulo).
- **Direitos do titular (acesso, correção, exclusão):** hoje atendidos manualmente pelo dono do sistema no painel do Supabase. Um fluxo de "excluir minha conta" e exportação de dados pessoais está previsto para a Fase 12.
- **Antes de vender:** publicar Termos de Uso e Política de Privacidade (modelos não foram criados aqui porque exigem revisão jurídica).

## Leitura da data por foto (OCR)

- A leitura por IA (Edge Function `ler-validade-ia`, modelo Claude Haiku 5.5) envia a foto recortada ao servidor, que a repassa à Anthropic só para ler a data; o sistema não guarda a foto. A chave da IA (`ANTHROPIC_API_KEY`) fica só nos Secrets do Supabase, nunca no site. Só quem está logado chama a função; limite de 100 leituras por empresa por dia (tabela `uso_ia`, migração 0020); a pessoa sempre confirma a data. Como a foto sai do aparelho, citar isso na Política de Privacidade. Se a IA falhar, a leitura volta a rodar no aparelho (OCR), sem enviar a foto.
- A leitura no aparelho (OCR) não envia a foto. Os arquivos do leitor ficam no próprio site (pasta `/ocr`, copiada na hora do build por `scripts/copiar-ocr.mjs`), sem baixar nada de terceiros.
- Para o leitor funcionar foi preciso acrescentar `'wasm-unsafe-eval'` ao `script-src` do CSP (`public/_headers`). Isso só permite executar WebAssembly empacotado pelo próprio site; scripts de fora e código inline continuam bloqueados.
