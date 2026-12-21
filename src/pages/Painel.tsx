import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dataHora, dinheiro, hojeSP, inicioMesSP, num } from '../lib/format'
import FechamentoMes from '../components/FechamentoMes'
import { TrocarSenha } from '../components/Senha'

type P = {
  qtd_vendas: number; qtd_itens: number; faturamento: number; custo: number; lucro_bruto: number
  taxas: number; imposto: number; lucro_liquido: number; ticket_medio: number
  devolucoes?: { qtd: number; reembolsado: number; trocado: number }
  por_forma: { forma: string; qtd: number; total: number }[]
  mais_vendidos: { codigo: string; nome: string; qtd: number; total: number }[]
  parados: { codigo: string; nome: string; estoque: number; custo_parado: number; ultima_venda: string | null }[]
  estoque_baixo: { codigo: string; nome: string; estoque: number; estoque_minimo: number }[]
  estoque_total: { itens: number; custo: number; venda: number }
  dias_item_parado: number
}

export default function Painel() {
  const [periodo, setPeriodo] = useState<'hoje' | 'mes' | 'livre'>('hoje')
  const [ini, setIni] = useState(hojeSP())
  const [fim, setFim] = useState(hojeSP())
  const [p, setP] = useState<P | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (periodo === 'hoje') { setIni(hojeSP()); setFim(hojeSP()) }
    if (periodo === 'mes') { setIni(inicioMesSP()); setFim(hojeSP()) }
  }, [periodo])

  useEffect(() => {
    supabase.rpc('painel', { p_inicio: ini, p_fim: fim }).then(({ data, error }) => {
      if (error) setErro(error.message); else setP(data as P)
    })
  }, [ini, fim])

  const margem = p && p.faturamento > 0 ? (p.lucro_liquido / p.faturamento) * 100 : 0

  return (
    <div className="painel">
      <FechamentoMes />
      <div className="barra">
        <div className="formas">
          <button className={periodo === 'hoje' ? 'selecionada' : ''} onClick={() => setPeriodo('hoje')}>Hoje</button>
          <button className={periodo === 'mes' ? 'selecionada' : ''} onClick={() => setPeriodo('mes')}>Este mês</button>
          <button className={periodo === 'livre' ? 'selecionada' : ''} onClick={() => setPeriodo('livre')}>Escolher datas</button>
        </div>
        {periodo === 'livre' && (
          <span><input type="date" value={ini} onChange={(e) => setIni(e.target.value)} /> até <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></span>
        )}
      </div>
      {erro && <p className="aviso">{erro}</p>}
      {p && (
        <>
          <div className="cards">
            <div className="card kpi"><span>Vendido</span><b>{dinheiro(p.faturamento)}</b><small>{p.qtd_vendas} vendas · {num(p.qtd_itens)} itens</small></div>
            <div className="card kpi"><span>Lucro estimado</span><b>{dinheiro(p.lucro_liquido)}</b><small>{margem.toFixed(1)}% do vendido</small></div>
            <div className="card kpi"><span>Ticket médio</span><b>{dinheiro(p.ticket_medio)}</b><small>por venda</small></div>
            <div className="card kpi"><span>Estoque a preço de venda</span><b>{dinheiro(p.estoque_total.venda)}</b><small>{num(p.estoque_total.itens)} itens · custo {dinheiro(p.estoque_total.custo)}</small></div>
          </div>
          <div className="grade">
            <section className="card">
              <h3>Como o lucro foi calculado</h3>
              <table className="tabela"><tbody>
                <tr><td>Vendido{p.devolucoes && p.devolucoes.reembolsado > 0 ? ' (já sem o dinheiro devolvido)' : ''}</td><td className="dir">{dinheiro(p.faturamento)}</td></tr>
                <tr><td>Custo dos produtos</td><td className="dir">−{dinheiro(p.custo)}</td></tr>
                <tr><td>Taxas da maquininha (estimadas)</td><td className="dir">−{dinheiro(p.taxas)}</td></tr>
                <tr><td>Imposto (estimado)</td><td className="dir">−{dinheiro(p.imposto)}</td></tr>
                <tr><th>Lucro antes do aluguel e da funcionária</th><th className="dir">{dinheiro(p.lucro_liquido)}</th></tr>
              </tbody></table>
              {p.devolucoes && p.devolucoes.qtd > 0 && (
                <p className="mudo pequeno">
                  {p.devolucoes.qtd} {p.devolucoes.qtd === 1 ? 'devolução ou troca' : 'devoluções ou trocas'} no período
                  · {dinheiro(p.devolucoes.reembolsado)} devolvido às clientes · {dinheiro(p.devolucoes.trocado)} usado em trocas.
                  Item com defeito que não voltou ao estoque conta como perda.
                </p>
              )}
              <h3>Por forma de pagamento</h3>
              <table className="tabela"><tbody>
                {p.por_forma.map((f) => <tr key={f.forma}><td>{f.forma}</td><td>{f.qtd}</td><td className="dir">{dinheiro(f.total)}</td></tr>)}
              </tbody></table>
            </section>
            <section className="card">
              <h3>Mais vendidos</h3>
              <table className="tabela"><tbody>
                {p.mais_vendidos.map((m) => <tr key={m.codigo}><td>{m.nome}</td><td className="dir">{m.qtd} un</td><td className="dir">{dinheiro(m.total)}</td></tr>)}
              </tbody></table>
              {!p.mais_vendidos.length && <p className="mudo">Sem vendas no período.</p>}
              <h3>Estoque baixo</h3>
              <table className="tabela"><tbody>
                {p.estoque_baixo.map((b) => <tr key={b.codigo}><td>{b.codigo}</td><td>{b.nome}</td><td className={`dir ${b.estoque <= 0 ? 'perigo' : 'alerta'}`}>{b.estoque}</td></tr>)}
              </tbody></table>
              {!p.estoque_baixo.length && <p className="mudo">Nada abaixo do mínimo.</p>}
            </section>
            <section className="card">
              <h3>Parados há {p.dias_item_parado} dias ou mais</h3>
              <p className="mudo pequeno">Itens com estoque e sem venda no período, do maior dinheiro parado para o menor.</p>
              <table className="tabela"><tbody>
                {p.parados.map((z) => (
                  <tr key={z.codigo}><td>{z.nome}<div className="mudo pequeno">{z.ultima_venda ? `última venda ${dataHora(z.ultima_venda)}` : 'nunca vendido'}</div></td>
                    <td className="dir">{z.estoque} un</td><td className="dir">{dinheiro(z.custo_parado)}</td></tr>
                ))}
              </tbody></table>
            </section>
          </div>
        </>
      )}
      <TrocarSenha />
    </div>
  )
}
