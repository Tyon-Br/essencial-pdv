import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dinheiro, erroTexto } from '../lib/format'
import type { PedidoSite } from '../components/PedidosSite'

const hora = (s: string) => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
export const CHAVE_LEVAR = 'pdv-levar-pedido'

// Pedidos feitos na vitrine. Não mexem no estoque: o estoque só baixa quando o pedido
// é levado para a venda e a venda é finalizada, na retirada.
export default function Pedidos() {
  const [pendentes, setPendentes] = useState<PedidoSite[]>([])
  const [outros, setOutros] = useState<PedidoSite[]>([])
  const [msg, setMsg] = useState('')
  const [carregou, setCarregou] = useState(false)

  async function carregar() {
    const [a, b] = await Promise.all([
      supabase.from('site_pedidos').select('id, numero, status, itens, total, criado_em').eq('status', 'pendente').order('criado_em'),
      supabase.from('site_pedidos').select('id, numero, status, itens, total, criado_em').neq('status', 'pendente').order('atualizado_em', { ascending: false }).limit(20),
    ])
    const erro = a.error || b.error
    if (erro) setMsg(erroTexto(erro))
    setPendentes((a.data ?? []) as PedidoSite[])
    setOutros((b.data ?? []) as PedidoSite[])
    setCarregou(true)
  }
  useEffect(() => {
    carregar()
    const t = setInterval(carregar, 60000)
    return () => clearInterval(t)
  }, [])

  function levar(p: PedidoSite) {
    sessionStorage.setItem(CHAVE_LEVAR, p.id)
    window.location.hash = 'venda'
  }
  async function cancelar(p: PedidoSite) {
    if (!window.confirm(`Cancelar o pedido nº ${p.numero}? O estoque não muda.`)) return
    const { error } = await supabase.from('site_pedidos').update({ status: 'cancelado' }).eq('id', p.id).eq('status', 'pendente')
    if (error) setMsg(erroTexto(error)); else carregar()
  }

  const itens = (p: PedidoSite) => (
    <ul className="pedidos-itens">
      {p.itens.map((i) => (
        <li key={i.site_item_id}>{i.qtd}x {i.nome} <span className="mudo">{dinheiro(i.preco)}</span>{!i.produto_id && p.status === 'pendente' && <em> sem produto no PDV</em>}</li>
      ))}
    </ul>
  )

  return (
    <div className="pedidos-pagina">
      <div className="site-topo">
        <div>
          <h2>Pedidos do site</h2>
          <p className="mudo">Pedidos feitos na vitrine. O estoque só baixa quando você leva o pedido para a venda e finaliza, na retirada.</p>
        </div>
        <button onClick={carregar}>Atualizar</button>
      </div>
      {msg && <p className="aviso">{msg}</p>}

      <section className="card">
        <h3>Esperando retirada {pendentes.length > 0 && <span className="pedidos-num">{pendentes.length}</span>}</h3>
        {carregou && pendentes.length === 0 && <p className="mudo">Nenhum pedido esperando.</p>}
        <ul className="pedidos-lista">
          {pendentes.map((p) => {
            const semPdv = p.itens.filter((i) => !i.produto_id).length
            return (
              <li key={p.id}>
                <div className="pedidos-cab">
                  <strong>Pedido nº {p.numero}</strong>
                  <span className="mudo pequeno">{hora(p.criado_em)}</span>
                  <b>{dinheiro(p.total)}</b>
                </div>
                {itens(p)}
                {semPdv > 0 && <p className="pequeno alerta">{semPdv === 1 ? 'Uma peça não está ligada' : `${semPdv} peças não estão ligadas`} a um produto do PDV. Lance pela busca na hora da venda.</p>}
                <div className="linha-botoes">
                  <button className="primario" onClick={() => levar(p)}>Levar para a venda</button>
                  <button className="link" onClick={() => cancelar(p)}>Cancelar pedido</button>
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      {outros.length > 0 && (
        <section className="card">
          <h3>Últimos lançados e cancelados</h3>
          <ul className="pedidos-lista">
            {outros.map((p) => (
              <li key={p.id} className={p.status === 'cancelado' ? 'cancelado' : ''}>
                <div className="pedidos-cab">
                  <strong>Pedido nº {p.numero}</strong>
                  <span className={`pedidos-status ${p.status}`}>{p.status === 'confirmado' ? 'Virou venda' : 'Cancelado'}</span>
                  <b>{dinheiro(p.total)}</b>
                </div>
                {itens(p)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
