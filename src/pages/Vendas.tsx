import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Venda } from '../lib/types'
import { dataHora, dinheiro, erroTexto, hojeSP } from '../lib/format'
import { NOMES_FORMA, linkWhatsApp, textoCupom } from '../lib/cupom'
import PainelDevolucao from './Devolucao'
import CupomImagem from '../components/CupomImagem'

function limitesDia(dia: string) {
  // dia em São Paulo (UTC-3) -> intervalo em UTC
  const ini = new Date(`${dia}T00:00:00-03:00`)
  const fim = new Date(ini.getTime() + 24 * 3600 * 1000)
  return [ini.toISOString(), fim.toISOString()]
}

const itensCupom = (v: Venda) => v.venda_itens.map((i) => ({ ...i, codigo: i.produtos?.codigo }))

const CAMPOS = '*, clientes!vendas_cliente_id_fkey(nome, telefone), venda_itens(id, produto_id, nome_cupom, quantidade, preco_unit, total, produtos(codigo)), ' +
  'devolucoes!devolucoes_venda_id_fkey(id, numero, criado_em, tipo, valor_credito, valor_troca, valor_reembolso, forma_reembolso, motivo, devolucao_itens(nome_cupom, quantidade, volta_estoque))'

export default function Vendas() {
  const [dia, setDia] = useState(hojeSP())
  const [numero, setNumero] = useState('')
  const [buscaNumero, setBuscaNumero] = useState<number | null>(null)
  const [vendas, setVendas] = useState<Venda[]>([])
  const [aberta, setAberta] = useState<string | null>(null)
  const [devolvendo, setDevolvendo] = useState<string | null>(null)
  const [msg, setMsg] = useState('')

  async function carregar() {
    let q = supabase.from('vendas').select(CAMPOS)
    if (buscaNumero !== null) q = q.eq('numero', buscaNumero)
    else { const [ini, fim] = limitesDia(dia); q = q.gte('criado_em', ini).lt('criado_em', fim) }
    const { data, error } = await q.order('criado_em', { ascending: false })
    if (error) setMsg(error.message)
    const lista = (data ?? []) as unknown as Venda[]
    setVendas(lista)
    if (buscaNumero !== null && lista.length === 1) setAberta(lista[0].id)
  }
  useEffect(() => { carregar() }, [dia, buscaNumero])

  function buscarNumero(e: React.FormEvent) {
    e.preventDefault()
    const n = Number(numero.replace(/\D/g, ''))
    setMsg('')
    setBuscaNumero(n > 0 ? n : null)
  }

  async function cancelar(v: Venda) {
    const motivo = window.prompt(`Cancelar a venda nº ${v.numero}? Os itens voltam para o estoque.\n\nMotivo:`)
    if (motivo === null) return
    const { error } = await supabase.rpc('cancelar_venda', { p_venda_id: v.id, p_motivo: motivo || null })
    if (error) setMsg(erroTexto(error)); else { setMsg(`Venda nº ${v.numero} cancelada.`); carregar() }
  }

  const concluidas = vendas.filter((v) => v.status === 'concluida')
  const total = concluidas.reduce((s, v) => s + Number(v.total), 0)
  const vendaDev = vendas.find((v) => v.id === devolvendo) ?? null

  return (
    <div className={vendaDev ? 'estoque com-painel' : 'estoque'}>
      <section className="card">
        <div className="barra">
          {buscaNumero === null ? (
            <label className="inline">Dia <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></label>
          ) : (
            <button className="link" onClick={() => { setBuscaNumero(null); setNumero('') }}>← Voltar para o dia</button>
          )}
          <form className="inline" onSubmit={buscarNumero}>
            <input className="curto" inputMode="numeric" placeholder="Nº da venda" value={numero} onChange={(e) => setNumero(e.target.value)} />
            <button type="submit">Buscar</button>
          </form>
          {buscaNumero === null && <span className="mudo">{concluidas.length} vendas · {dinheiro(total)}</span>}
        </div>
        {msg && <p className="aviso">{msg}</p>}
        <table className="tabela">
          <thead><tr><th>Nº</th><th>Hora</th><th>Cliente</th><th>Pagamento</th><th className="dir">Total</th></tr></thead>
          <tbody>
            {vendas.map((v) => {
              const texto = textoCupom({ ...v, cliente_nome: v.clientes?.nome, recebido: v.valor_recebido, troco: v.troco, itens: itensCupom(v) })
              const devs = [...(v.devolucoes ?? [])].sort((a, b) => a.numero - b.numero)
              return [
                <tr key={v.id} onClick={() => setAberta(aberta === v.id ? null : v.id)} className={v.status === 'cancelada' ? 'cancelada' : ''}>
                  <td>{v.numero}</td>
                  <td>{buscaNumero === null ? dataHora(v.criado_em).slice(-5) : dataHora(v.criado_em)}</td>
                  <td>{v.clientes?.nome || v.clientes?.telefone || '–'}</td>
                  <td>{NOMES_FORMA[v.forma_pagamento]}{v.forma_pagamento === 'credito_parcelado' ? ` ${v.parcelas}x` : ''}</td>
                  <td className="dir">
                    {v.status === 'cancelada' ? 'cancelada' : dinheiro(v.total)}
                    {devs.length > 0 && <span className="selo">{devs.some((d) => d.tipo === 'troca') ? 'troca' : 'devolução'}</span>}
                  </td>
                </tr>,
                aberta === v.id && (
                  <tr key={v.id + '-d'} className="detalhe">
                    <td colSpan={5}>
                      <div className="detalhe-cupom">
                        {v.status === 'concluida' && (
                          <CupomImagem compacto cupom={{ ...v, cliente_nome: v.clientes?.nome, recebido: v.valor_recebido, troco: v.troco, itens: itensCupom(v) }} whatsapp={linkWhatsApp(v.clientes?.telefone ?? null, texto)} />
                        )}
                        <pre className="cupom">{texto}</pre>
                      </div>
                      {v.observacao && <p className="mudo pequeno">{v.observacao}</p>}
                      {devs.length > 0 && (
                        <ul className="lista-dev">
                          {devs.map((d) => (
                            <li key={d.id}>
                              <b>{d.tipo === 'troca' ? 'Troca' : 'Devolução'} nº {d.numero}</b> · {dataHora(d.criado_em)}
                              {d.motivo ? ` · ${d.motivo}` : ''}
                              <div className="mudo pequeno">
                                {d.devolucao_itens.map((i) => `${i.quantidade}x ${i.nome_cupom}${i.volta_estoque ? '' : ' (não voltou ao estoque)'}`).join(' · ')}
                              </div>
                              <div className="mudo pequeno">
                                Valor {dinheiro(d.valor_credito)}
                                {Number(d.valor_troca) > 0 && ` · ${dinheiro(d.valor_troca)} usado na troca`}
                                {Number(d.valor_reembolso) > 0 && ` · ${dinheiro(d.valor_reembolso)} devolvido em ${NOMES_FORMA[d.forma_reembolso ?? ''] ?? d.forma_reembolso}`}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="mudo pequeno">Custo dos itens: {dinheiro(v.custo_total)} · Vendedora: {v.vendedor_email ?? '–'}</p>
                      <div className="linha-botoes">
                        <a className="botao" href={linkWhatsApp(v.clientes?.telefone ?? null, texto)} target="_blank" rel="noreferrer">Reenviar no WhatsApp</a>
                        {v.status === 'concluida' && <button onClick={() => setDevolvendo(v.id)}>Devolução ou troca</button>}
                        {v.status === 'concluida' && !devs.length && <button className="perigo-btn" onClick={() => cancelar(v)}>Cancelar venda</button>}
                      </div>
                    </td>
                  </tr>
                ),
              ]
            })}
          </tbody>
        </table>
        {!vendas.length && <p className="mudo centro-txt">{buscaNumero !== null ? `Não achei a venda nº ${buscaNumero}.` : 'Nenhuma venda neste dia.'}</p>}
      </section>
      {vendaDev && (
        <PainelDevolucao key={vendaDev.id} venda={vendaDev} onFechar={() => setDevolvendo(null)} onFeito={carregar} />
      )}
    </div>
  )
}
