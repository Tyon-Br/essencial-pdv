import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { FormaPagamento, ItemCarrinho, Produto, ProdutoGrupo } from '../lib/types'
import { dinheiro, erroTexto, lerValor, semAcento } from '../lib/format'
import { linkWhatsApp, telefoneValido, textoCupom, type DadosCupom } from '../lib/cupom'
import { calcularVariacoes } from '../lib/variacao'
import CupomImagem from '../components/CupomImagem'
import PedidosSite, { type PedidoSite } from '../components/PedidosSite'
import { CHAVE_LEVAR } from './Pedidos'

type Ordem = 'preco' | 'preco-desc' | 'nome'
const ORDENS: { id: Ordem; nome: string }[] = [
  { id: 'preco', nome: 'Menor preço' },
  { id: 'preco-desc', nome: 'Maior preço' },
  { id: 'nome', nome: 'Nome' },
]

type Filtro = { id: string; nome: string; testa: (p: Produto) => boolean }

const primeiraPalavra = (p: Produto) => semAcento((p.nome_cupom || p.nome).split(/\s+/)[0] ?? '')
const ehBij = (p: Produto) => semAcento(p.categoria ?? '').startsWith('bijuteria')
const ehMaq = (p: Produto) => semAcento(p.categoria ?? '').startsWith('maquiagem')

const FILTROS: Filtro[] = [
  { id: 'todos', nome: 'Todos', testa: () => true },
  { id: 'bij', nome: 'Bijuterias', testa: ehBij },
  { id: 'maq', nome: 'Maquiagem', testa: ehMaq },
  { id: 'brinco', nome: 'Brincos', testa: (p) => ['brinco', 'trio'].includes(primeiraPalavra(p)) },
  { id: 'colar', nome: 'Colares', testa: (p) => primeiraPalavra(p) === 'colar' },
  { id: 'pulseira', nome: 'Pulseiras', testa: (p) => ['pulseira', 'bracelete', 'tornozeleira'].includes(primeiraPalavra(p)) },
  { id: 'kit', nome: 'Kits', testa: (p) => primeiraPalavra(p) === 'kit' },
]

/** Quantidade do item: dá para digitar (5 + Enter) ou usar as setas do teclado. */
function CampoQtd({ id, valor, onMudar, onEnter }: { id: string; valor: number; onMudar: (n: number) => void; onEnter: () => void }) {
  const [txt, setTxt] = useState(String(valor))
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (document.activeElement !== ref.current) setTxt(String(valor)) }, [valor])
  return (
    <input ref={ref} data-qtd={id} className="qtd-campo" inputMode="numeric" aria-label="Quantidade" value={txt}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const v = e.target.value.replace(/\D/g, '').slice(0, 4)
        setTxt(v)
        const n = parseInt(v, 10)
        if (n > 0) onMudar(n)
      }}
      onBlur={() => setTxt(String(valor))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); onEnter() }
        if (e.key === 'ArrowUp') { e.preventDefault(); onMudar(valor + 1); setTxt(String(valor + 1)) }
        if (e.key === 'ArrowDown' && valor > 1) { e.preventDefault(); onMudar(valor - 1); setTxt(String(valor - 1)) }
      }} />
  )
}

// Um cartão da grade: um produto sozinho ou um produto com vários modelos/tons.
type Cartao =
  | { k: 'p'; id: string; p: Produto }
  | { k: 'g'; id: string; nome: string; modelos: Produto[]; preco: number; estoque: number; foto: string | null; maq: boolean }

const nomeModelo = (p: Produto) => (p.modelo || p.nome_cupom || p.nome)

function estoqueBaixo(p: Produto) {
  return p.estoque > 0 && p.estoque <= Math.max(Number(p.estoque_minimo) || 0, 2)
}

export default function Venda() {
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [grupos, setGrupos] = useState<Map<string, string>>(new Map())
  const [escolher, setEscolher] = useState<string | null>(null) // produto com modelos aberto para escolher
  const [formas, setFormas] = useState<FormaPagamento[]>([])
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [ordem, setOrdem] = useState<Ordem>(() => (localStorage.getItem('pdv-ordem') as Ordem) || 'preco')
  const [carrinho, setCarrinho] = useState<ItemCarrinho[]>([])
  const [forma, setForma] = useState('pix')
  const [parcelas, setParcelas] = useState(2)
  const [descontoTxt, setDescontoTxt] = useState('')
  const [recebidoTxt, setRecebidoTxt] = useState('')
  const [descontoModo, setDescontoModo] = useState<'reais' | 'pct'>('reais')
  const [mostrarCliente, setMostrarCliente] = useState(false)
  const [telefone, setTelefone] = useState('')
  const [nomeCliente, setNomeCliente] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [concluida, setConcluida] = useState<{ cupom: DadosCupom; telefone: string } | null>(null)
  const [semNumeroOk, setSemNumeroOk] = useState(false) // escolheu enviar sem número
  const [pedirNumero, setPedirNumero] = useState(false)
  const telRef = useRef<HTMLInputElement>(null)
  const [telCupom, setTelCupom] = useState('') // celular para mandar o cupom (pode ser digitado depois da venda)
  const buscaRef = useRef<HTMLInputElement>(null)
  const itensRef = useRef<HTMLDivElement>(null)
  // Último produto adicionado: a lista rola até ele, pisca e (no clique) o cursor vai para a quantidade
  const [foco, setFoco] = useState<{ id: string; alvo: 'qtd' | 'busca'; vez: number } | null>(null)
  // Pedidos feitos na vitrine: esperam aqui até a retirada; só viram venda (e baixam estoque) ao finalizar
  const [pedidos, setPedidos] = useState<PedidoSite[]>([])
  const [verPedidos, setVerPedidos] = useState(false)
  const [pedidoAtual, setPedidoAtual] = useState<{ id: string; numero: number; faltam: string[] } | null>(null)

  async function carregar() {
    const [p, f, g] = await Promise.all([
      supabase.from('produtos').select('*').eq('ativo', true).order('nome_cupom'),
      supabase.from('formas_pagamento').select('*').eq('ativo', true).order('ordem'),
      supabase.from('produto_grupos').select('id, nome'),
    ])
    setGrupos(new Map(((g.data ?? []) as ProdutoGrupo[]).map((x) => [x.id, x.nome])))
    if (p.error) setErro(p.error.message)
    setProdutos((p.data ?? []) as Produto[])
    setFormas((f.data ?? []) as FormaPagamento[])
    carregarPedidos()
  }
  async function carregarPedidos() {
    const r = await supabase.from('site_pedidos').select('id, numero, status, itens, total, criado_em').eq('status', 'pendente').order('criado_em')
    if (!r.error) setPedidos((r.data ?? []) as PedidoSite[])
  }
  useEffect(() => { carregar() }, [])
  useEffect(() => {
    const t = setInterval(carregarPedidos, 60000)
    return () => clearInterval(t)
  }, [])

  function levarPedido(pd: PedidoSite) {
    if (pedidoAtual?.id === pd.id) { setVerPedidos(false); return }
    if (carrinho.length && !window.confirm('A venda atual tem itens. Trocar pelos itens do pedido?')) return
    const porId = new Map(produtos.map((p) => [p.id, p]))
    const novo: ItemCarrinho[] = []
    const faltam: string[] = []
    for (const i of pd.itens) {
      const p = i.produto_id ? porId.get(i.produto_id) : undefined
      if (p) novo.push({ produto: p, quantidade: i.qtd, preco_unit: Number(i.preco) })
      else faltam.push(`${i.qtd}x ${i.nome}`)
    }
    setCarrinho(novo)
    setPedidoAtual({ id: pd.id, numero: pd.numero, faltam })
    setVerPedidos(false)
  }
  // Veio da área Pedidos com "Levar para a venda"
  useEffect(() => {
    const id = sessionStorage.getItem(CHAVE_LEVAR)
    if (!id || !produtos.length) return
    sessionStorage.removeItem(CHAVE_LEVAR)
    const pd = pedidos.find((x) => x.id === id)
    if (!pd) {
      supabase.from('site_pedidos').select('id, numero, status, itens, total, criado_em').eq('id', id).maybeSingle().then(({ data }) => {
        const p = data as PedidoSite | null
        if (p && p.status === 'pendente') levarPedido(p)
        else if (p) setErro(`O pedido nº ${p.numero} já foi ${p.status === 'cancelado' ? 'cancelado' : 'lançado'}.`)
      })
      return
    }
    levarPedido(pd)
  }, [produtos, pedidos])

  async function cancelarPedido(pd: PedidoSite) {
    if (!window.confirm(`Cancelar o pedido nº ${pd.numero}? O estoque não muda.`)) return
    const { error } = await supabase.from('site_pedidos').update({ status: 'cancelado' }).eq('id', pd.id).eq('status', 'pendente')
    if (error) { setErro(erroTexto(error)); return }
    if (pedidoAtual?.id === pd.id) { setPedidoAtual(null); setCarrinho([]) }
    carregarPedidos()
  }

  useEffect(() => { localStorage.setItem('pdv-ordem', ordem) }, [ordem])

  const variacoes = useMemo(() => calcularVariacoes(produtos), [produtos])

  const lista = useMemo(() => {
    const f = FILTROS.find((x) => x.id === filtro) ?? FILTROS[0]
    const partes = semAcento(busca.trim()).split(/\s+/).filter(Boolean)
    const filtrada = produtos.filter((p) => {
      if (!f.testa(p)) return false
      if (!partes.length) return true
      const alvo = semAcento(`${p.codigo} ${p.codigo_barras ?? ''} ${p.nome} ${p.nome_cupom} ${p.fornecedor ?? ''} ${variacoes.get(p.id) ?? ''}`)
      return partes.every((x) => alvo.includes(x))
    })
    const porNome = (a: Produto, b: Produto) =>
      (a.nome_cupom || a.nome).localeCompare(b.nome_cupom || b.nome, 'pt-BR') ||
      (variacoes.get(a.id) ?? '').localeCompare(variacoes.get(b.id) ?? '', 'pt-BR') ||
      a.codigo.localeCompare(b.codigo)
    return filtrada.sort((a, b) => {
      if (ordem === 'nome') return porNome(a, b) || Number(a.preco) - Number(b.preco)
      const d = Number(a.preco) - Number(b.preco)
      return (ordem === 'preco' ? d : -d) || porNome(a, b)
    })
  }, [busca, filtro, ordem, produtos, variacoes])

  // Modelos ativos de cada produto com modelos (só conta como grupo com 2 ou mais)
  const modelosPorGrupo = useMemo(() => {
    const m = new Map<string, Produto[]>()
    for (const p of produtos) if (p.grupo_id && grupos.has(p.grupo_id)) m.set(p.grupo_id, [...(m.get(p.grupo_id) ?? []), p])
    for (const [k, v] of m) {
      if (v.length < 2) m.delete(k)
      else v.sort((a, b) => nomeModelo(a).localeCompare(nomeModelo(b), 'pt-BR'))
    }
    return m
  }, [produtos, grupos])

  const cartoes = useMemo<Cartao[]>(() => {
    const saida: Cartao[] = []
    const vistos = new Set<string>()
    for (const p of lista) {
      const g = p.grupo_id ? modelosPorGrupo.get(p.grupo_id) : undefined
      if (!g) { saida.push({ k: 'p', id: p.id, p }); continue }
      if (vistos.has(p.grupo_id!)) continue
      vistos.add(p.grupo_id!)
      saida.push({
        k: 'g', id: p.grupo_id!, nome: grupos.get(p.grupo_id!) ?? p.nome_cupom, modelos: g,
        preco: Math.min(...g.map((x) => Number(x.preco))), estoque: g.reduce((s, x) => s + x.estoque, 0),
        foto: g.find((x) => x.foto_url)?.foto_url ?? null, maq: ehMaq(g[0]),
      })
    }
    return saida
  }, [lista, modelosPorGrupo, grupos])

  const noCarrinho = useMemo(() => new Map(carrinho.map((x) => [x.produto.id, x.quantidade])), [carrinho])

  function adicionar(p: Produto, alvo: 'qtd' | 'busca' = 'qtd') {
    setCarrinho((c) => {
      const i = c.findIndex((x) => x.produto.id === p.id)
      if (i >= 0) return c.map((x, j) => (j === i ? { ...x, quantidade: x.quantidade + 1 } : x))
      return [...c, { produto: p, quantidade: 1, preco_unit: Number(p.preco) }]
    })
    setBusca('')
    setFoco((f) => ({ id: p.id, alvo, vez: (f?.vez ?? 0) + 1 }))
    if (alvo === 'busca') buscaRef.current?.focus()
  }

  useEffect(() => {
    if (!foco) return
    const linha = itensRef.current?.querySelector<HTMLElement>(`[data-item="${foco.id}"]`)
    if (!linha) return
    linha.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    linha.animate?.([{ backgroundColor: 'rgba(214, 133, 154, .28)' }, { backgroundColor: 'rgba(214, 133, 154, 0)' }], { duration: 1100, easing: 'ease-out' })
    if (foco.alvo === 'qtd') linha.querySelector<HTMLInputElement>('[data-qtd]')?.focus()
  }, [foco])

  function aoTeclar(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') { setBusca(''); return }
    if (e.key !== 'Enter') return
    e.preventDefault()
    const t = busca.trim().toLowerCase()
    if (!t) return
    // o leitor de código de barras digita o código e aperta Enter
    const exato = produtos.find((p) => p.codigo.toLowerCase() === t || (p.codigo_barras ?? '').toLowerCase() === t)
    if (exato) return adicionar(exato, 'busca')
    if (cartoes.length === 1) {
      const c = cartoes[0]
      if (c.k === 'p') adicionar(c.p, 'busca'); else setEscolher(c.id)
    }
  }

  function mudarQtd(id: string, delta: number) {
    setCarrinho((c) => c.flatMap((x) => {
      if (x.produto.id !== id) return [x]
      const q = x.quantidade + delta
      return q <= 0 ? [] : [{ ...x, quantidade: q }]
    }))
  }
  function definirQtd(id: string, n: number) {
    setCarrinho((c) => c.map((x) => (x.produto.id === id ? { ...x, quantidade: n } : x)))
  }
  function mudarPreco(id: string, txt: string) {
    setCarrinho((c) => c.map((x) => (x.produto.id === id ? { ...x, preco_unit: lerValor(txt) } : x)))
  }

  const itens = carrinho.reduce((s, x) => s + x.quantidade, 0)
  const subtotal = carrinho.reduce((s, x) => s + x.preco_unit * x.quantidade, 0)
  const descontoValor = lerValor(descontoTxt)
  const desconto = Math.min(
    Math.round((descontoModo === 'pct' ? (subtotal * Math.min(descontoValor, 100)) / 100 : descontoValor) * 100) / 100,
    subtotal,
  )
  const total = subtotal - desconto
  // Pagamento em dinheiro: quanto a cliente entregou e o troco
  const recebido = forma === 'dinheiro' && recebidoTxt.trim() ? lerValor(recebidoTxt) : null
  const troco = recebido !== null ? Math.round((recebido - total) * 100) / 100 : null
  const faltaDinheiro = troco !== null && troco < 0
  const notas = [5, 10, 20, 50, 100, 200].filter((n) => n > total + 0.004).slice(0, 3)

  async function finalizar() {
    if (!carrinho.length || salvando) return
    if (faltaDinheiro) { setErro(`O valor recebido é menor que o total. Faltam ${dinheiro(-(troco ?? 0))}.`); return }
    setSalvando(true); setErro('')
    try {
      const { data, error } = await supabase.rpc('registrar_venda', {
        p_itens: carrinho.map((x) => ({ produto_id: x.produto.id, quantidade: x.quantidade, preco_unit: x.preco_unit })),
        p_forma: forma,
        p_parcelas: forma === 'credito_parcelado' ? parcelas : 1,
        p_desconto: desconto,
        p_cliente_telefone: telefone || null,
        p_cliente_nome: nomeCliente || null,
      })
      if (error) throw error
      const r = data as { venda_id: string; numero: number; total: number }
      // Dinheiro: guarda o valor recebido e o troco (se falhar, a venda continua registrada)
      if (recebido !== null) await supabase.rpc('registrar_recebido', { p_venda_id: r.venda_id, p_recebido: recebido })
      // Pedido do site retirado: marca como confirmado e liga à venda (se falhar, a venda continua registrada)
      if (pedidoAtual) {
        const { error: ep } = await supabase.from('site_pedidos').update({ status: 'confirmado', venda_id: r.venda_id }).eq('id', pedidoAtual.id)
        if (ep) setErro(`A venda foi registrada, mas o pedido nº ${pedidoAtual.numero} não foi marcado como confirmado: ${erroTexto(ep)}`)
        setPedidoAtual(null)
        carregarPedidos()
      }
      setTelCupom(telefone); setSemNumeroOk(false); setPedirNumero(false)
      setConcluida({
        telefone,
        cupom: {
          numero: r.numero,
          criado_em: new Date().toISOString(),
          forma_pagamento: forma,
          parcelas,
          subtotal,
          desconto,
          total: Number(r.total),
          cliente_nome: nomeCliente || null,
          recebido,
          troco: recebido !== null ? troco : null,
          itens: carrinho.map((x) => ({ codigo: x.produto.codigo, nome_cupom: x.produto.nome_cupom, quantidade: x.quantidade, preco_unit: x.preco_unit })),
        },
      })
      setCarrinho([]); setDescontoTxt(''); setRecebidoTxt(''); setTelefone(''); setNomeCliente(''); setForma('pix'); setMostrarCliente(false)
      carregar()
    } catch (e) {
      setErro(erroTexto(e))
    } finally {
      setSalvando(false)
    }
  }

  function novaVenda() {
    setConcluida(null)
    setTimeout(() => buscaRef.current?.focus(), 50)
  }

  // Atalhos: F2 busca, F9 finaliza (ou começa nova venda), Esc limpa a busca
  const atalho = useRef<(e: KeyboardEvent) => void>(() => {})
  atalho.current = (e: KeyboardEvent) => {
    if (e.key === 'F2') { e.preventDefault(); if (concluida) novaVenda(); else buscaRef.current?.focus() }
    if (e.key === 'F9') { e.preventDefault(); if (concluida) novaVenda(); else finalizar() }
    if (e.key === 'Escape' && escolher) { e.preventDefault(); setEscolher(null); buscaRef.current?.focus(); return }
    if (e.key === 'Escape' && concluida) { e.preventDefault(); novaVenda() }
  }
  useEffect(() => {
    const h = (e: KeyboardEvent) => atalho.current(e)
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  if (concluida) {
    const texto = textoCupom(concluida.cupom)
    const telOk = telefoneValido(telCupom)
    const zap = linkWhatsApp(telOk, texto)
    // Sem número válido: avisa e pede o celular antes de abrir o WhatsApp
    const podeAbrir = () => {
      if (telOk || semNumeroOk) return true
      setPedirNumero(true)
      setTimeout(() => telRef.current?.focus(), 30)
      return false
    }
    return (
      <div className="concluida-fundo" onClick={e => { if (e.target === e.currentTarget) novaVenda() }}>
      <div className="card concluida">
        <button className="fechar-x" onClick={novaVenda} aria-label="Fechar e começar nova venda" title="Fechar (Esc)">✕</button>
        <CupomImagem cupom={concluida.cupom} whatsapp={zap} podeAbrir={podeAbrir}
          antes={<>
            <div className="concluida-topo">
              <div className="check"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
              <div>
                <div className="mudo">Venda nº {concluida.cupom.numero} registrada</div>
                <p className="destaque">{dinheiro(concluida.cupom.total)}</p>
              </div>
            </div>
            {concluida.cupom.recebido != null && (
              <p className="troco-final">Recebido {dinheiro(concluida.cupom.recebido)} · <b>Troco {dinheiro(concluida.cupom.troco ?? 0)}</b></p>
            )}
            <div className="passo">1. Enviar o cupom para a cliente</div>
            <label className={telOk ? 'tel-cupom ok' : 'tel-cupom'}>
              <span>WhatsApp da cliente</span>
              <input ref={telRef} inputMode="tel" placeholder="(43) 99999-9999" value={telCupom}
                onChange={(e) => { setTelCupom(e.target.value); setPedirNumero(false) }} autoFocus={!concluida.telefone} />
            </label>
            {!telOk && pedirNumero && (
              <div className="aviso-numero">
                <b>{telCupom.trim() ? 'Confira o número: falta o DDD ou algum dígito.' : 'Antes de enviar, digite o WhatsApp da cliente.'}</b>
                <span>Assim a conversa dela já abre direto.</span>
                <button className="link" onClick={() => { setSemNumeroOk(true); setPedirNumero(false) }}>Enviar sem número (escolher o contato no WhatsApp)</button>
              </div>
            )}
          </>}
          depois={<>
            <div className="linha-botoes texto-zap">
              <a className="botao" href={zap} target="_blank" rel="noreferrer" onClick={(e) => { if (!podeAbrir()) e.preventDefault() }}>
                Enviar só o texto
              </a>
              <button onClick={() => navigator.clipboard.writeText(texto)}>Copiar texto</button>
            </div>
            <details className="ver-texto"><summary>Ver o cupom em texto</summary><pre className="cupom">{texto}</pre></details>
            <div className="passo">2. Depois de enviar</div>
            <button className="nova-venda" onClick={novaVenda}>Começar nova venda <kbd>F9</kbd></button>
          </>}
        />
      </div>
      </div>
    )
  }

  return (
    <div className="venda">
      {escolher && modelosPorGrupo.get(escolher) && (() => {
        const ms = modelosPorGrupo.get(escolher)!
        const maq = ehMaq(ms[0])
        return (
          <div className="modal-fundo" onClick={(e) => { if (e.target === e.currentTarget) { setEscolher(null); buscaRef.current?.focus() } }}>
            <div className="card escolher-modelo" role="dialog" aria-label="Escolher modelo">
              <button className="fechar-x" aria-label="Fechar" onClick={() => { setEscolher(null); buscaRef.current?.focus() }}>✕</button>
              <h3>Escolha o {maq ? 'tom' : 'modelo'}</h3>
              <p className="mudo pequeno">{grupos.get(escolher)} · {ms.length} {maq ? 'tons' : 'modelos'}</p>
              <div className="grade-produtos">
                {ms.map((m) => (
                  <button key={m.id} className={`produto ${maq ? 'maq' : 'bij'}`}
                    onClick={() => { adicionar(m); setEscolher(null) }} title={`${m.codigo} · ${m.nome}`}>
                    {noCarrinho.get(m.id) ? <span className="qtd-no-carrinho">{noCarrinho.get(m.id)}</span> : null}
                    <div className="miniatura">
                      {m.foto_url ? <img src={m.foto_url} alt="" loading="lazy" /> : nomeModelo(m).charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="tipo">{m.codigo}</div>
                      <div className="nome">{nomeModelo(m)}</div>
                    </div>
                    <div className="rodape">
                      <span className="preco-card">{dinheiro(m.preco)}</span>
                      <span className={`selo ${m.estoque <= 0 ? 'zero' : estoqueBaixo(m) ? 'baixo' : ''}`}>{m.estoque <= 0 ? 'sem estoque' : `${m.estoque} un`}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )
      })()}
      <section className="card catalogo">
        <div className="busca-wrap">
          <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input
            ref={buscaRef}
            autoFocus
            className="busca"
            placeholder="Buscar produto ou passar o leitor de código"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={aoTeclar}
          />
          <kbd>F2</kbd>
        </div>
        <div className="pilulas">
          {FILTROS.map((f, i) => (
            <span key={f.id} style={{ display: 'contents' }}>
              {i === 3 && <span className="sep" />}
              <button className={filtro === f.id ? 'ativa' : ''} onClick={() => { setFiltro(f.id); buscaRef.current?.focus() }}>{f.nome}</button>
            </span>
          ))}
        </div>
        <div className="contagem">
          <span>{cartoes.length} {cartoes.length === 1 ? 'produto' : 'produtos'}</span>
          <label className="ordenar">
            Ordenar
            <select value={ordem} onChange={(e) => { setOrdem(e.target.value as Ordem); buscaRef.current?.focus() }}>
              {ORDENS.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
          </label>
        </div>
        <div className="rolagem">
        <div className="grade-produtos">
          {cartoes.map((c) => {
            if (c.k === 'g') {
              const q = c.modelos.reduce((s, m) => s + (noCarrinho.get(m.id) ?? 0), 0)
              return (
                <button key={'g' + c.id} className={`produto ${c.maq ? 'maq' : 'bij'} com-modelos`} onClick={() => setEscolher(c.id)} title={`${c.nome} · ${c.modelos.length} ${c.maq ? 'tons' : 'modelos'}`}>
                  {q ? <span className="qtd-no-carrinho">{q}</span> : null}
                  <div className="miniatura">
                    {c.foto ? <img src={c.foto} alt="" loading="lazy" /> : c.nome.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="tipo">{c.modelos.length} {c.maq ? 'tons' : 'modelos'}</div>
                    <div className="nome">{c.nome}</div>
                    <div className="variacao">toque para escolher</div>
                  </div>
                  <div className="rodape">
                    <span className="preco-card">{dinheiro(c.preco)}</span>
                    <span className={`selo ${c.estoque <= 0 ? 'zero' : ''}`}>{c.estoque <= 0 ? 'sem estoque' : `${c.estoque} un`}</span>
                  </div>
                </button>
              )
            }
            const p = c.p
            const q = noCarrinho.get(p.id)
            const v = variacoes.get(p.id)
            return (
              <button key={p.id} className={`produto ${ehMaq(p) ? 'maq' : 'bij'}`} onClick={() => adicionar(p)} title={`${p.codigo} · ${p.nome}`}>
                {q ? <span className="qtd-no-carrinho">{q}</span> : null}
                <div className="miniatura">
                  {p.foto_url ? <img src={p.foto_url} alt="" loading="lazy" /> : (p.nome_cupom || p.nome).charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="tipo">{p.codigo}</div>
                  <div className="nome">{p.nome_cupom}</div>
                  <div className="variacao">{v ?? ""}</div>
                </div>
                <div className="rodape">
                  <span className="preco-card">{dinheiro(p.preco)}</span>
                  <span className={`selo ${p.estoque <= 0 ? 'zero' : estoqueBaixo(p) ? 'baixo' : ''}`}>
                    {p.estoque <= 0 ? 'sem estoque' : `${p.estoque} un`}
                  </span>
                </div>
              </button>
            )
          })}
          {!cartoes.length && <div className="vazio">Nada encontrado.</div>}
        </div>
        </div>
      </section>

      <section className="card checkout">
        <div className="checkout-topo">
          <div>
            <h2>Venda atual</h2>
            <span className="mudo">{itens ? `${itens} ${itens === 1 ? 'item' : 'itens'}` : 'Nenhum item'}</span>
          </div>
          <div className="checkout-acoes">
            {pedidos.length > 0 && <button className="pedidos-botao" onClick={() => setVerPedidos(true)}>Pedidos do site <b>{pedidos.length}</b></button>}
            {carrinho.length > 0 && <button className="link" onClick={() => { setCarrinho([]); setPedidoAtual(null) }}>Limpar</button>}
          </div>
        </div>
        {pedidoAtual && (
          <div className="pedido-atual">
            <span>Pedido nº {pedidoAtual.numero} do site. O estoque baixa quando você finalizar.</span>
            <button className="link" onClick={() => setPedidoAtual(null)}>Soltar</button>
            {pedidoAtual.faltam.length > 0 && <small>Lance pela busca: {pedidoAtual.faltam.join(', ')}</small>}
          </div>
        )}
        {verPedidos && (
          <PedidosSite pedidos={pedidos} atualId={pedidoAtual?.id ?? null} onLevar={levarPedido} onCancelar={cancelarPedido} onFechar={() => setVerPedidos(false)} />
        )}

        <div className="itens" ref={itensRef}>
          {!carrinho.length && (
            <div className="carrinho-vazio">
              <div>
                <div className="logo-script">E</div>
                Toque num produto ou passe o leitor para começar.
              </div>
            </div>
          )}
          {carrinho.map((x) => (
            <div className="item" key={x.produto.id} data-item={x.produto.id}>
              <div className="info">
                <div className="nome">{x.produto.nome_cupom}</div>
                <div className="sub">{x.produto.codigo}{variacoes.get(x.produto.id) ? ` · ${variacoes.get(x.produto.id)}` : ''}</div>
              </div>
              <div className="qtd">
                <button onClick={() => mudarQtd(x.produto.id, -1)} aria-label="Menos">−</button>
                <CampoQtd id={x.produto.id} valor={x.quantidade} onMudar={(n) => definirQtd(x.produto.id, n)} onEnter={() => buscaRef.current?.focus()} />
                <button onClick={() => mudarQtd(x.produto.id, 1)} aria-label="Mais">+</button>
              </div>
              <label className="preco-item" title="Preço unitário">
                <input inputMode="decimal" defaultValue={x.preco_unit.toFixed(2).replace('.', ',')}
                  onBlur={(e) => mudarPreco(x.produto.id, e.target.value)} />
              </label>
              <div className="total-item">{dinheiro(x.preco_unit * x.quantidade)}</div>
              {x.quantidade > x.produto.estoque && <div className="aviso-estoque">No sistema há {x.produto.estoque} em estoque.</div>}
            </div>
          ))}
        </div>

        <div className="fechar">
          <div className="totais">
            <div className="sub-desc">
              <span className="mudo">Subtotal <b>{dinheiro(subtotal)}</b></span>
              <span className="mudo">Desconto{desconto > 0 && descontoModo === 'pct' ? ` (${dinheiro(desconto)})` : ''}</span>
              <span className="desconto">
                <span className="alterna">
                  <button className={descontoModo === 'reais' ? 'ativa' : ''} onClick={() => setDescontoModo('reais')}>R$</button>
                  <button className={descontoModo === 'pct' ? 'ativa' : ''} onClick={() => setDescontoModo('pct')}>%</button>
                </span>
                <input inputMode="decimal" value={descontoTxt} onChange={(e) => setDescontoTxt(e.target.value)} placeholder="0" />
              </span>
            </div>
            <div className="total"><span>Total</span><b>{dinheiro(total)}</b></div>
          </div>

          <div className="formas">
            {formas.map((f) => (
              <button key={f.codigo} className={forma === f.codigo ? 'selecionada' : ''} onClick={() => setForma(f.codigo)}>{f.nome}</button>
            ))}
          </div>
          {forma === 'credito_parcelado' && (
            <label className="inline">Parcelas
              <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>{n}x de {dinheiro(total / n)}</option>
                ))}
              </select>
            </label>
          )}

          {forma === 'dinheiro' && (
            <div className="recebido">
              <div className="linha-recebido">
                <input inputMode="decimal" aria-label="Valor recebido" placeholder="Recebido R$" value={recebidoTxt} onChange={(e) => setRecebidoTxt(e.target.value)} />
                <div className="notas">
                <button onClick={() => setRecebidoTxt(String(total.toFixed(2)).replace('.', ','))}>Exato</button>
                  {notas.map((n) => <button key={n} onClick={() => setRecebidoTxt(String(n))}>{n}</button>)}
                </div>
              </div>
              {troco !== null && (
                <div className={faltaDinheiro ? 'troco falta' : 'troco'}>
                  <span>{faltaDinheiro ? 'Falta' : 'Troco'}</span><b>{dinheiro(Math.abs(troco))}</b>
                </div>
              )}
            </div>
          )}

          {mostrarCliente ? (
            <div className="cliente">
              <label>WhatsApp
                <input inputMode="tel" placeholder="(43) 99999-0000" value={telefone} onChange={(e) => setTelefone(e.target.value)} autoFocus />
              </label>
              <label>Nome
                <input value={nomeCliente} onChange={(e) => setNomeCliente(e.target.value)} />
              </label>
            </div>
          ) : (
            <button className="link cliente-toggle" onClick={() => setMostrarCliente(true)}>+ Cliente (WhatsApp para o cupom)</button>
          )}

          {erro && <p className="aviso">{erro}</p>}
          <button className="primario grande finalizar" disabled={!carrinho.length || salvando || faltaDinheiro} onClick={finalizar}>
            <span>{salvando ? 'Registrando…' : 'Finalizar venda'}</span>
            <span>{dinheiro(total)} <kbd>F9</kbd></span>
          </button>
          <p className="dica">Passe o valor na maquininha Sicredi e depois finalize aqui.</p>
        </div>
      </section>
    </div>
  )
}
