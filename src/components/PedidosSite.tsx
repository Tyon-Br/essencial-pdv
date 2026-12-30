import { useEffect } from 'react'
import { dinheiro } from '../lib/format'

export type ItemPedidoSite = { site_item_id: string; produto_id: string | null; nome: string; qtd: number; preco: number }
export type PedidoSite = { id: string; numero: number; status: string; itens: ItemPedidoSite[]; total: number; criado_em: string }

const hora = (s: string) => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

// Pedidos feitos na vitrine (site). Eles não mexem no estoque: o estoque só baixa quando o pedido
// é levado para a venda e a venda é finalizada no caixa, na retirada.
export default function PedidosSite(props: {
  pedidos: PedidoSite[]
  atualId: string | null
  onLevar: (p: PedidoSite) => void
  onCancelar: (p: PedidoSite) => void
  onFechar: () => void
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') props.onFechar() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [])
  return (
    <div className="modal-fundo" onClick={(e) => { if (e.target === e.currentTarget) props.onFechar() }}>
      <div className="card pedidos-site" role="dialog" aria-modal="true" aria-label="Pedidos do site">
        <button className="fechar-x" onClick={props.onFechar} aria-label="Fechar">✕</button>
        <h3>Pedidos do site</h3>
        <p className="pequeno mudo">O estoque só baixa quando você leva o pedido para a venda e finaliza, na retirada.</p>
        {props.pedidos.length === 0 && <p className="mudo">Nenhum pedido esperando.</p>}
        <ul className="pedidos-lista">
          {props.pedidos.map((p) => {
            const semPdv = p.itens.filter((i) => !i.produto_id).length
            return (
              <li key={p.id} className={p.id === props.atualId ? 'atual' : ''}>
                <div className="pedidos-cab">
                  <strong>Pedido nº {p.numero}</strong>
                  <span className="mudo pequeno">{hora(p.criado_em)}</span>
                  <b>{dinheiro(p.total)}</b>
                </div>
                <ul className="pedidos-itens">
                  {p.itens.map((i) => (
                    <li key={i.site_item_id}>{i.qtd}x {i.nome} <span className="mudo">{dinheiro(i.preco)}</span>{!i.produto_id && <em> sem produto no PDV</em>}</li>
                  ))}
                </ul>
                {semPdv > 0 && <p className="pequeno alerta">{semPdv === 1 ? 'Uma peça não está ligada' : `${semPdv} peças não estão ligadas`} a um produto do PDV. Lance pela busca na hora da venda.</p>}
                <div className="linha-botoes">
                  <button className="primario" onClick={() => props.onLevar(p)}>{p.id === props.atualId ? 'Já está na venda' : 'Levar para a venda'}</button>
                  <button className="link" onClick={() => props.onCancelar(p)}>Cancelar pedido</button>
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
