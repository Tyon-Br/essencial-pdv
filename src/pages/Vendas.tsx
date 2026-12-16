import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Venda } from '../lib/types'
import { dataHora, dinheiro, erroTexto, hojeSP } from '../lib/format'
import { NOMES_FORMA, linkWhatsApp, textoCupom } from '../lib/cupom'

function limitesDia(dia: string) {
  // dia em São Paulo (UTC-3) -> intervalo em UTC
  const ini = new Date(`${dia}T00:00:00-03:00`)
  const fim = new Date(ini.getTime() + 24 * 3600 * 1000)
  return [ini.toISOString(), fim.toISOString()]
}

export default function Vendas() {
  const [dia, setDia] = useState(hojeSP())
  const [vendas, setVendas] = useState<Venda[]>([])
  const [aberta, setAberta] = useState<string | null>(null)
  const [msg, setMsg] = useState('')

  async function carregar() {
    const [ini, fim] = limitesDia(dia)
    const { data, error } = await supabase.from('vendas')
      .select('*, clientes(nome, telefone), venda_itens(nome_cupom, quantidade, preco_unit, total)')
      .gte('criado_em', ini).lt('criado_em', fim).order('criado_em', { ascending: false })
    if (error) setMsg(error.message)
    setVendas((data ?? []) as Venda[])
  }
  useEffect(() => { carregar() }, [dia])

  async function cancelar(v: Venda) {
    const motivo = window.prompt(`Cancelar a venda nº ${v.numero}? Os itens voltam para o estoque.\n\nMotivo:`)
    if (motivo === null) return
    const { error } = await supabase.rpc('cancelar_venda', { p_venda_id: v.id, p_motivo: motivo || null })
    if (error) setMsg(erroTexto(error)); else { setMsg(`Venda nº ${v.numero} cancelada.`); carregar() }
  }

  const concluidas = vendas.filter((v) => v.status === 'concluida')
  const total = concluidas.reduce((s, v) => s + Number(v.total), 0)

  return (
    <section className="card">
      <div className="barra">
        <label className="inline">Dia <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></label>
        <span className="mudo">{concluidas.length} vendas · {dinheiro(total)}</span>
      </div>
      {msg && <p className="aviso">{msg}</p>}
      <table className="tabela">
        <thead><tr><th>Nº</th><th>Hora</th><th>Cliente</th><th>Pagamento</th><th className="dir">Total</th></tr></thead>
        <tbody>
          {vendas.map((v) => {
            const texto = textoCupom({ ...v, cliente_nome: v.clientes?.nome, itens: v.venda_itens })
            return [
              <tr key={v.id} onClick={() => setAberta(aberta === v.id ? null : v.id)} className={v.status === 'cancelada' ? 'cancelada' : ''}>
                <td>{v.numero}</td>
                <td>{dataHora(v.criado_em).slice(-5)}</td>
                <td>{v.clientes?.nome || v.clientes?.telefone || '–'}</td>
                <td>{NOMES_FORMA[v.forma_pagamento]}{v.forma_pagamento === 'credito_parcelado' ? ` ${v.parcelas}x` : ''}</td>
                <td className="dir">{v.status === 'cancelada' ? 'cancelada' : dinheiro(v.total)}</td>
              </tr>,
              aberta === v.id && (
                <tr key={v.id + '-d'} className="detalhe">
                  <td colSpan={5}>
                    <pre className="cupom">{texto}</pre>
                    <p className="mudo pequeno">Custo dos itens: {dinheiro(v.custo_total)} · Vendedora: {v.vendedor_email ?? '–'}</p>
                    <div className="linha-botoes">
                      <a className="botao" href={linkWhatsApp(v.clientes?.telefone ?? null, texto)} target="_blank" rel="noreferrer">Reenviar no WhatsApp</a>
                      {v.status === 'concluida' && <button className="perigo-btn" onClick={() => cancelar(v)}>Cancelar venda</button>}
                    </div>
                  </td>
                </tr>
              ),
            ]
          })}
        </tbody>
      </table>
      {!vendas.length && <p className="mudo centro-txt">Nenhuma venda neste dia.</p>}
    </section>
  )
}
