import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dinheiro, erroTexto, lerValor, semAcento } from '../lib/format'
import { apagarImagemSite, enviarImagemSite, prepararFundo, prepararPeca } from '../lib/fotoSite'
import './site.css'

type Config = { whatsapp: string | null; titulo: string; aviso: string | null }
type Aba = { id: string; nome: string; ordem: number; ativo: boolean }
type Modelo = 'busto' | 'braco' | 'sozinha'
type Item = {
  id: string
  aba_id: string | null
  produto_id: string | null
  nome: string
  curto: string | null
  descricao: string | null
  preco: number | null
  preco_de: number | null
  tags: string[]
  foto_url: string | null
  miniatura_url: string | null
  modelo: Modelo
  pos_l: number | null
  pos_t: number | null
  pos_w: number | null
  cor: string
  cor_escura: string | null
  fundo_url: string | null
  ordem: number
  ativo: boolean
}
type ProdutoSite = { id: string; codigo: string; nome: string; nome_cupom: string; preco: number; estoque: number; ativo: boolean }
type Silhueta = { vb: string; ar: number; d: string }
type Tag = { id: string; nome: string; cor: string | null; ordem: number }

const POS_PADRAO: Record<'busto' | 'braco', { l: number; t: number; w: number }> = {
  busto: { l: 39.5, t: 23, w: 21 },
  braco: { l: 44, t: 43, w: 40 },
}
const GLOSS_PADRAO = { l: 0, t: 0, w: 100 }

function misturar(a: string, b: string, t: number) {
  const hx = (h: string) => { const s = h.replace('#', ''); const n = parseInt(s.length === 3 ? s.replace(/./g, (c) => c + c) : s, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255] }
  const x = hx(a), y = hx(b)
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')
}

export default function Site() {
  const [config, setConfig] = useState<Config>({ whatsapp: '', titulo: '', aviso: '' })
  const [abas, setAbas] = useState<Aba[]>([])
  const [itens, setItens] = useState<Item[]>([])
  const [produtos, setProdutos] = useState<ProdutoSite[]>([])
  const [sil, setSil] = useState<Record<string, Silhueta> | null>(null)
  const [filtro, setFiltro] = useState<string>('todas')
  const [editar, setEditar] = useState<Item | 'nova' | null>(null)
  const [msg, setMsg] = useState('')
  const [msgConfig, setMsgConfig] = useState('')
  const [novaAba, setNovaAba] = useState('')
  const [tags, setTags] = useState<Tag[]>([])
  const [novaTag, setNovaTag] = useState({ nome: '', cor: '#7a5220' })

  async function carregar() {
    const [c, a, i, p, tg] = await Promise.all([
      supabase.from('site_config').select('whatsapp, titulo, aviso').eq('id', 1).maybeSingle(),
      supabase.from('site_abas').select('*').order('ordem').order('nome'),
      supabase.from('site_itens').select('*').order('ordem').order('criado_em'),
      supabase.from('produtos').select('id, codigo, nome, nome_cupom, preco, estoque, ativo').order('codigo'),
      supabase.from('site_tags').select('*').order('ordem').order('nome'),
    ])
    const erro = c.error || a.error || i.error || p.error
    if (erro) { setMsg(erroTexto(erro)); return }
    if (c.data) setConfig({ whatsapp: c.data.whatsapp ?? '', titulo: c.data.titulo ?? '', aviso: c.data.aviso ?? '' })
    setAbas((a.data ?? []) as Aba[])
    setItens(((i.data ?? []) as Item[]).map((x) => ({ ...x, tags: x.tags ?? [] })))
    setProdutos((p.data ?? []) as ProdutoSite[])
    setTags(tg.error ? [{ id: 'n', nome: 'Novidade', cor: null, ordem: 1 }, { id: 'd', nome: 'Desconto', cor: '#d6334e', ordem: 2 }] : (tg.data ?? []) as Tag[])
  }
  useEffect(() => {
    carregar()
    fetch('/loja/silhuetas.json').then((r) => r.json()).then(setSil).catch(() => setSil(null))
  }, [])

  const prodPorId = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos])
  const nomeAba = (id: string | null) => abas.find((a) => a.id === id)?.nome ?? 'Sem aba'
  const lista = itens.filter((i) => filtro === 'todas' || (filtro === 'sem' ? !abas.some((a) => a.id === i.aba_id) : i.aba_id === filtro))

  async function salvarConfig() {
    setMsgConfig('')
    const zap = (config.whatsapp ?? '').replace(/\D/g, '')
    if (zap && zap.length < 12) { setMsgConfig('Use o número com 55 e o DDD, por exemplo 5543999999999.'); return }
    const { error } = await supabase.from('site_config').update({ whatsapp: zap || null, titulo: config.titulo.trim() || 'Essencial Make e Acessórios', aviso: (config.aviso ?? '').trim() || null, atualizado_em: new Date().toISOString() }).eq('id', 1)
    setMsgConfig(error ? erroTexto(error) : 'Salvo. A vitrine já mostra as mudanças.')
    if (!error) setConfig({ ...config, whatsapp: zap })
  }

  async function addAba() {
    const nome = novaAba.trim()
    if (!nome) return
    const ordem = Math.max(0, ...abas.map((a) => a.ordem)) + 1
    const { error } = await supabase.from('site_abas').insert({ nome, ordem })
    if (error) { setMsg(erroTexto(error)); return }
    setNovaAba('')
    carregar()
  }
  async function mudarAba(a: Aba, dados: Partial<Aba>) {
    const { error } = await supabase.from('site_abas').update(dados).eq('id', a.id)
    if (error) setMsg(erroTexto(error)); else carregar()
  }
  async function moverAba(k: number, d: number) {
    const nova = [...abas]; const j = k + d
    if (j < 0 || j >= nova.length) return
    ;[nova[k], nova[j]] = [nova[j], nova[k]]
    setAbas(nova)
    await Promise.all(nova.map((a, n) => supabase.from('site_abas').update({ ordem: n + 1 }).eq('id', a.id)))
    carregar()
  }
  async function apagarAba(a: Aba) {
    const n = itens.filter((i) => i.aba_id === a.id).length
    if (!window.confirm(n ? `Apagar a aba "${a.nome}"? As ${n} peças dela ficam sem aba e aparecem numa aba "Mais" na vitrine.` : `Apagar a aba "${a.nome}"?`)) return
    const { error } = await supabase.from('site_abas').delete().eq('id', a.id)
    if (error) setMsg(erroTexto(error)); else carregar()
  }

  async function addTag() {
    const nome = novaTag.nome.trim()
    if (!nome) return
    if (tags.some((x) => semAcento(x.nome) === semAcento(nome))) { setMsg(`A etiqueta "${nome}" já existe.`); return }
    const ordem = Math.max(0, ...tags.map((x) => x.ordem)) + 1
    const { error } = await supabase.from('site_tags').insert({ nome, cor: novaTag.cor, ordem })
    if (error) { setMsg(erroTexto(error)); return }
    setNovaTag({ nome: '', cor: novaTag.cor })
    carregar()
  }
  async function corTag(tg: Tag, cor: string | null) {
    const { error } = await supabase.from('site_tags').update({ cor }).eq('id', tg.id)
    if (error) setMsg(erroTexto(error)); else setTags(tags.map((x) => (x.id === tg.id ? { ...x, cor } : x)))
  }
  async function apagarTag(tg: Tag) {
    const usam = itens.filter((i) => i.tags.includes(tg.nome))
    if (!window.confirm(usam.length ? `Apagar a etiqueta "${tg.nome}"? Ela sai das ${usam.length} peças que usam.` : `Apagar a etiqueta "${tg.nome}"?`)) return
    for (const i of usam) {
      const { error } = await supabase.from('site_itens').update({ tags: i.tags.filter((x) => x !== tg.nome) }).eq('id', i.id)
      if (error) { setMsg(erroTexto(error)); return }
    }
    const { error } = await supabase.from('site_tags').delete().eq('id', tg.id)
    if (error) setMsg(erroTexto(error)); else carregar()
  }

  async function moverItem(it: Item, d: number) {
    const grupo = itens.filter((i) => i.aba_id === it.aba_id).sort((a, b) => a.ordem - b.ordem)
    const k = grupo.findIndex((i) => i.id === it.id), j = k + d
    if (j < 0 || j >= grupo.length) return
    ;[grupo[k], grupo[j]] = [grupo[j], grupo[k]]
    const ordens = new Map(grupo.map((g, n) => [g.id, n]))
    setItens(itens.map((i) => (ordens.has(i.id) ? { ...i, ordem: ordens.get(i.id)! } : i)).sort((a, b) => a.ordem - b.ordem))
    await Promise.all(grupo.map((g, n) => supabase.from('site_itens').update({ ordem: n }).eq('id', g.id)))
  }
  async function alternarAtivo(it: Item) {
    const { error } = await supabase.from('site_itens').update({ ativo: !it.ativo }).eq('id', it.id)
    if (error) setMsg(erroTexto(error)); else setItens(itens.map((i) => (i.id === it.id ? { ...i, ativo: !it.ativo } : i)))
  }

  function precoDe(it: Item) {
    const p = it.produto_id ? prodPorId.get(it.produto_id) : null
    return p ? Number(p.preco) : it.preco
  }

  return (
    <div className="site-admin">
      <div className="site-topo">
        <div>
          <h2>Site</h2>
          <p className="mudo">O que você muda aqui aparece na vitrine em seguida.</p>
        </div>
        <div className="linha-botoes" style={{ marginTop: 0 }}>
          <a className="botao" href="/loja/" target="_blank" rel="noopener">Abrir a vitrine</a>
          <button className="primario" onClick={() => setEditar('nova')}>Nova peça</button>
        </div>
      </div>
      {msg && <p className="aviso">{msg}</p>}

      <div className="site-colunas">
        <section className="card">
          <div className="site-cab">
            <h3>Peças na vitrine</h3>
            <span className="mudo">{itens.filter((i) => i.ativo).length} aparecendo</span>
          </div>
          <div className="pilulas">
            <button className={filtro === 'todas' ? 'ativa' : ''} onClick={() => setFiltro('todas')}>Todas</button>
            {abas.map((a) => <button key={a.id} className={filtro === a.id ? 'ativa' : ''} onClick={() => setFiltro(a.id)}>{a.nome}</button>)}
            {itens.some((i) => !abas.some((a) => a.id === i.aba_id)) && <button className={filtro === 'sem' ? 'ativa' : ''} onClick={() => setFiltro('sem')}>Sem aba</button>}
          </div>
          {lista.length === 0 && <p className="mudo">Nenhuma peça aqui ainda. Toque em Nova peça.</p>}
          <ul className="site-itens">
            {lista.map((it) => {
              const p = it.produto_id ? prodPorId.get(it.produto_id) : null
              const pr = precoDe(it)
              const grupo = itens.filter((i) => i.aba_id === it.aba_id)
              const pos = grupo.findIndex((g) => g.id === it.id)
              return (
                <li key={it.id} className={it.ativo ? '' : 'inativo'}>
                  <button className="site-mini" style={{ background: misturar(it.cor, '#ffffff', 0.8) }} onClick={() => setEditar(it)} aria-label={`Editar ${it.nome}`}>
                    {it.miniatura_url || it.foto_url ? <img src={it.miniatura_url || it.foto_url!} alt="" /> : <span>sem foto</span>}
                  </button>
                  <div className="site-info" onClick={() => setEditar(it)}>
                    <strong>{it.nome}</strong>
                    <small>
                      {nomeAba(it.aba_id)} · {it.modelo === 'busto' ? 'no busto' : it.modelo === 'braco' ? 'no braço' : 'sozinha'}
                      {p ? ` · ${p.codigo}, estoque ${p.estoque}` : ' · sem produto do PDV'}
                    </small>
                    <span className="site-preco">
                      {it.preco_de ? <s>{dinheiro(it.preco_de)}</s> : null} {pr != null ? dinheiro(pr) : 'sem preço'}
                      {it.tags.map((t) => { const c = tags.find((x) => x.nome === t)?.cor; return <em key={t} style={c ? { background: c, color: '#fff' } : undefined}>{t}</em> })}
                      {p && p.estoque <= 0 && <em className="esg">Esgotado</em>}
                      {!it.foto_url && <em className="esg">Falta foto</em>}
                    </span>
                  </div>
                  <div className="site-acoes">
                    <button onClick={() => moverItem(it, -1)} disabled={pos <= 0} aria-label="Subir">↑</button>
                    <button onClick={() => moverItem(it, 1)} disabled={pos >= grupo.length - 1} aria-label="Descer">↓</button>
                    <label className="site-chave" title={it.ativo ? 'Aparece na vitrine' : 'Escondida'}>
                      <input type="checkbox" checked={it.ativo} onChange={() => alternarAtivo(it)} />
                      <span>{it.ativo ? 'No site' : 'Oculta'}</span>
                    </label>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        <div className="site-lado">
          <section className="card">
            <h3>Abas da vitrine</h3>
            <ul className="site-abas">
              {abas.map((a, k) => (
                <li key={a.id}>
                  <input defaultValue={a.nome} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== a.nome) mudarAba(a, { nome: v }) }} aria-label="Nome da aba" />
                  <button onClick={() => moverAba(k, -1)} disabled={k === 0} aria-label="Subir">↑</button>
                  <button onClick={() => moverAba(k, 1)} disabled={k === abas.length - 1} aria-label="Descer">↓</button>
                  <label className="site-chave"><input type="checkbox" checked={a.ativo} onChange={() => mudarAba(a, { ativo: !a.ativo })} /><span>{a.ativo ? 'Ativa' : 'Oculta'}</span></label>
                  <button className="link" onClick={() => apagarAba(a)}>Apagar</button>
                </li>
              ))}
            </ul>
            <div className="site-add">
              <input value={novaAba} onChange={(e) => setNovaAba(e.target.value)} placeholder="Nova aba, ex.: Brincos" onKeyDown={(e) => e.key === 'Enter' && addAba()} />
              <button onClick={addAba}>Criar</button>
            </div>
          </section>

          <section className="card">
            <h3>Etiquetas</h3>
            <p className="pequeno mudo">Aparecem em cima do nome da peça. Desconto mostra a porcentagem sozinha quando a peça tem preço riscado.</p>
            <ul className="site-tags">
              {tags.map((tg) => (
                <li key={tg.id}>
                  <span className="site-tag" style={{ background: tg.cor ?? '#7a5220' }}>{tg.nome}</span>
                  <label className="site-cor" title="Cor da etiqueta"><input type="color" value={tg.cor ?? '#7a5220'} onChange={(e) => corTag(tg, e.target.value)} aria-label={`Cor da etiqueta ${tg.nome}`} /></label>
                  {tg.cor ? <button className="link" onClick={() => corTag(tg, null)} title="Usar a cor escura de cada peça">Cor da peça</button> : <span className="pequeno mudo">cor da peça</span>}
                  <button className="link" onClick={() => apagarTag(tg)}>Apagar</button>
                </li>
              ))}
            </ul>
            <div className="site-add">
              <input value={novaTag.nome} onChange={(e) => setNovaTag({ ...novaTag, nome: e.target.value })} placeholder="Nova etiqueta, ex.: Últimas peças" maxLength={22} onKeyDown={(e) => e.key === 'Enter' && addTag()} />
              <input type="color" value={novaTag.cor} onChange={(e) => setNovaTag({ ...novaTag, cor: e.target.value })} aria-label="Cor da nova etiqueta" className="site-cor-nova" />
              <button onClick={addTag}>Criar</button>
            </div>
          </section>

          <section className="card">
            <h3>Dados da loja no site</h3>
            <label>WhatsApp que recebe os pedidos
              <input value={config.whatsapp ?? ''} onChange={(e) => setConfig({ ...config, whatsapp: e.target.value })} placeholder="55 43 99999-9999" inputMode="tel" />
            </label>
            <label>Nome da loja (título da página)
              <input value={config.titulo} onChange={(e) => setConfig({ ...config, titulo: e.target.value })} />
            </label>
            <label>Aviso no rodapé (opcional)
              <input value={config.aviso ?? ''} onChange={(e) => setConfig({ ...config, aviso: e.target.value })} placeholder="Ex.: Entregamos em Uraí e região" />
            </label>
            {!config.whatsapp && <p className="alerta pequeno">Sem número, o botão Finalizar abre o WhatsApp sem destino.</p>}
            <div className="linha-botoes"><button className="primario" onClick={salvarConfig}>Salvar</button></div>
            {msgConfig && <p className="pequeno">{msgConfig}</p>}
          </section>
        </div>
      </div>

      {editar && (
        <Editor
          item={editar === 'nova' ? null : editar}
          abas={abas}
          produtos={produtos}
          sil={sil}
          tags={tags}
          abaInicial={filtro !== 'todas' && filtro !== 'sem' ? filtro : abas[0]?.id ?? null}
          proximaOrdem={(aba) => Math.max(-1, ...itens.filter((i) => i.aba_id === aba).map((i) => i.ordem)) + 1}
          onFechar={() => setEditar(null)}
          onSalvo={() => { setEditar(null); carregar() }}
        />
      )}
    </div>
  )
}

function Editor(props: {
  item: Item | null
  abas: Aba[]
  produtos: ProdutoSite[]
  sil: Record<string, Silhueta> | null
  tags: Tag[]
  abaInicial: string | null
  proximaOrdem: (aba: string | null) => number
  onFechar: () => void
  onSalvo: () => void
}) {
  const { item, abas, produtos, sil } = props
  const [f, setF] = useState(() => ({
    aba_id: item?.aba_id ?? props.abaInicial,
    produto_id: item?.produto_id ?? null as string | null,
    nome: item?.nome ?? '',
    curto: item?.curto ?? '',
    descricao: item?.descricao ?? '',
    preco: item?.preco != null ? String(item.preco).replace('.', ',') : '',
    preco_de: item?.preco_de != null ? String(item.preco_de).replace('.', ',') : '',
    tags: item?.tags ?? ['Novidade'],
    modelo: (item?.modelo ?? 'busto') as Modelo,
    l: item?.pos_l ?? (item?.modelo === 'sozinha' ? GLOSS_PADRAO : POS_PADRAO.busto).l,
    t: item?.pos_t ?? (item?.modelo === 'sozinha' ? GLOSS_PADRAO : POS_PADRAO.busto).t,
    w: item?.pos_w ?? (item?.modelo === 'sozinha' ? GLOSS_PADRAO : POS_PADRAO.busto).w,
    cor: item?.cor ?? '#e9c48f',
    cor_escura: item?.cor_escura ?? '',
    ativo: item?.ativo ?? true,
  }))
  const [foto, setFoto] = useState<{ foto: Blob; mini: Blob; url: string } | null>(null)
  const [fundo, setFundo] = useState<{ blob: Blob; url: string } | null>(null)
  const [tirarFundo, setTirarFundo] = useState(false)
  const [busca, setBusca] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') props.onFechar() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [])
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.url); if (fundo) URL.revokeObjectURL(fundo.url) }, [foto, fundo])

  const prod = f.produto_id ? produtos.find((p) => p.id === f.produto_id) ?? null : null
  const achados = useMemo(() => {
    const q = semAcento(busca.trim())
    if (!q) return []
    return produtos.filter((p) => semAcento(`${p.codigo} ${p.nome} ${p.nome_cupom}`).includes(q)).slice(0, 8)
  }, [busca, produtos])

  const fotoUrl = foto?.url ?? item?.foto_url ?? null
  const fundoUrl = tirarFundo ? null : fundo?.url ?? item?.fundo_url ?? null
  const escura = f.cor_escura || misturar(f.cor, '#000000', 0.5)

  function escolherModelo(m: Modelo) {
    if (m === f.modelo) return
    const p = m === 'sozinha' ? GLOSS_PADRAO : POS_PADRAO[m]
    const daItem = item && item.modelo === m && item.pos_w != null
    setF({ ...f, modelo: m, l: daItem ? item.pos_l! : p.l, t: daItem ? item.pos_t! : p.t, w: daItem ? item.pos_w! : p.w })
  }

  async function escolherFoto(arq: File | undefined) {
    if (!arq) return
    setAviso('')
    try {
      const r = await prepararPeca(arq)
      setFoto({ foto: r.foto, mini: r.mini, url: URL.createObjectURL(r.foto) })
      if (r.temFundo) setAviso('Esta foto ainda tem fundo. Para ficar como na vitrine, use a peça já recortada (sem fundo). No iPhone: abra a foto, segure o dedo na peça e toque em Compartilhar.')
    } catch (e) { setAviso(erroTexto(e)) }
  }
  async function escolherFundo(arq: File | undefined) {
    if (!arq) return
    try { const b = await prepararFundo(arq); setFundo({ blob: b, url: URL.createObjectURL(b) }); setTirarFundo(false) } catch (e) { setAviso(erroTexto(e)) }
  }

  // Prévia: mostra a cena ampliada em volta do lugar da peça, como na vitrine
  const previa = useRef<HTMLDivElement>(null)
  const [tam, setTam] = useState({ w: 320, h: 360 })
  useEffect(() => {
    const el = previa.current
    if (!el) return
    const ro = new ResizeObserver(() => setTam({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Arrastar a peça na prévia do busto/braço
  const caixa = useRef<HTMLDivElement>(null)
  const arraste = useRef<{ x: number; y: number; l: number; t: number } | null>(null)
  function inicioArraste(e: React.PointerEvent) {
    arraste.current = { x: e.clientX, y: e.clientY, l: f.l, t: f.t }
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }
  function moveArraste(e: React.PointerEvent) {
    const a = arraste.current, c = caixa.current
    if (!a || !c) return
    const r = c.getBoundingClientRect()
    const l = Math.round((a.l + ((e.clientX - a.x) / r.width) * 100) * 10) / 10
    const t = Math.round((a.t + ((e.clientY - a.y) / r.height) * 100) * 10) / 10
    setF((v) => v.modelo === 'sozinha'
      ? { ...v, l: Math.max(-35, Math.min(35, l)), t: Math.max(-35, Math.min(35, t)) }
      : { ...v, l: Math.max(-20, Math.min(100, l)), t: Math.max(-20, Math.min(100, t)) })
  }

  async function salvar() {
    setAviso('')
    const nome = f.nome.trim()
    if (!nome) { setAviso('Dê um nome para a peça.'); return }
    const preco = prod ? null : lerValor(f.preco)
    if (!prod && !(preco! > 0)) { setAviso('Escolha um produto do PDV ou informe o preço.'); return }
    const precoAtual = prod ? Number(prod.preco) : preco!
    const de = f.preco_de.trim() ? lerValor(f.preco_de) : null
    if (de != null && de <= precoAtual) { setAviso(`O preço antes (riscado) precisa ser maior que ${dinheiro(precoAtual)}.`); return }
    if (!fotoUrl && !window.confirm('Salvar sem foto? A peça só aparece na vitrine quando tiver foto.')) return
    const tags = [...f.tags]
    if (de && !tags.includes('Desconto')) tags.push('Desconto')
    setOcupado(true)
    const enviados: string[] = []
    try {
      const dados: Record<string, unknown> = {
        aba_id: f.aba_id, produto_id: f.produto_id, nome, curto: f.curto.trim() || null, descricao: f.descricao.trim() || null,
        preco, preco_de: de, tags, modelo: f.modelo,
        pos_l: f.l, pos_t: f.t, pos_w: f.w,
        cor: f.cor, cor_escura: f.cor_escura || null, ativo: f.ativo,
      }
      if (foto) {
        dados.foto_url = await enviarImagemSite(foto.foto, 'pecas'); enviados.push(dados.foto_url as string)
        dados.miniatura_url = await enviarImagemSite(foto.mini, 'miniaturas'); enviados.push(dados.miniatura_url as string)
      }
      if (fundo && !tirarFundo) { dados.fundo_url = await enviarImagemSite(fundo.blob, 'fundos'); enviados.push(dados.fundo_url as string) }
      if (tirarFundo) dados.fundo_url = null
      if (item) {
        if (item.aba_id !== f.aba_id) dados.ordem = props.proximaOrdem(f.aba_id)
        const { error } = await supabase.from('site_itens').update(dados).eq('id', item.id)
        if (error) throw error
        if (foto) { await apagarImagemSite(item.foto_url).catch(() => {}); await apagarImagemSite(item.miniatura_url).catch(() => {}) }
        if ((fundo || tirarFundo) && item.fundo_url) await apagarImagemSite(item.fundo_url).catch(() => {})
      } else {
        dados.ordem = props.proximaOrdem(f.aba_id)
        const { error } = await supabase.from('site_itens').insert(dados)
        if (error) throw error
      }
      props.onSalvo()
    } catch (e) {
      for (const u of enviados) await apagarImagemSite(u).catch(() => {})
      setAviso(erroTexto(e))
    } finally {
      setOcupado(false)
    }
  }

  async function apagar() {
    if (!item || !window.confirm(`Tirar "${item.nome}" do site? O produto continua no PDV.`)) return
    setOcupado(true)
    const { error } = await supabase.from('site_itens').delete().eq('id', item.id)
    if (error) { setAviso(erroTexto(error)); setOcupado(false); return }
    await Promise.all([apagarImagemSite(item.foto_url), apagarImagemSite(item.miniatura_url), apagarImagemSite(item.fundo_url)].map((p) => p.catch(() => {})))
    props.onSalvo()
  }

  const s = f.modelo === 'sozinha' ? null : sil?.[f.modelo]
  let cena: React.CSSProperties = {}
  if (s && f.modelo !== 'sozinha') {
    const P = POS_PADRAO[f.modelo]
    const W = tam.w * (f.modelo === 'braco' ? 0.5 : 0.36) / (P.w / 100), H = W / s.ar
    const cx = (P.l + P.w / 2) / 100 * W, cy = (P.t + (f.modelo === 'braco' ? 6 : 9)) / 100 * H
    cena = { position: 'absolute', width: W, height: H, left: tam.w / 2 - cx, top: tam.h * 0.55 - cy }
  }
  const toggleTag = (t: string) => setF({ ...f, tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t] })

  return (
    <div className="modal-fundo" onClick={(e) => { if (e.target === e.currentTarget) props.onFechar() }}>
      <div className="card site-editor" role="dialog" aria-modal="true" aria-label={item ? `Editar ${item.nome}` : 'Nova peça'}>
        <button className="fechar-x" onClick={props.onFechar} aria-label="Fechar">✕</button>
        <h3>{item ? 'Editar peça do site' : 'Nova peça no site'}</h3>

        <div className="site-editor-grade">
          <div>
            <div className="site-previa" ref={previa} style={{ ['--tone' as string]: f.cor, ['--deep' as string]: escura, ['--soft' as string]: misturar(f.cor, '#ffffff', 0.8) }}>
              {fundoUrl && <img className="site-previa-fundo" src={fundoUrl} alt="" />}
              <div className="site-previa-disco" />
              {s ? (
                <div className="site-cena" ref={caixa} style={cena}>
                  <svg viewBox={s.vb} preserveAspectRatio="xMidYMax meet" aria-hidden="true"><path d={s.d} /></svg>
                  {fotoUrl && (
                    <img className="site-peca" src={fotoUrl} alt="" draggable={false} style={{ left: `${f.l}%`, top: `${f.t}%`, width: `${f.w}%` }}
                      onPointerDown={inicioArraste} onPointerMove={moveArraste} onPointerUp={() => { arraste.current = null }} onPointerCancel={() => { arraste.current = null }} />
                  )}
                </div>
              ) : fotoUrl ? (
                <div className="site-cena-gloss" ref={caixa}>
                  <div className="site-gloss-sombra" />
                  <img className="site-peca-gloss" src={fotoUrl} alt="" draggable={false}
                    style={{ height: `${91 * f.w / 100}%`, left: `${f.l}%`, right: `${-f.l}%`, bottom: `${9 - f.t}%` }}
                    onPointerDown={inicioArraste} onPointerMove={moveArraste} onPointerUp={() => { arraste.current = null }} onPointerCancel={() => { arraste.current = null }} />
                </div>
              ) : null}
              {!fotoUrl && <p className="site-previa-vazia">Escolha a foto da peça</p>}
            </div>
            {s && fotoUrl && (
              <div className="site-sliders">
                <p className="pequeno mudo">Arraste a peça na prévia ou ajuste aqui até ela ficar no lugar certo.</p>
                <label>Para os lados<input type="range" min={-10} max={90} step={0.2} value={f.l} onChange={(e) => setF({ ...f, l: Number(e.target.value) })} /></label>
                <label>Para cima e para baixo<input type="range" min={-10} max={90} step={0.2} value={f.t} onChange={(e) => setF({ ...f, t: Number(e.target.value) })} /></label>
                <label>Tamanho<input type="range" min={5} max={80} step={0.2} value={f.w} onChange={(e) => setF({ ...f, w: Number(e.target.value) })} /></label>
              </div>
            )}
            {!s && fotoUrl && (
              <div className="site-sliders">
                <p className="pequeno mudo">Arraste o produto na prévia ou ajuste aqui. A prévia mostra o espaço do produto na vitrine.</p>
                <label>Para os lados<input type="range" min={-35} max={35} step={0.5} value={f.l} onChange={(e) => setF({ ...f, l: Number(e.target.value) })} /></label>
                <label>Para cima e para baixo<input type="range" min={-35} max={35} step={0.5} value={f.t} onChange={(e) => setF({ ...f, t: Number(e.target.value) })} /></label>
                <label>Tamanho ({Math.round(f.w)}%)<input type="range" min={50} max={110} step={1} value={f.w} onChange={(e) => setF({ ...f, w: Number(e.target.value) })} /></label>
                {(f.l !== 0 || f.t !== 0 || f.w !== 100) && <button type="button" className="link" onClick={() => setF({ ...f, ...GLOSS_PADRAO })}>Voltar ao padrão</button>}
              </div>
            )}
            <label className="site-arquivo">
              <span className="botao">{fotoUrl ? 'Trocar foto da peça' : 'Escolher foto da peça'}</span>
              <input type="file" accept="image/png,image/webp,image/jpeg" onChange={(e) => escolherFoto(e.target.files?.[0])} />
            </label>
            <p className="pequeno mudo">Use a peça recortada, sem fundo (PNG ou WebP).</p>
          </div>

          <div>
            <label>Produto do PDV (preço e estoque vêm de lá)
              {prod ? (
                <div className="site-prod">
                  <span><b>{prod.codigo}</b> {prod.nome_cupom || prod.nome}<br /><small>{dinheiro(prod.preco)} · estoque {prod.estoque}{prod.estoque <= 0 ? ' · aparece como esgotado' : ''}</small></span>
                  <button className="link" onClick={() => setF({ ...f, produto_id: null })}>Desligar</button>
                </div>
              ) : (
                <>
                  <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Busque por código ou nome" />
                  {achados.length > 0 && (
                    <ul className="site-achados">
                      {achados.map((p) => (
                        <li key={p.id} onClick={() => { setF({ ...f, produto_id: p.id, nome: f.nome || p.nome_cupom || p.nome }); setBusca('') }}>
                          <b>{p.codigo}</b> {p.nome_cupom || p.nome} <small>{dinheiro(p.preco)} · {p.estoque} un.</small>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </label>
            <label>Nome na vitrine<input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
            <div className="duas">
              <label>Nome curto (miniatura)<input value={f.curto} onChange={(e) => setF({ ...f, curto: e.target.value })} placeholder="Ex.: Coração" maxLength={14} /></label>
              <label>Aba
                <select value={f.aba_id ?? ''} onChange={(e) => setF({ ...f, aba_id: e.target.value || null })}>
                  {abas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                  <option value="">Sem aba</option>
                </select>
              </label>
            </div>
            <label>Descrição curta<input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Ex.: Corrente laminada dourada" /></label>
            <div className="duas">
              {prod
                ? <label>Preço<input value={dinheiro(prod.preco)} disabled title="Muda no Estoque do PDV" /></label>
                : <label>Preço<input value={f.preco} onChange={(e) => setF({ ...f, preco: e.target.value })} inputMode="decimal" placeholder="0,00" /></label>}
              <label>Preço antes (riscado)<input value={f.preco_de} onChange={(e) => setF({ ...f, preco_de: e.target.value })} inputMode="decimal" placeholder="Só com desconto" /></label>
            </div>
            <div className="site-campo">
              <span>Etiquetas</span>
              <div className="pilulas">
                {[...props.tags.map((x) => x.nome), ...f.tags.filter((t) => !props.tags.some((x) => x.nome === t))].map((t) => <button key={t} type="button" className={f.tags.includes(t) ? 'ativa' : ''} onClick={() => toggleTag(t)}>{t}</button>)}
              </div>
              <p className="pequeno mudo">Para criar uma etiqueta nova, use o quadro Etiquetas da aba Site.</p>
            </div>
            <div className="site-campo">
              <span>Como aparece</span>
              <div className="pilulas">
                <button type="button" className={f.modelo === 'busto' ? 'ativa' : ''} onClick={() => escolherModelo('busto')}>No busto</button>
                <button type="button" className={f.modelo === 'braco' ? 'ativa' : ''} onClick={() => escolherModelo('braco')}>No braço</button>
                <button type="button" className={f.modelo === 'sozinha' ? 'ativa' : ''} onClick={() => escolherModelo('sozinha')}>Sozinha</button>
              </div>
            </div>
            <div className="duas">
              <label>Cor do fundo<input type="color" value={f.cor} onChange={(e) => setF({ ...f, cor: e.target.value })} /></label>
              <label>Cor escura<input type="color" value={escura} onChange={(e) => setF({ ...f, cor_escura: e.target.value })} /></label>
            </div>
            <div className="site-campo">
              <span>Imagem de fundo (opcional)</span>
              <div className="linha-botoes" style={{ marginTop: '.3rem' }}>
                <label className="site-arquivo"><span className="botao">{fundoUrl ? 'Trocar imagem' : 'Escolher imagem'}</span><input type="file" accept="image/*" onChange={(e) => escolherFundo(e.target.files?.[0])} /></label>
                {fundoUrl && <button className="link" onClick={() => { setFundo(null); setTirarFundo(true) }}>Tirar imagem</button>}
              </div>
            </div>
            <label className="check" style={{ marginTop: '.8rem' }}><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Mostrar no site</label>
          </div>
        </div>

        {aviso && <p className="aviso">{aviso}</p>}
        <div className="linha-botoes">
          <button className="primario" onClick={salvar} disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
          <button onClick={props.onFechar} disabled={ocupado}>Cancelar</button>
          {item && <button className="perigo-btn" onClick={apagar} disabled={ocupado} style={{ marginLeft: 'auto' }}>Tirar do site</button>}
        </div>
      </div>
    </div>
  )
}
