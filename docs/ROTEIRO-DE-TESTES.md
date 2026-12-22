# Roteiro de testes — Estoque Inteligente

Marque cada item com ✅ (funcionou), ❌ (deu erro) ou ⚠️ (estranho). Para cada ❌ ou ⚠️, anote
**em qual passo** foi e **qual mensagem apareceu** (ou tire uma foto da tela).

**Antes de começar:** abra o sistema em http://localhost:5173 (peça para eu ligar se não abrir) e entre com a sua conta.
Faça os blocos na ordem: um depende do anterior.

---

## 1. Entrar e configurar
- [ ] Entrar com e-mail e senha. O nome da empresa aparece no alto da tela.
- [ ] Menu **Configurações**: mudar o nome da empresa e salvar. O nome novo aparece no alto.
- [ ] Em Configurações, mudar os alertas de validade (ex.: 5, 10, 20) e salvar. Voltar para 7, 15, 30, 60.

## 2. Cadastros
- [ ] **Categorias:** criar "Laticínios" e "Bebidas". Desativar uma e reativar.
- [ ] **Localizações:** criar "Depósito" e "Prateleira 1".
- [ ] **Fornecedores:** criar um fornecedor.
- [ ] **Produtos → Novo produto:**
  - [ ] Digitar um código de barras real (ex.: `7894900011517`) e clicar **Buscar dados do produto**: o nome deve ser sugerido.
  - [ ] Preencher mínimo 10, máximo 100, local padrão "Depósito", escolher categoria e salvar.
  - [ ] Tentar cadastrar outro produto com o **mesmo código**: deve avisar que já existe.
  - [ ] Adicionar uma **foto** a um produto e salvar. A miniatura aparece na lista.
  - [ ] (No celular) **Ler com a câmera** um código de barras.
- [ ] **Produtos → Importar planilha:** importar um CSV pequeno (colunas: nome, código, categoria...). Conferir quantos entraram.

## 3. Entradas e lotes
- [ ] **Entradas → Nova entrada:** fornecedor, produto, 20 unidades, lote "L1", validade daqui a 5 dias, preço de compra 4,00. Confirmar.
- [ ] Clicar de novo em confirmar rapidamente (duplo clique): **não** pode duplicar a entrada.
- [ ] **Lotes:** o lote L1 aparece com 20 unidades e local "Depósito".
- [ ] **Validades:** o lote aparece com aviso de "Vence em 5 dias" (amarelo).
- [ ] Registrar uma segunda entrada do mesmo produto com validade daqui a 60 dias (lote "L2"). Em **Validades**, L1 aparece primeiro e marcado "Sai primeiro" (FEFO).

## 4. Saídas, transferências e movimentações
- [ ] **Movimentações → Registrar saída** de 5 unidades, automática: sai do lote que vence primeiro (L1).
- [ ] Tentar sair com **mais** do que existe: deve recusar com mensagem clara.
- [ ] **Lotes → Transferir** 3 unidades de L1 para "Prateleira 1". O lote aparece em duas linhas (uma por local).
- [ ] Tentar transferir para o mesmo local: deve recusar.
- [ ] **Localizações → ícone de caixas** em "Prateleira 1": mostra as 3 unidades.
- [ ] **Movimentações:** entradas, saída e transferência aparecem com data, hora e seu nome.

## 5. Perdas
- [ ] **Perdas → Registrar perda:** 2 unidades de L1, motivo "Danificado", com foto. Aparece a confirmação; confirmar.
- [ ] O estoque do lote L1 diminuiu em 2 (confira em **Lotes**).
- [ ] O valor estimado foi calculado sozinho (2 × 4,00 = R$ 8,00).
- [ ] Clicar no ícone da foto abre a imagem.
- [ ] Filtrar por motivo e por datas.

## 6. Reposição
- [ ] Cadastrar um produto com mínimo 10 e **nenhum estoque**: aparece em **Reposição → Repor** como "Urgente".
- [ ] Marcar itens, dar nome à lista e **Criar lista**. Em **Listas salvas**, marcar um item como feito e **Concluir** a lista.
- [ ] Conferir que marcar "feito" **não** mudou o estoque.

## 7. Equipe e tarefas (precisa de um segundo e-mail seu)
- [ ] **Usuários → Adicionar pessoa** com o segundo e-mail como **Funcionário**.
- [ ] Se esse e-mail ainda não tem conta: aparece em "Convites pendentes". Cadastre-se com ele (em outra janela anônima): deve entrar direto na sua empresa.
- [ ] **Tarefas → Nova tarefa** para o funcionário, com prazo.
- [ ] Na janela do funcionário: aparece a notificação (sino) e a tarefa em "Minhas". Ele consegue **Iniciar** e **Concluir**.
- [ ] O funcionário **não** vê o botão Nova tarefa, **não** consegue Cancelar, e **Relatórios** mostra "Acesso restrito".
- [ ] Você (dono) recebe aviso de tarefa concluída. Abra o **Histórico** da tarefa.
- [ ] **Usuários → alterar acesso** do funcionário: desativar. Na janela dele, o acesso deixa de funcionar ao recarregar.

## 8. Notificações
- [ ] O sino mostra o número de avisos não lidos.
- [ ] Avisos de lote perto de vencer e de estoque baixo aparecem **uma única vez** (recarregue a página: não repete).
- [ ] Clicar num aviso marca como lido e leva à página certa. **Marcar todas como lidas** funciona.

## 9. Relatórios (como dono)
- [ ] **Estoque atual:** números batem com a tela de Produtos e Lotes. Filtrar por categoria.
- [ ] **Validades:** mostra L1/L2 nas faixas corretas.
- [ ] **Perdas** e **Movimentações:** mudar as datas atualiza os números e gráficos.
- [ ] **Exportar para Excel (CSV):** o arquivo abre no Excel, com acentos corretos e números com vírgula.
- [ ] **Imprimir / salvar PDF:** a prévia mostra só o relatório (sem menus), com nome da empresa e data.

## 10. Telas e celular
- [ ] Abra o sistema no celular (ou reduza a janela): menu inferior funciona, tabelas viram cartões, nada fica cortado.
- [ ] Nenhum botão "morto" (que não faz nada) em nenhuma tela.
- [ ] Mensagens de erro e de sucesso aparecem em português.

---

## Como me passar o resultado
Responda com a lista dos itens que **não** deram ✅, assim:
`4 — Transferir: apareceu "Não foi possível concluir a operação"` (e a foto da tela, se puder).
