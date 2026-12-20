import { Camera, ImagePlus, Info, Search, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Checkbox, Input, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import { FormError } from '../auth/AuthShell'
import type { Local } from '../localizacoes/api'
import { atualizarProduto, buscarPorCodigo, criarProduto, enviarImagem, REGEX_CODIGO, removerImagem } from './api'
import type { Categoria, DadosProduto, Produto, Unidade } from './api'
import { buscarProdutoExterno } from '../../services/produtoExterno'
import { BarcodeScanner } from './BarcodeScanner'
import { prepararImagem } from './imagem'

interface ProdutoFormProps {
  produto: Produto | null
  empresaId: string
  userId: string
  categorias: Categoria[]
  unidades: Unidade[]
  locais: Local[]
  /** URL (assinada) da imagem atual, se houver. */
  imagemAtualUrl?: string
  onSaved: () => void
  onClose: () => void
}

export function ProdutoForm({ produto, empresaId, userId, categorias, unidades, locais, imagemAtualUrl, onSaved, onClose }: ProdutoFormProps) {
  const toast = useToast()
  const [nome, setNome] = useState(produto?.nome ?? '')
  const [marca, setMarca] = useState(produto?.marca ?? '')
  const [codigo, setCodigo] = useState(produto?.codigo_barras ?? '')
  const [categoriaId, setCategoriaId] = useState(produto?.categoria_id ?? '')
  const [unidadeId, setUnidadeId] = useState(
    produto?.unidade_id ?? unidades.find((u) => u.sigla === 'UN')?.id ?? '',
  )
  const [localId, setLocalId] = useState(produto?.localizacao_id ?? '')
  const [descricao, setDescricao] = useState(produto?.descricao ?? '')
  const [minimo, setMinimo] = useState(String(produto?.estoque_minimo ?? 0))
  const [maximo, setMaximo] = useState(produto?.estoque_maximo != null ? String(produto.estoque_maximo) : '')
  const [controlaValidade, setControlaValidade] = useState(produto?.controla_validade ?? true)
  const [ativo, setAtivo] = useState(produto?.ativo ?? true)

  const [novaImagem, setNovaImagem] = useState<Blob | null>(null)
  const [previa, setPrevia] = useState<string | null>(null)
  const [removerAtual, setRemoverAtual] = useState(false)
  const inputArquivo = useRef<HTMLInputElement>(null)

  const [erroCodigo, setErroCodigo] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [camera, setCamera] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const imagemMostrada = previa ?? (removerAtual ? undefined : imagemAtualUrl)

  async function escolherImagem(arquivo: File | undefined) {
    if (!arquivo) return
    setErro(null)
    try {
      const blob = await prepararImagem(arquivo)
      if (previa) URL.revokeObjectURL(previa)
      setNovaImagem(blob)
      setPrevia(URL.createObjectURL(blob))
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível usar esta imagem.')
    }
  }

  function removerImagemEscolhida() {
    if (previa) URL.revokeObjectURL(previa)
    setPrevia(null)
    setNovaImagem(null)
    if (inputArquivo.current) inputArquivo.current.value = ''
    if (imagemAtualUrl) setRemoverAtual(true)
  }

  /** Valida o formato e avisa se o código já pertence a outro produto. */
  async function verificarCodigo(valor = codigo): Promise<boolean> {
    const c = valor.trim()
    setErroCodigo(null)
    if (!c) return true
    if (!REGEX_CODIGO.test(c)) {
      setErroCodigo('Use de 4 a 32 caracteres: letras, números ou hífen.')
      return false
    }
    try {
      const existente = await buscarPorCodigo(c)
      if (existente && existente.id !== produto?.id) {
        setErroCodigo(`Este código já está cadastrado no produto "${existente.nome}".`)
        return false
      }
    } catch (e) {
      setErroCodigo(e instanceof Error ? e.message : 'Não foi possível verificar o código.')
      return false
    }
    return true
  }

  /** Procura o produto na base externa e preenche SÓ os campos que ainda estão vazios. */
  async function buscarDados(codigoParaBuscar = codigo) {
    const c = codigoParaBuscar.trim()
    setAviso(null)
    if (!c) return setErroCodigo('Digite ou leia um código de barras primeiro.')
    if (!(await verificarCodigo(c))) return
    setBuscando(true)
    try {
      const achado = await buscarProdutoExterno(c)
      if (!achado) {
        setAviso('Produto não encontrado na base externa. Preencha os dados manualmente.')
        return
      }
      if (!nome.trim()) setNome(achado.nome)
      if (!marca.trim() && achado.marca) setMarca(achado.marca)
      if (!descricao.trim() && achado.descricao) setDescricao(achado.descricao)
      setAviso(`Dados sugeridos pelo ${achado.fonte} (base colaborativa, pode haver erros). Confira e corrija antes de salvar.`)
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Não foi possível consultar a base de produtos.')
    } finally {
      setBuscando(false)
    }
  }

  function codigoLido(lido: string) {
    setCamera(false)
    setCodigo(lido)
    if (!produto) void buscarDados(lido)
    else void verificarCodigo(lido)
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    const min = Number(minimo.replace(',', '.'))
    const max = maximo.trim() === '' ? null : Number(maximo.replace(',', '.'))
    if (nome.trim().length < 1) return setErro('Informe o nome do produto.')
    if (!Number.isFinite(min) || min < 0) return setErro('O estoque mínimo deve ser zero ou maior.')
    if (max !== null && (!Number.isFinite(max) || max < min)) return setErro('O estoque máximo deve ser maior ou igual ao mínimo.')

    setSalvando(true)
    try {
      if (!(await verificarCodigo())) return

      let imagemPath = produto?.imagem_path ?? null
      const caminhoAntigo = imagemPath
      if (novaImagem) imagemPath = await enviarImagem(empresaId, novaImagem)
      else if (removerAtual) imagemPath = null

      const dados: DadosProduto = {
        nome: nome.trim(),
        marca: marca.trim() || null,
        codigo_barras: codigo.trim() || null,
        categoria_id: categoriaId || null,
        unidade_id: unidadeId || null,
        localizacao_id: localId || null,
        descricao: descricao.trim() || null,
        imagem_path: imagemPath,
        estoque_minimo: min,
        estoque_maximo: max,
        controla_validade: controlaValidade,
        ativo,
      }
      try {
        if (produto) await atualizarProduto(produto.id, dados)
        else await criarProduto(empresaId, userId, dados)
      } catch (e) {
        // Não deixa imagem "órfã" no armazenamento se o cadastro falhou.
        if (novaImagem && imagemPath) await removerImagem(imagemPath)
        throw e
      }
      // Produto salvo: apaga a imagem antiga, se foi trocada ou removida (falha aqui não importa).
      if (caminhoAntigo && caminhoAntigo !== imagemPath) void removerImagem(caminhoAntigo)

      toast.success(produto ? 'Produto atualizado.' : 'Produto cadastrado.')
      onSaved()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      title={produto ? 'Editar produto' : 'Novo produto'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={salvando}>Cancelar</Button>
          <Button type="submit" form="form-produto" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar produto'}</Button>
        </>
      }
    >
      <form id="form-produto" onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-2">
          <Input
            label="Código de barras"
            inputMode="numeric"
            value={codigo}
            error={erroCodigo ?? undefined}
            hint={erroCodigo ? undefined : 'Use o leitor, a câmera ou digite. Depois confira os dados abaixo.'}
            onChange={(e) => { setCodigo(e.target.value); setErroCodigo(null); setAviso(null) }}
            onBlur={() => void verificarCodigo()}
            // Leitores externos "digitam" o código e apertam Enter: não deve enviar o formulário.
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!produto && !nome.trim()) void buscarDados(); else void verificarCodigo() } }}
            maxLength={32}
            autoFocus={!produto}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setCamera(true)} icon={<Camera size={18} aria-hidden />}>Ler com a câmera</Button>
            <Button variant="secondary" onClick={() => void buscarDados()} disabled={buscando} icon={<Search size={18} aria-hidden />}>
              {buscando ? 'Buscando...' : 'Buscar dados do produto'}
            </Button>
          </div>
          {aviso && (
            <p role="status" className="flex items-start gap-2 rounded-lg bg-primary-soft/50 px-3 py-2 text-sm text-primary-soft-text">
              <Info size={18} className="mt-0.5 shrink-0" aria-hidden /> {aviso}
            </p>
          )}
        </div>
        <Input label="Nome do produto *" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={160} autoFocus={!!produto} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Marca" value={marca} onChange={(e) => setMarca(e.target.value)} maxLength={80} />
          <Select label="Categoria" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
            <option value="">Sem categoria</option>
            {categorias.filter((c) => c.ativa || c.id === categoriaId).map((c) => (
              <option key={c.id} value={c.id}>{c.nome}{c.ativa ? '' : ' (inativa)'}</option>
            ))}
          </Select>
          <Select label="Unidade de medida" value={unidadeId} onChange={(e) => setUnidadeId(e.target.value)}>
            <option value="">Não informada</option>
            {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome} ({u.sigla})</option>)}
          </Select>
          <Select label="Localização padrão" value={localId} onChange={(e) => setLocalId(e.target.value)} hint="Novos lotes entram neste local. Os que já existem não mudam.">
            <option value="">Não definida</option>
            {locais.filter((l) => l.ativa || l.id === localId).map((l) => (
              <option key={l.id} value={l.id}>{l.nome}{l.ativa ? '' : ' (inativo)'}</option>
            ))}
          </Select>
          <Input label="Estoque mínimo" type="number" min={0} step="any" value={minimo} onChange={(e) => setMinimo(e.target.value)} hint="Abaixo disso, o produto entra em alerta." />
          <Input label="Estoque máximo" type="number" min={0} step="any" value={maximo} onChange={(e) => setMaximo(e.target.value)} hint="Opcional." />
        </div>
        <Textarea label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={1000} />

        <div>
          <p className="mb-1.5 text-sm font-medium">Foto do produto</p>
          <div className="flex items-center gap-4">
            <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-bg">
              {imagemMostrada ? (
                <img src={imagemMostrada} alt="Foto do produto" className="size-full object-cover" />
              ) : (
                <ImagePlus size={28} className="text-muted" aria-hidden />
              )}
            </div>
            <div className="flex flex-col gap-2">
              {/* Em celulares, "capture" oferece a câmera; em computadores abre o seletor de arquivos. */}
              <input
                ref={inputArquivo}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                id="foto-produto"
                onChange={(e) => void escolherImagem(e.target.files?.[0])}
              />
              <Button variant="secondary" onClick={() => inputArquivo.current?.click()} icon={<ImagePlus size={18} aria-hidden />}>
                {imagemMostrada ? 'Trocar foto' : 'Tirar ou escolher foto'}
              </Button>
              {imagemMostrada && (
                <Button variant="ghost" onClick={removerImagemEscolhida} icon={<Trash2 size={18} aria-hidden />}>Remover foto</Button>
              )}
            </div>
          </div>
        </div>

        <Checkbox label="Controlar validade" hint="Desmarque para produtos sem prazo de validade." checked={controlaValidade} onChange={(e) => setControlaValidade(e.target.checked)} />
        <Checkbox label="Produto ativo" hint="Produtos inativos ficam fora das listas de trabalho." checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
        <FormError message={erro} />
      </form>
      {camera && <BarcodeScanner onDetected={codigoLido} onClose={() => setCamera(false)} />}
    </Modal>
  )
}
