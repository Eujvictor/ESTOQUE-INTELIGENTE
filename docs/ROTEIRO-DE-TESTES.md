# Roteiro de testes — Estoque Inteligente

Marque cada item com ✅ (funcionou), ❌ (deu erro) ou ⚠️ (estranho). Para cada ❌ ou ⚠️, anote
**em qual passo** foi e **qual mensagem apareceu** (ou tire uma foto da tela).

**Antes de começar:** abra o sistema em http://localhost:5173 (peça para eu ligar se não abrir) e entre com a sua conta.
Faça os blocos na ordem: um depende do anterior.

---

## 1. Entrar e configurar
- [V] Entrar com e-mail e senha. O nome da empresa aparece no alto da tela.
- [X] Menu **Configurações**: mudar o nome da empresa e salvar. O nome novo aparece no alto. (APARECE MAS NAO É MUITO CHAMATIVO O NOME DA EMPRESA )
- [V] Em Configurações, mudar os alertas de validade (ex.: 5, 10, 20) e salvar. Voltar para 7, 15, 30, 60.

## 2. Cadastros
- [V] **Categorias:** criar "Laticínios" e "Bebidas". Desativar uma e reativar.
- [V] **Localizações:** criar "Depósito" e "Prateleira 1".
- [V] **Fornecedores:** criar um fornecedor.
- [V] **Produtos → Novo produto:**
  - [V] Digitar um código de barras real (ex.: `7894900011517`) e clicar **Buscar dados do produto**: o nome deve ser sugerido.
  - [V] Preencher mínimo 10, máximo 100, local padrão "Depósito", escolher categoria e salvar.
  - [V] Tentar cadastrar outro produto com o **mesmo código**: deve avisar que já existe.
  - [V] Adicionar uma **foto** a um produto e salvar. A miniatura aparece na lista.
  - [X] (No celular) **Ler com a câmera** um código de barras.
- [X] **Produtos → Importar planilha:** importar um CSV pequeno (colunas: nome, código, categoria...). Conferir quantos entraram.

## 3. Entradas e lotes
- [V] **Entradas → Nova entrada:** fornecedor, produto, 20 unidades, lote "L1", validade daqui a 5 dias, preço de compra 4,00. Confirmar.
- [ NAO VI AINDA ] Clicar de novo em confirmar rapidamente (duplo clique): **não** pode duplicar a entrada.
- [V] **Lotes:** o lote L1 aparece com 20 unidades e local "Depósito".
- [V] **Validades:** o lote aparece com aviso de "Vence em 5 dias" (amarelo).
- [V] Registrar uma segunda entrada do mesmo produto com validade daqui a 60 dias (lote "L2"). Em **Validades**, L1 aparece primeiro e marcado "Sai primeiro" (FEFO).

## 4. Saídas, transferências e movimentações
- [⚠️(EM "REGITRAR SAÍDA" DEPOIS DE TUDO JÁ FEITO O SISTEMA FALA: ESCOLHA O PRODUTO)] **Movimentações → Registrar saída** de 5 unidades, automática: sai do lote que vence primeiro (L1).
- [NAO TESTADO] Tentar sair com **mais** do que existe: deve recusar com mensagem clara.
- [V] **Lotes → Transferir** 3 unidades de L1 para "Prateleira 1". O lote aparece em duas linhas (uma por local).
- [V] Tentar transferir para o mesmo local: deve recusar.
- [V] **Localizações → ícone de caixas** em "Prateleira 1": mostra as 3 unidades.
- [V] **Movimentações:** entradas, saída e transferência aparecem com data, hora e seu nome.

## 5. Perdas
- [X (O SISTEMA PEDE O PRODUTO E O LOTE POREM NAO TEM A OPÇAO DE SELECIONAR)] **Perdas → Registrar perda:** 2 unidades de L1, motivo "Danificado", com foto. Aparece a confirmação; confirmar.
- [ NAO TESTADO] O estoque do lote L1 diminuiu em 2 (confira em **Lotes**).
- [NAO TESTADO] O valor estimado foi calculado sozinho (2 × 4,00 = R$ 8,00).
- [NAO TESTADO] Clicar no ícone da foto abre a imagem.
- [ NAO TESTADO] Filtrar por motivo e por datas.
EM "##5" ESCRITO COMO "NAO TESTADO" FORAM PORQUE EU NAO ENTENDI EM RELAÇAO AO MODULO PERDAS.

## 6. Reposição
- [V] Cadastrar um produto com mínimo 10 e **nenhum estoque**: aparece em **Reposição → Repor** como "Urgente".
- [V] Marcar itens, dar nome à lista e **Criar lista**. Em **Listas salvas**, marcar um item como feito e **Concluir** a lista.
- [NAO ENTENDI] Conferir que marcar "feito" **não** mudou o estoque.

## 7. Equipe e tarefas (precisa de um segundo e-mail seu)
- [V] **Usuários → Adicionar pessoa** com o segundo e-mail como **Funcionário**.
- [V] Se esse e-mail ainda não tem conta: aparece em "Convites pendentes". Cadastre-se com ele (em outra janela anônima): deve entrar direto na sua empresa. APEANAS UMA PERGUNTA O QUE O DONO TEM ACESSO QUE O FUNCIONARIO NAO TEM 
- [V] **Tarefas → Nova tarefa** para o funcionário, com prazo.
- [V] Na janela do funcionário: aparece a notificação (sino) e a tarefa em "Minhas". Ele consegue **Iniciar** e **Concluir**.
- [V] O funcionário **não** vê o botão Nova tarefa, **não** consegue Cancelar, e **Relatórios** mostra "Acesso restrito".
- [V] Você (dono) recebe aviso de tarefa concluída. Abra o **Histórico** da tarefa.
- [V] **Usuários → alterar acesso** do funcionário: desativar. Na janela dele, o acesso deixa de funcionar ao recarregar.

## 8. Notificações
- [V] O sino mostra o número de avisos não lidos.
- [V] Avisos de lote perto de vencer e de estoque baixo aparecem **uma única vez** (recarregue a página: não repete).
- [V] Clicar num aviso marca como lido e leva à página certa. **Marcar todas como lidas** funciona.

## 9. Relatórios (como dono)
- [V] **Estoque atual:** números batem com a tela de Produtos e Lotes. Filtrar por categoria.
- [V] **Validades:** mostra L1/L2 nas faixas corretas.
- [V] **Perdas** e **Movimentações:** mudar as datas atualiza os números e gráficos.
- [V] **Exportar para Excel (CSV):** o arquivo abre no Excel, com acentos corretos e números com vírgula.
- [V] **Imprimir / salvar PDF:** a prévia mostra só o relatório (sem menus), com nome da empresa e data.

## 10. Telas e celular
- [ALGUMAS PALAVRAS FICAM FORA DOS CARTOES ] Abra o sistema no celular (ou reduza a janela): menu inferior funciona, tabelas viram cartões, nada fica cortado.
- [V] Nenhum botão "morto" (que não faz nada) em nenhuma tela.
- [V] Mensagens de erro e de sucesso aparecem em português.

---

## Como me passar o resultado
Responda com a lista dos itens que **não** deram ✅, assim:
`4 — Transferir: apareceu "Não foi possível concluir a operação"` (e a foto da tela, se puder).

ATENÇAO ANTES DE FAZER QUALQUER OUTRA ALTERAÇAO VERIFIQUE PRIMEIRO COMO O SISTEMA "O SOFTWARE FUNCIONA" POR QUE ASSIM PODE TALVEZ POSSA SER ERRO DE MINHA PROPRIA PESSOA.