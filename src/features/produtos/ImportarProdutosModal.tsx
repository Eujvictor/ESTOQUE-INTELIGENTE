import { CheckCircle, Download, FileSpreadsheet, TriangleAlert } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { FormError } from '../auth/AuthShell'
import { codigosExistentes, importarProdutos, listarCategorias, listarUnidades } from './api'
import type { ResultadoImportacao } from './api'
import { CAMPOS, detectarColunas, modeloCsv, validarLinhas } from './importacao'
import type { Campo, ContextoImportacao, LinhaImportacao } from './importacao'
import { lerPlanilha } from './planilha'

type Etapa = 'arquivo' | 'colunas' | 'revisar' | 'resultado'

interface Props {
  empresaId: string
  userId: string
  onClose: () => void
  onImported: () => void
}

export function ImportarProdutosModal({ empresaId, userId, onClose, onImported }: Props) {
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [etapa, setEtapa] = useState<Etapa>('arquivo')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [matriz, setMatriz] = useState<string[][]>([])
  const [mapa, setMapa] = useState<Record<Campo, number> | null>(null)
  const [contexto, setContexto] = useState<ContextoImportacao | null>(null)
  const [linhas, setLinhas] = useState<LinhaImportacao[]>([])
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null)

  const cabecalhos = matriz[0] ?? []
  const validas = useMemo(() => linhas.filter((l) => l.erros.length === 0), [linhas])
  const comErro = linhas.length - validas.length

  function baixarModelo() {
    const url = URL.createObjectURL(new Blob([modeloCsv()], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'modelo-importacao-produtos.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  async function escolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return
    setErro(null)
    setOcupado(true)
    try {
      const dados = await lerPlanilha(arquivo)
      setMatriz(dados)
      setNomeArquivo(arquivo.name)
      setMapa(detectarColunas(dados[0]))
      setEtapa('colunas')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.')
    } finally {
      setOcupado(false)
      if (input.current) input.current.value = ''
    }
  }

  async function revisar() {
    if (!mapa) return
    setErro(null)
    if (mapa.nome < 0) return setErro('Indique qual coluna contém o nome do produto.')
    setOcupado(true)
    try {
      const dados = matriz.slice(1)
      const codigos = mapa.codigo_barras >= 0
        ? dados.map((l) => (l[mapa.codigo_barras] ?? '').trim().replace(/\s/g, '').replace(/\.0+$/, '')).filter(Boolean)
        : []
      const [categorias, unidades, existentes] = await Promise.all([listarCategorias(), listarUnidades(), codigosExistentes(codigos)])
      const ctx: ContextoImportacao = { categorias, unidades, codigosExistentes: existentes }
      setContexto(ctx)
      setLinhas(validarLinhas(dados, mapa, ctx))
      setEtapa('revisar')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível validar a planilha.')
    } finally {
      setOcupado(false)
    }
  }

  async function importar() {
    setErro(null)
    setOcupado(true)
    try {
      const r = await importarProdutos(empresaId, userId, validas.map((l) => l.produto))
      setResultado(r)
      setEtapa('resultado')
      if (r.importados > 0) {
        toast.success(`${r.importados} produto(s) importado(s).`)
        onImported()
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível importar.')
    } finally {
      setOcupado(false)
    }
  }

  const novasCategorias = contexto
    ? [...new Set(validas.map((l) => l.produto.categoria).filter((c): c is string => !!c))]
        .filter((c) => !contexto.categorias.some((e) => e.nome.toLowerCase() === c.toLowerCase())).length
    : 0

  const rodape = {
    arquivo: <Button variant="secondary" onClick={onClose}>Cancelar</Button>,
    colunas: (
      <>
        <Button variant="secondary" onClick={() => setEtapa('arquivo')} disabled={ocupado}>Voltar</Button>
        <Button onClick={() => void revisar()} disabled={ocupado}>{ocupado ? 'Verificando...' : 'Continuar'}</Button>
      </>
    ),
    revisar: (
      <>
        <Button variant="secondary" onClick={() => setEtapa('colunas')} disabled={ocupado}>Voltar</Button>
        <Button onClick={() => void importar()} disabled={ocupado || validas.length === 0}>
          {ocupado ? 'Importando...' : `Importar ${validas.length} produto(s)`}
        </Button>
      </>
    ),
    resultado: <Button onClick={onClose}>Fechar</Button>,
  }[etapa]

  return (
    <Modal title="Importar produtos de planilha" onClose={onClose} footer={rodape}>
      {etapa === 'arquivo' && (
        <div className="flex flex-col gap-4">
          <p className="text-sm">Envie um arquivo <strong>.csv</strong> ou <strong>.xlsx</strong> com um produto por linha e os nomes das colunas na primeira linha. Apenas o <strong>nome</strong> é obrigatório.</p>
          <Button variant="secondary" onClick={baixarModelo} icon={<Download size={18} aria-hidden />} className="self-start">Baixar planilha-modelo</Button>
          <input ref={input} type="file" accept=".csv,.txt,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" id="arquivo-import" onChange={(e) => void escolherArquivo(e.target.files?.[0])} />
          <Button onClick={() => input.current?.click()} disabled={ocupado} icon={<FileSpreadsheet size={18} aria-hidden />} className="self-start">
            {ocupado ? 'Lendo arquivo...' : 'Escolher arquivo'}
          </Button>
          <FormError message={erro} />
          <p className="text-xs text-muted">Limites: 5 MB e 2.000 produtos por arquivo. Códigos de barras já cadastrados são recusados, nunca duplicados.</p>
        </div>
      )}

      {etapa === 'colunas' && mapa && (
        <div className="flex flex-col gap-4">
          <p className="text-sm">Arquivo <strong>{nomeArquivo}</strong>: {matriz.length - 1} linha(s). Confira qual coluna da planilha corresponde a cada informação.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {CAMPOS.map(({ campo, rotulo, obrigatorio }) => (
              <Select
                key={campo}
                label={`${rotulo}${obrigatorio ? ' *' : ''}`}
                value={mapa[campo]}
                onChange={(e) => setMapa({ ...mapa, [campo]: Number(e.target.value) })}
              >
                <option value={-1}>Não importar</option>
                {cabecalhos.map((c, i) => <option key={i} value={i}>{c.trim() || `Coluna ${i + 1}`}</option>)}
              </Select>
            ))}
          </div>
          <FormError message={erro} />
        </div>
      )}

      {etapa === 'revisar' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <Badge tone="ok">{validas.length} pronto(s) para importar</Badge>
            {comErro > 0 && <Badge tone="critical">{comErro} com erro (não serão importados)</Badge>}
            {novasCategorias > 0 && <Badge tone="warning">{novasCategorias} categoria(s) nova(s) serão criadas</Badge>}
          </div>
          {linhas.some((l) => l.erros.length > 0 || l.avisos.length > 0) ? (
            <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm">
              {linhas.filter((l) => l.erros.length > 0 || l.avisos.length > 0).slice(0, 100).map((l) => (
                <li key={l.linha} className="flex gap-2 px-3 py-2">
                  <TriangleAlert size={16} className={`mt-0.5 shrink-0 ${l.erros.length ? 'text-danger' : 'text-warning-text'}`} aria-hidden />
                  <span>
                    <strong>Linha {l.linha}</strong>{l.produto.nome ? ` — ${l.produto.nome}` : ''}
                    {[...l.erros, ...l.avisos].map((m) => <span key={m} className="block text-muted">{m}</span>)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 text-sm"><CheckCircle size={18} className="text-primary" aria-hidden /> Nenhum problema encontrado.</p>
          )}
          {linhas.filter((l) => l.erros.length > 0 || l.avisos.length > 0).length > 100 && (
            <p className="text-xs text-muted">Mostrando os 100 primeiros problemas.</p>
          )}
          <FormError message={erro} />
        </div>
      )}

      {etapa === 'resultado' && resultado && (
        <div className="flex flex-col gap-3 text-sm">
          <p className="flex items-center gap-2 font-medium"><CheckCircle size={20} className="text-primary" aria-hidden /> {resultado.importados} produto(s) importado(s).</p>
          {resultado.categoriasCriadas > 0 && <p>{resultado.categoriasCriadas} categoria(s) criada(s).</p>}
          {resultado.falhas.length > 0 && (
            <>
              <p className="font-medium text-danger-text">{resultado.falhas.length} produto(s) não puderam ser importados:</p>
              <ul className="max-h-48 overflow-y-auto rounded-lg border border-border p-3">
                {resultado.falhas.map((f, i) => <li key={i}>{f.nome}: {f.motivo}</li>)}
              </ul>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}
