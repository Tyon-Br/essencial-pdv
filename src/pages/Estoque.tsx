import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Produto } from '../lib/types'
import { dataHora, dinheiro, erroTexto, lerValor, num, semAcento } from '../lib/format'
import { apagarFoto, enviarFoto, reduzirFoto } from '../lib/foto'

type Movimento = { id: string; criado_em: string; tipo: string; quantidade: number; observacao: string | null; usuario_email: string | null }

const TIPOS = [
  { id: 'entrada', nome: 'Entrada (compra, reposição)' },
  { id: 'perda', nome: 'Perda ou quebra' },
  { id: 'troca', nome: 'Troca (saiu da loja)' },
  { id: 'brinde', nome: 'Brinde' },
  { id: 'ajuste', nome: 'Ajuste de contagem (+ ou −)' },
]

const VAZIO: Partial<Produto> = { codigo: '', nome: '', nome_cupom: '', categoria: 'Bijuterias e Acessórios', custo: 0, preco: 0, estoque_minimo: 0, ativo: true }

export default function Estoque() {
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<'todos' | 'baixo' | 'zerado' | 'inativos'>('todos')
  const [sel, setSel] = useState<Partial<Produto> | null>(null)
  const [msg, setMsg] = useState('')

  async function carregar() {
    const { data, error } = await supabase.from('produtos').select('*').order('codigo')
    if (error) setMsg(error.message)
    setProdutos((data ?? []) as Produto[])
  }
  useEffect(() => { carregar() }, [])

  const lista = useMemo(() => {
    const t = semAcento(busca.trim()).split(/\s+/).filter(Boolean)
    return produtos.filter((p) => {
      if (filtro === 'inativos' ? p.ativo : !p.ativo) return false
      if (filtro === 'baixo' && p.estoque > p.estoque_minimo) return false
      if (filtro === 'zerado' && p.estoque > 0) return false
      const alvo = semAcento(`${p.codigo} ${p.nome} ${p.nome_cupom} ${p.fornecedor ?? ''}`)
      return t.every((x) => alvo.includes(x))
    })
  }, [produtos, busca, filtro])

  const totais = useMemo(() => lista.reduce((s, p) => ({
    itens: s.itens + Math.max(p.estoque, 0),
    custo: s.custo + Math.max(p.estoque, 0) * Number(p.custo),
    venda: s.venda + Math.max(p.estoque, 0) * Number(p.preco),
  }), { itens: 0, custo: 0, venda: 0 }), [lista])

  function exportarCsv() {
    const cab = ['codigo', 'nome_interno', 'nome_cupom', 'categoria', 'fornecedor', 'estoque', 'custo', 'preco']
    const linhas = produtos.map((p) => [p.codigo, p.nome, p.nome_cupom, p.categoria ?? '', p.fornecedor ?? '', p.estoque,
      String(p.custo).replace('.', ','), String(p.preco).replace('.', ',')].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'))
    const blob = new Blob(['﻿' + [cab.join(';'), ...linhas].join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'produtos-essencial.csv'
    a.click()
  }

  return (
    <div className={sel ? 'estoque com-painel' : 'estoque'}>
      <section className="card">
        <div className="barra">
          <input className="busca" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
            <option value="todos">Todos ativos</option>
            <option value="baixo">Estoque baixo</option>
            <option value="zerado">Zerados ou negativos</option>
            <option value="inativos">Inativos</option>
          </select>
          <button onClick={() => setSel({ ...VAZIO })}>Novo produto</button>
          <button onClick={exportarCsv}>Baixar planilha</button>
        </div>
        <p className="mudo pequeno">
          {lista.length} produtos · {num(totais.itens)} itens · custo {dinheiro(totais.custo)} · venda {dinheiro(totais.venda)}
        </p>
        {msg && <p className="aviso">{msg}</p>}
        <table className="tabela">
          <thead><tr><th className="col-foto"></th><th>Código</th><th>Produto (interno)</th><th>Nome no cupom</th><th className="dir">Estoque</th><th className="dir">Custo</th><th className="dir">Preço</th></tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} onClick={() => setSel(p)} className={sel && 'id' in sel && sel.id === p.id ? 'sel' : ''}>
                <td className="col-foto">{p.foto_url ? <img className="foto-mini" src={p.foto_url} alt="" loading="lazy" /> : <span className="foto-mini vazia">{(p.nome_cupom || p.nome).charAt(0).toUpperCase()}</span>}</td>
                <td>{p.codigo}</td>
                <td>{p.nome}</td>
                <td>{p.nome_cupom}</td>
                <td className={`dir ${p.estoque <= 0 ? 'perigo' : p.estoque <= p.estoque_minimo ? 'alerta' : ''}`}>{p.estoque}</td>
                <td className="dir">{dinheiro(p.custo)}</td>
                <td className="dir">{dinheiro(p.preco)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {sel && <PainelProduto key={sel.id ?? 'novo'} produto={sel} produtos={produtos}
        onFechar={() => setSel(null)} onSalvo={(p) => { carregar(); if (p) setSel(p) }} />}
    </div>
  )
}

function PainelProduto({ produto, produtos, onFechar, onSalvo }: {
  produto: Partial<Produto>; produtos: Produto[]; onFechar: () => void; onSalvo: (p?: Produto) => void
}) {
  const novo = !produto.id
  const [f, setF] = useState({
    codigo: produto.codigo ?? '',
    nome: produto.nome ?? '',
    nome_cupom: produto.nome_cupom ?? '',
    categoria: produto.categoria ?? '',
    fornecedor: produto.fornecedor ?? '',
    codigo_barras: produto.codigo_barras ?? '',
    custo: String(produto.custo ?? 0).replace('.', ','),
    preco: String(produto.preco ?? 0).replace('.', ','),
    estoque_minimo: String(produto.estoque_minimo ?? 0),
    ativo: produto.ativo ?? true,
  })
  const [estoqueInicial, setEstoqueInicial] = useState('0')
  const [tipo, setTipo] = useState('entrada')
  const [qtd, setQtd] = useState('')
  const [obs, setObs] = useState('')
  const [movs, setMovs] = useState<Movimento[]>([])
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [fotoUrl, setFotoUrl] = useState<string | null>(produto.foto_url ?? null)
  const [fotoNova, setFotoNova] = useState<Blob | null>(null)
  const [previa, setPrevia] = useState<string | null>(null)
  const [enviandoFoto, setEnviandoFoto] = useState(false)
  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa) }, [previa])

  async function escolherFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0]
    e.target.value = ''
    if (!arq) return
    setMsg(''); setEnviandoFoto(true)
    try {
      const blob = await reduzirFoto(arq)
      if (novo) {
        setFotoNova(blob)
        setPrevia(URL.createObjectURL(blob))
      } else {
        const url = await enviarFoto(blob)
        const { data, error } = await supabase.from('produtos').update({ foto_url: url }).eq('id', produto.id!).select().single()
        if (error) throw error
        await apagarFoto(fotoUrl).catch(() => {})
        setFotoUrl(url)
        setMsg('Foto salva.')
        onSalvo(data as Produto)
      }
    } catch (err) {
      setMsg(erroTexto(err))
    } finally {
      setEnviandoFoto(false)
    }
  }

  async function tirarFoto() {
    if (novo) { setFotoNova(null); setPrevia(null); return }
    setEnviandoFoto(true); setMsg('')
    const { data, error } = await supabase.from('produtos').update({ foto_url: null }).eq('id', produto.id!).select().single()
    setEnviandoFoto(false)
    if (error) { setMsg(error.message); return }
    await apagarFoto(fotoUrl).catch(() => {})
    setFotoUrl(null)
    onSalvo(data as Produto)
  }

  async function carregarMovs() {
    if (!produto.id) return
    const { data } = await supabase.from('movimentos_estoque').select('id, criado_em, tipo, quantidade, observacao, usuario_email')
      .eq('produto_id', produto.id).order('criado_em', { ascending: false }).limit(50)
    setMovs((data ?? []) as Movimento[])
  }
  useEffect(() => { carregarMovs() }, [produto.id])

  function proximoCodigo(cat: string) {
    const pre = cat.startsWith('Maquiagem') ? 'MAQ' : 'BIJ'
    const n = produtos.filter((p) => p.codigo.startsWith(pre + '-')).map((p) => Number(p.codigo.split('-')[1]) || 0)
    return `${pre}-${String(Math.max(0, ...n) + 1).padStart(3, '0')}`
  }

  async function salvar() {
    setOcupado(true); setMsg('')
    try {
      const dados = {
        codigo: (f.codigo || proximoCodigo(f.categoria)).trim().toUpperCase(),
        nome: f.nome.trim(),
        nome_cupom: (f.nome_cupom || f.nome).trim(),
        categoria: f.categoria || null,
        fornecedor: f.fornecedor || null,
        codigo_barras: f.codigo_barras.trim() || null,
        custo: lerValor(f.custo),
        preco: lerValor(f.preco),
        estoque_minimo: Number(f.estoque_minimo) || 0,
        ativo: f.ativo,
      }
      if (!dados.nome) throw new Error('Preencha o nome do produto')
      if (novo) {
        const foto_url = fotoNova ? await enviarFoto(fotoNova) : null
        const { data, error } = await supabase.from('produtos').insert({ ...dados, foto_url }).select().single()
        if (error) throw error
        const qi = Number(estoqueInicial) || 0
        if (qi > 0) {
          const r = await supabase.rpc('movimentar_estoque', { p_produto_id: data.id, p_tipo: 'entrada', p_quantidade: qi, p_observacao: 'Estoque inicial' })
          if (r.error) throw r.error
        }
        onSalvo({ ...(data as Produto), estoque: qi })
      } else {
        const { data, error } = await supabase.from('produtos').update(dados).eq('id', produto.id!).select().single()
        if (error) throw error
        setMsg('Salvo.')
        onSalvo(data as Produto)
      }
    } catch (e) {
      const t = erroTexto(e)
      setMsg(t.includes('duplicate') ? 'Já existe um produto com esse código ou código de barras.' : t)
    } finally {
      setOcupado(false)
    }
  }

  async function movimentar() {
    const q = Math.trunc(Number(qtd))
    if (!q) { setMsg('Informe a quantidade'); return }
    setOcupado(true); setMsg('')
    const { data, error } = await supabase.rpc('movimentar_estoque', { p_produto_id: produto.id, p_tipo: tipo, p_quantidade: q, p_observacao: obs || null })
    setOcupado(false)
    if (error) { setMsg(error.message); return }
    setMsg(`Feito. Estoque agora: ${data}`)
    setQtd(''); setObs('')
    carregarMovs()
    onSalvo({ ...(produto as Produto), estoque: Number(data) })
  }

  const campo = (k: keyof typeof f, rotulo: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label>{rotulo}
      <input value={String(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} />
    </label>
  )

  const margem = lerValor(f.preco) > 0 ? (1 - lerValor(f.custo) / lerValor(f.preco)) * 100 : 0

  return (
    <aside className="card painel-lado">
      <div className="barra"><h3>{novo ? 'Novo produto' : produto.codigo}</h3><button className="link" onClick={onFechar}>Fechar</button></div>
      <div className="foto-produto">
        {previa || fotoUrl
          ? <img src={previa ?? fotoUrl!} alt="Foto do produto" />
          : <div className="sem-foto">{(f.nome_cupom || f.nome || '?').charAt(0).toUpperCase()}</div>}
        <div className="foto-acoes">
          <label className={`botao ${enviandoFoto ? 'desativado' : ''}`}>
            {enviandoFoto ? 'Enviando…' : previa || fotoUrl ? 'Trocar foto' : 'Adicionar foto'}
            <input type="file" accept="image/*" capture="environment" hidden disabled={enviandoFoto} onChange={escolherFoto} />
          </label>
          {(previa || fotoUrl) && <button className="link" disabled={enviandoFoto} onClick={tirarFoto}>Tirar foto</button>}
          <span className="mudo pequeno">Opcional. No celular abre a câmera.</span>
        </div>
      </div>
      {campo('nome', 'Nome interno (só a equipe vê)')}
      {campo('nome_cupom', 'Nome no cupom (a cliente vê)', { placeholder: 'Ex.: Brinco de aço' })}
      <div className="duas">
        {campo('custo', 'Custo (R$)', { inputMode: 'decimal' })}
        {campo('preco', 'Preço de venda (R$)', { inputMode: 'decimal' })}
      </div>
      <p className="mudo pequeno">Preço ÷ custo: {lerValor(f.custo) > 0 ? (lerValor(f.preco) / lerValor(f.custo)).toFixed(2) : '–'}x · sobra antes de taxas e fixo: {margem.toFixed(0)}%</p>
      <div className="duas">
        {campo('codigo', 'Código', { placeholder: novo ? 'automático' : '' })}
        {campo('codigo_barras', 'Código de barras')}
      </div>
      <div className="duas">
        <label>Categoria
          <select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
            <option>Bijuterias e Acessórios</option>
            <option>Maquiagem e Cosméticos</option>
          </select>
        </label>
        {campo('fornecedor', 'Fornecedor')}
      </div>
      <div className="duas">
        {campo('estoque_minimo', 'Avisar quando chegar a', { inputMode: 'numeric' })}
        {novo
          ? <label>Quantidade inicial<input inputMode="numeric" value={estoqueInicial} onChange={(e) => setEstoqueInicial(e.target.value)} /></label>
          : <label className="check"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo (aparece na venda)</label>}
      </div>
      <button className="primario" disabled={ocupado} onClick={salvar}>{novo ? 'Cadastrar' : 'Salvar alterações'}</button>

      {!novo && (
        <>
          <h4>Entrada ou saída · estoque atual: {produto.estoque}</h4>
          <div className="duas">
            <label>Tipo
              <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
                {TIPOS.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </label>
            <label>Quantidade<input inputMode="numeric" value={qtd} onChange={(e) => setQtd(e.target.value)} placeholder={tipo === 'ajuste' ? 'ex.: -2 ou 3' : 'ex.: 5'} /></label>
          </div>
          <label>Observação<input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: brinco quebrou na vitrine" /></label>
          <button disabled={ocupado} onClick={movimentar}>Registrar movimento</button>

          <h4>Histórico</h4>
          <ul className="historico">
            {movs.map((m) => (
              <li key={m.id}>
                <span className={m.quantidade > 0 ? 'ok' : 'perigo'}>{m.quantidade > 0 ? '+' : ''}{m.quantidade}</span>
                <span>{m.tipo}</span>
                <span className="mudo pequeno">{dataHora(m.criado_em)}{m.observacao ? ` · ${m.observacao}` : ''}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {msg && <p className="aviso">{msg}</p>}
    </aside>
  )
}
