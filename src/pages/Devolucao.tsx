import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { FormaPagamento, Produto, Venda } from '../lib/types'
import { dinheiro, erroTexto, semAcento } from '../lib/format'
import { linkWhatsApp, textoDevolucao } from '../lib/cupom'
import { calcularVariacoes } from '../lib/variacao'

const MOTIVOS = ['Defeito', 'Não gostou', 'Tamanho ou cor', 'Presente', 'Outro']

type Escolha = { quantidade: number; volta: boolean }
type ItemTroca = { produto: Produto; quantidade: number }

const centavos = (v: number) => Math.round(v * 100) / 100

export default function PainelDevolucao({ venda, onFechar, onFeito }: { venda: Venda; onFechar: () => void; onFeito: () => void }) {
  const [jaDevolvido, setJaDevolvido] = useState<Record<string, number>>({})
  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>({})
  const [motivo, setMotivo] = useState('')
  const [motivoTxt, setMotivoTxt] = useState('')
  const [tipo, setTipo] = useState<'reembolso' | 'troca'>('reembolso')
  const [formas, setFormas] = useState<FormaPagamento[]>([])
  const [formaReembolso, setFormaReembolso] = useState(venda.forma_pagamento === 'credito_parcelado' ? 'credito_vista' : venda.forma_pagamento)
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [busca, setBusca] = useState('')
  const [troca, setTroca] = useState<ItemTroca[]>([])
  const [formaPaga, setFormaPaga] = useState('pix')
  const [parcelas, setParcelas] = useState(2)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [feito, setFeito] = useState<{ texto: string } | null>(null)

  useEffect(() => {
    const ids = venda.venda_itens.map((i) => i.id)
    Promise.all([
      supabase.from('devolucao_itens').select('venda_item_id, quantidade').in('venda_item_id', ids),
      supabase.from('formas_pagamento').select('*').eq('ativo', true).order('ordem'),
      supabase.from('produtos').select('*').eq('ativo', true),
    ]).then(([d, f, p]) => {
      const mapa: Record<string, number> = {}
      for (const x of (d.data ?? []) as { venda_item_id: string; quantidade: number }[]) mapa[x.venda_item_id] = (mapa[x.venda_item_id] ?? 0) + x.quantidade
      setJaDevolvido(mapa)
      setFormas((f.data ?? []) as FormaPagamento[])
      setProdutos((p.data ?? []) as Produto[])
      if (d.error || f.error || p.error) setErro((d.error ?? f.error ?? p.error)!.message)
    })
  }, [venda.id])

  const fator = Number(venda.subtotal) > 0 ? Number(venda.total) / Number(venda.subtotal) : 0
  const itens = venda.venda_itens.map((i) => ({
    ...i,
    restante: i.quantidade - (jaDevolvido[i.id] ?? 0),
    valor_unit: centavos(Number(i.preco_unit) * fator),
  }))

  const credito = centavos(itens.reduce((s, i) => s + (escolhas[i.id]?.quantidade ?? 0) * i.valor_unit, 0))
  const totalTroca = centavos(troca.reduce((s, t) => s + t.quantidade * Number(t.produto.preco), 0))
  const usado = tipo === 'troca' ? Math.min(credito, totalTroca) : 0
  const reembolso = centavos(credito - usado)
  const aPagar = tipo === 'troca' ? centavos(Math.max(totalTroca - credito, 0)) : 0

  function mudarQtd(id: string, delta: number, max: number) {
    setEscolhas((e) => {
      const atual = e[id] ?? { quantidade: 0, volta: motivo !== 'Defeito' }
      const q = Math.min(Math.max(atual.quantidade + delta, 0), max)
      return { ...e, [id]: { ...atual, quantidade: q } }
    })
  }
  function escolherMotivo(m: string) {
    setMotivo(m)
    // Item com defeito não volta para a venda.
    setEscolhas((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, { ...v, volta: m !== 'Defeito' }])))
  }

  const variacoes = useMemo(() => calcularVariacoes(produtos), [produtos])
  const achados = useMemo(() => {
    const partes = semAcento(busca.trim()).split(/\s+/).filter(Boolean)
    if (!partes.length) return []
    return produtos
      .filter((p) => p.estoque > 0)
      .filter((p) => {
        const alvo = semAcento(`${p.codigo} ${p.codigo_barras ?? ''} ${p.nome} ${p.nome_cupom} ${p.fornecedor ?? ''} ${variacoes.get(p.id) ?? ''}`)
        return partes.every((x) => alvo.includes(x))
      })
      .sort((a, b) => Number(a.preco) - Number(b.preco))
      .slice(0, 8)
  }, [busca, produtos, variacoes])

  function addTroca(p: Produto) {
    setTroca((t) => {
      const i = t.findIndex((x) => x.produto.id === p.id)
      if (i < 0) return [...t, { produto: p, quantidade: 1 }]
      return t.map((x, j) => (j === i ? { ...x, quantidade: Math.min(x.quantidade + 1, p.estoque) } : x))
    })
    setBusca('')
  }
  function qtdTroca(id: string, delta: number) {
    setTroca((t) => t
      .map((x) => (x.produto.id === id ? { ...x, quantidade: Math.min(x.quantidade + delta, x.produto.estoque) } : x))
      .filter((x) => x.quantidade > 0))
  }

  const motivoFinal = motivo === 'Outro' ? motivoTxt.trim() : [motivo, motivoTxt.trim()].filter(Boolean).join(': ')
  const podeSalvar = credito > 0 && !!motivo && (tipo === 'reembolso' || troca.length > 0) && !salvando

  async function confirmar() {
    if (!podeSalvar) return
    const partes = [`Registrar a devolução da venda nº ${venda.numero}?`, `Valor dos itens: ${dinheiro(credito)}.`]
    if (reembolso > 0) partes.push(`Devolver ${dinheiro(reembolso)} em ${formas.find((f) => f.codigo === formaReembolso)?.nome ?? formaReembolso}.`)
    if (aPagar > 0) partes.push(`A cliente paga ${dinheiro(aPagar)} da diferença.`)
    if (!window.confirm(partes.join('\n'))) return
    setSalvando(true); setErro('')
    try {
      const { data, error } = await supabase.rpc('registrar_devolucao', {
        p_venda_id: venda.id,
        p_itens: itens.filter((i) => (escolhas[i.id]?.quantidade ?? 0) > 0)
          .map((i) => ({ venda_item_id: i.id, quantidade: escolhas[i.id].quantidade, volta_estoque: escolhas[i.id].volta })),
        p_tipo: tipo,
        p_forma_reembolso: reembolso > 0 ? formaReembolso : null,
        p_motivo: motivoFinal || null,
        p_troca_itens: tipo === 'troca' ? troca.map((t) => ({ produto_id: t.produto.id, quantidade: t.quantidade })) : null,
        p_troca_forma: aPagar > 0 ? formaPaga : 'dinheiro',
        p_troca_parcelas: aPagar > 0 && formaPaga === 'credito_parcelado' ? parcelas : 1,
      })
      if (error) throw error
      const r = data as { numero: number; troca: { numero: number } | null }
      setFeito({
        texto: textoDevolucao({
          numero: r.numero,
          venda_numero: venda.numero,
          cliente_nome: venda.clientes?.nome,
          devolvidos: itens.filter((i) => (escolhas[i.id]?.quantidade ?? 0) > 0)
            .map((i) => ({ nome_cupom: i.nome_cupom, quantidade: escolhas[i.id].quantidade, valor_unit: i.valor_unit })),
          credito,
          novos: tipo === 'troca' ? troca.map((t) => ({ nome_cupom: t.produto.nome_cupom, quantidade: t.quantidade, valor_unit: Number(t.produto.preco) })) : [],
          venda_troca_numero: r.troca?.numero ?? null,
          reembolso,
          forma_reembolso: formaReembolso,
          a_pagar: aPagar,
          forma_paga: formaPaga,
        }),
      })
      onFeito()
    } catch (e) {
      setErro(erroTexto(e))
    } finally {
      setSalvando(false)
    }
  }

  if (feito) {
    return (
      <aside className="card painel-lado">
        <div className="barra"><h3>Devolução registrada</h3><button className="link" onClick={onFechar}>Fechar</button></div>
        <pre className="cupom">{feito.texto}</pre>
        <div className="linha-botoes">
          <a className="botao" href={linkWhatsApp(venda.clientes?.telefone ?? null, feito.texto)} target="_blank" rel="noreferrer">Enviar no WhatsApp</a>
          <button onClick={onFechar}>Pronto</button>
        </div>
      </aside>
    )
  }

  const nada = itens.every((i) => i.restante <= 0)

  return (
    <aside className="card painel-lado devolucao">
      <div className="barra"><h3>Devolução da venda nº {venda.numero}</h3><button className="link" onClick={onFechar}>Fechar</button></div>
      {nada ? <p className="aviso">Todos os itens desta venda já foram devolvidos.</p> : (
        <>
          <h4>1. O que voltou?</h4>
          <ul className="itens-dev">
            {itens.map((i) => {
              const e = escolhas[i.id]
              return (
                <li key={i.id} className={i.restante <= 0 ? 'esgotado' : ''}>
                  <div>
                    <b>{i.nome_cupom}</b>
                    <div className="mudo pequeno">
                      {dinheiro(i.valor_unit)} cada{i.restante < i.quantidade ? ` · ${i.quantidade - i.restante} já devolvido` : ''}
                    </div>
                    {e && e.quantidade > 0 && (
                      <label className="marcar pequeno">
                        <input type="checkbox" checked={e.volta} onChange={(x) => setEscolhas((s) => ({ ...s, [i.id]: { ...e, volta: x.target.checked } }))} />
                        Volta para o estoque
                      </label>
                    )}
                  </div>
                  <div className="qtd">
                    <button onClick={() => mudarQtd(i.id, -1, i.restante)} disabled={!e?.quantidade}>−</button>
                    <span>{e?.quantidade ?? 0}</span>
                    <button onClick={() => mudarQtd(i.id, 1, i.restante)} disabled={(e?.quantidade ?? 0) >= i.restante}>+</button>
                  </div>
                </li>
              )
            })}
          </ul>

          <h4>2. Motivo</h4>
          <div className="chips">
            {MOTIVOS.map((m) => (
              <button key={m} className={motivo === m ? 'selecionada' : ''} onClick={() => escolherMotivo(m)}>{m}</button>
            ))}
          </div>
          {motivo && (
            <input value={motivoTxt} onChange={(e) => setMotivoTxt(e.target.value)}
              placeholder={motivo === 'Outro' ? 'Conte o motivo' : 'Detalhe (opcional)'} />
          )}
          {motivo === 'Defeito' && <p className="mudo pequeno">Item com defeito não volta para o estoque. Marque se ele ainda puder ser vendido.</p>}

          <h4>3. Como resolver</h4>
          <div className="formas">
            <button className={tipo === 'reembolso' ? 'selecionada' : ''} onClick={() => setTipo('reembolso')}>Devolver o dinheiro</button>
            <button className={tipo === 'troca' ? 'selecionada' : ''} onClick={() => setTipo('troca')}>Trocar por outro</button>
          </div>

          {tipo === 'troca' && (
            <div className="troca">
              <input className="busca" placeholder="Buscar produto para a troca" value={busca} onChange={(e) => setBusca(e.target.value)} />
              {achados.length > 0 && (
                <ul className="achados">
                  {achados.map((p) => (
                    <li key={p.id} onClick={() => addTroca(p)}>
                      <span>{p.nome_cupom}{variacoes.get(p.id) ? <small className="mudo"> · {variacoes.get(p.id)}</small> : null}</span>
                      <b>{dinheiro(p.preco)}</b>
                    </li>
                  ))}
                </ul>
              )}
              {troca.length > 0 && (
                <ul className="itens-dev">
                  {troca.map((t) => (
                    <li key={t.produto.id}>
                      <div><b>{t.produto.nome_cupom}</b><div className="mudo pequeno">{dinheiro(t.produto.preco)} cada</div></div>
                      <div className="qtd">
                        <button onClick={() => qtdTroca(t.produto.id, -1)}>−</button>
                        <span>{t.quantidade}</span>
                        <button onClick={() => qtdTroca(t.produto.id, 1)} disabled={t.quantidade >= t.produto.estoque}>+</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="totais">
            <div><span>Valor devolvido</span><b>{dinheiro(credito)}</b></div>
            {tipo === 'troca' && <div><span>Produtos da troca</span><b>{dinheiro(totalTroca)}</b></div>}
            {aPagar > 0 && <div className="total"><span>Cliente paga</span><b>{dinheiro(aPagar)}</b></div>}
            {reembolso > 0 && <div className="total"><span>Devolver para a cliente</span><b>{dinheiro(reembolso)}</b></div>}
            {tipo === 'troca' && credito > 0 && troca.length > 0 && aPagar === 0 && reembolso === 0 && <div className="total"><span>Sem diferença</span><b>{dinheiro(0)}</b></div>}
          </div>

          {reembolso > 0 && (
            <label>Devolver como
              <select value={formaReembolso} onChange={(e) => setFormaReembolso(e.target.value)}>
                {formas.map((f) => <option key={f.codigo} value={f.codigo}>{f.nome}</option>)}
              </select>
            </label>
          )}
          {reembolso > 0 && ['debito', 'credito_vista', 'credito_parcelado'].includes(formaReembolso) && (
            <p className="mudo pequeno">O estorno no cartão é feito na maquininha Sicredi. Aqui fica só o registro.</p>
          )}
          {aPagar > 0 && (
            <>
              <div className="formas">
                {formas.map((f) => (
                  <button key={f.codigo} className={formaPaga === f.codigo ? 'selecionada' : ''} onClick={() => setFormaPaga(f.codigo)}>{f.nome}</button>
                ))}
              </div>
              {formaPaga === 'credito_parcelado' && (
                <label className="inline">Parcelas
                  <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                    {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}x de {dinheiro(aPagar / n)}</option>)}
                  </select>
                </label>
              )}
            </>
          )}

          <button className="primario largo" onClick={confirmar} disabled={!podeSalvar}>
            {salvando ? 'Salvando…' : 'Registrar devolução'}
          </button>
          {!motivo && credito > 0 && <p className="mudo pequeno">Escolha o motivo para continuar.</p>}
        </>
      )}
      {erro && <p className="aviso">{erro}</p>}
    </aside>
  )
}
