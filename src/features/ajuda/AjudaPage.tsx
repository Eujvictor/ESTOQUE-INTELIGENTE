import { PageHeader } from '../../components/layout/PageHeader'

const TOPICOS: Array<{ titulo: string; texto: string[] }> = [
  {
    titulo: 'Como o sistema funciona',
    texto: [
      'Cada produto tem lotes: cada chegada de mercadoria, com sua validade. A saída sempre usa primeiro o lote que vence antes (regra FEFO), para estragar menos.',
      'Rotina sugerida: veja o Dashboard e o sino, receba mercadoria em Entradas, registre saídas em Movimentações, registre vencidos e quebras em Perdas e confira a Reposição para saber o que comprar.',
    ],
  },
  {
    titulo: 'Cadastrar produtos',
    texto: [
      'Em Produtos, use o código de barras (leitor, câmera ou digitando). O botão "Buscar dados do produto" sugere nome e marca: sempre confira antes de salvar.',
      'Defina o estoque mínimo (abaixo dele o produto entra em alerta), o máximo e o local padrão. Também dá para importar uma planilha CSV ou Excel.',
    ],
  },
  {
    titulo: 'Receber mercadoria',
    texto: [
      'Em Entradas, escolha o fornecedor e adicione cada produto com quantidade, lote e validade. Confirmar duas vezes não duplica a entrada.',
      'Em Lotes você vê onde cada lote está e pode transferi-lo para outro local. Em Validades, veja o que vence primeiro.',
    ],
  },
  {
    titulo: 'Registrar saídas e perdas',
    texto: [
      'Em Movimentações, "Registrar saída" baixa automaticamente o lote que vence primeiro. Lote vencido não pode sair como venda.',
      'Em Perdas, informe o lote, a quantidade e o motivo (foto opcional). O estoque baixa sozinho e a ação não pode ser desfeita.',
    ],
  },
  {
    titulo: 'Reposição e tarefas',
    texto: [
      'Reposição sugere o que comprar por regras simples: sem estoque, abaixo do mínimo, acabando em até 7 dias, parados e em excesso. Marcar um item como feito na lista não altera o estoque.',
      'Em Tarefas, o gerente cria e distribui; o funcionário inicia e conclui as dele. Tudo fica registrado no histórico.',
    ],
  },
  {
    titulo: 'Relatórios (dono e gerente)',
    texto: [
      'Escolha Estoque atual, Validades, Perdas ou Movimentações. Use "Exportar para Excel (CSV)" ou "Imprimir / salvar PDF".',
    ],
  },
  {
    titulo: 'Equipe e permissões',
    texto: [
      'Em Usuários, o dono e os gerentes adicionam pessoas pelo e-mail. Funcionário registra entradas, saídas, perdas e transferências e cumpre as suas tarefas. Só o dono muda papéis ou desativa alguém.',
    ],
  },
  {
    titulo: 'Perguntas comuns',
    texto: [
      '"Saldo insuficiente": o produto não tem essa quantidade dentro da validade. O que venceu deve ser registrado como perda.',
      'Errei uma entrada: ainda não há cancelamento. Compense com uma saída ou perda, explicando na observação.',
      'Esqueci a senha: na tela de entrada, use "Esqueci minha senha".',
      'Um aviso apareceu só uma vez: é de propósito, para não lotar o sino. Ele continua em Notificações.',
    ],
  },
]

export function AjudaPage() {
  return (
    <>
      <PageHeader title="Ajuda" description="Um resumo de como usar o sistema no dia a dia." />
      <div className="flex max-w-3xl flex-col gap-3">
        {TOPICOS.map((t, i) => (
          <details key={t.titulo} open={i === 0} className="rounded-card border border-border bg-surface shadow-card">
            <summary className="min-h-11 cursor-pointer list-none px-4 py-3 text-sm font-semibold">{t.titulo}</summary>
            <div className="flex flex-col gap-2 border-t border-border px-4 py-3 text-sm text-muted">
              {t.texto.map((p) => <p key={p}>{p}</p>)}
            </div>
          </details>
        ))}
      </div>
    </>
  )
}
