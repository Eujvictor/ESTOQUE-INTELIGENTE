# Manual de uso — Estoque Inteligente

Para quem trabalha no dia a dia (dono, gerente e funcionário). Sem termos técnicos.

## Ideia central
O sistema cuida de **três perguntas**: *o que eu tenho?*, *o que está para vencer?* e *o que preciso repor?*
Para isso, cada produto tem **lotes** (cada chegada de mercadoria, com sua validade). A saída sempre usa
primeiro o lote que **vence antes** (regra FEFO), para estragar menos.

## Rotina diária sugerida
1. **Abra o Dashboard** (tela inicial): veja vencidos, a vencer, estoque baixo, tarefas atrasadas.
2. **Veja o sino** (canto superior): avisos novos de validade, estoque e tarefas.
3. **Receba mercadoria** em *Entradas* (sempre com lote e validade).
4. **Registre o que sai** em *Movimentações → Registrar saída*.
5. **Retire e registre o que venceu ou estragou** em *Perdas*.
6. **Confira *Reposição*** para saber o que comprar.

## Cada tela
- **Produtos:** cadastro. Use o código de barras (leitor, câmera ou digitando). O botão *Buscar dados do produto* sugere nome e marca — **sempre confira**. Defina estoque **mínimo** (abaixo disso entra em alerta) e, se quiser, o **máximo** e o **local padrão**.
- **Categorias / Localizações / Fornecedores:** cadastros de apoio. Desativar não apaga o histórico.
- **Entradas:** chegada de mercadoria. Escolha o fornecedor, adicione os produtos com **quantidade, lote e validade** e confirme. Confirmar duas vezes não duplica.
- **Lotes:** todos os lotes com saldo, onde estão e quem sai primeiro. Dá para **transferir** (mudar de local) e ver o **histórico** do lote.
- **Validades:** lotes ordenados do que vence primeiro ao último, com filtros de 7/15/30/60 dias (mudam em Configurações).
- **Movimentações:** histórico de tudo que mexeu no estoque (quem, quando, quanto) e botão para **registrar saída**.
- **Perdas:** use quando algo vencer, quebrar, for violado ou sumir. Informe o lote, a quantidade e o motivo; foto é opcional. **O estoque baixa sozinho** e não dá para desfazer.
- **Reposição:** sugestões por regra simples (sem estoque, abaixo do mínimo, acabando em até 7 dias pelo ritmo de saídas, parados, excesso). Marque produtos e crie uma **lista de compras/reposição**; marcar "feito" na lista **não** altera o estoque.
- **Tarefas:** o gerente cria e distribui; o funcionário **inicia** e **conclui** as dele. Tudo fica no histórico.
- **Relatórios** (dono/gerente): estoque atual, validades, perdas e movimentações, com gráficos. **Exportar para Excel (CSV)** ou **Imprimir / salvar PDF**.
- **Usuários** (dono/gerente): adicione pessoas pelo e-mail. Só o dono muda papéis ou desativa alguém.
- **Configurações:** nome da empresa e prazos de alerta de validade.

## Quem pode o quê
| | Dono | Gerente | Funcionário |
|---|:-:|:-:|:-:|
| Entradas, saídas, perdas, transferências | ✅ | ✅ | ✅ |
| Cadastrar produtos, categorias, locais, fornecedores | ✅ | ✅ | ❌ |
| Criar e distribuir tarefas | ✅ | ✅ | ❌ (executa as suas) |
| Relatórios e valores | ✅ | ✅ | ❌ |
| Adicionar funcionários | ✅ | ✅ | ❌ |
| Adicionar gerentes, mudar papéis, desativar pessoas | ✅ | ❌ | ❌ |

## Dúvidas comuns
- **"Saldo insuficiente":** o produto não tem essa quantidade **dentro da validade**. Lote vencido não pode sair como venda; registre como **perda**.
- **Errei uma entrada:** hoje não há botão de cancelar. Compense com uma saída ou perda explicando na observação (o recurso de ajuste está previsto).
- **Um produto não aparece na Reposição:** ele precisa ter estoque mínimo maior que zero, ou ter tido saídas registradas.
- **Esqueci a senha:** na tela de entrada, *Esqueci minha senha*.
- **Aviso apareceu só uma vez:** é de propósito, para não encher o sino. Ele continua visível em *Notificações*.

## Visor e foto da validade

- **Visor** (menu Estoque → Visor): lista própria do que a empresa vende, **independente do estoque** (não usa produtos, lotes nem quantidades, e nada ali altera o estoque). Dono e gerente criam **seções** (Cervejas 350, Sucos...) e itens. Para lançar: **Ler código** (câmera) ou **Digitar código**; se o item já existe abre o cartão dele, se não existe o sistema sugere o nome pelo código e você escolhe a seção. No cartão, **Adicionar validade** por **Foto da data** ou digitando. Funcionários só lançam e removem validades. Os avisos de vencimento (no sistema e no celular) também valem para as validades do Visor. Tem busca e modo **Tela cheia**.
- **Foto da data**: nos formulários de **Novo lote** e **Nova entrada**, toque em **Foto da data**. A câmera abre com um **retângulo**: encaixe só a linha da validade (VAL...) dentro dele, bem de perto, e toque em **Capturar** (em garrafa transparente, deixe algo escuro atrás dela e incline até o relevo aparecer). O sistema sugere a data e mostra a **imagem realçada** para você conferir. Se a câmera com moldura não abrir, há a opção de usar a câmera comum. **Você sempre confirma ou corrige** antes de usar. Quando a embalagem traz só mês e ano (ex.: "VAL 12/26"), vale o último dia do mês. A leitura é feita primeiro por **IA** no servidor (rápida, lê melhor relevo e latas); a foto é enviada só para essa leitura e o sistema não a guarda. Se a IA estiver indisponível, atingir o limite do dia (100 leituras por empresa) ou não achar a data, o sistema lê no próprio celular (mais lento, sem enviar a foto).
