import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dataHora, dinheiro, erroTexto, hojeSP, lerValor } from '../lib/format'
import { NOMES_FORMA } from '../lib/cupom'

type Resumo = {
  data: string; qtd_vendas: number; total: number; total_vendas?: number; qtd_devolucoes?: number; total_reembolsos?: number; por_forma: Record<string, number>
  fechamento: { fechado_em: string; fechado_por: string | null; dinheiro_contado: number | null; observacao: string | null } | null
}

export default function Caixa() {
  const [dia, setDia] = useState(hojeSP())
  const [r, setR] = useState<Resumo | null>(null)
  const [contado, setContado] = useState('')
  const [obs, setObs] = useState('')
  const [msg, setMsg] = useState('')

  async function carregar() {
    const { data, error } = await supabase.rpc('resumo_caixa', { p_data: dia })
    if (error) setMsg(error.message)
    setR(data as Resumo)
  }
  useEffect(() => { carregar(); setMsg('') }, [dia])

  async function fechar() {
    if (!window.confirm(`Fechar o caixa de ${dia.split('-').reverse().join('/')}? Depois disso as vendas do dia não podem ser canceladas.`)) return
    const { error } = await supabase.rpc('fechar_caixa', { p_data: dia, p_dinheiro_contado: contado ? lerValor(contado) : null, p_observacao: obs || null })
    if (error) setMsg(erroTexto(error)); else { setMsg('Caixa fechado.'); carregar() }
  }

  const dinheiroVendido = Number(r?.por_forma?.dinheiro ?? 0)
  const diferenca = contado ? lerValor(contado) - dinheiroVendido : null

  return (
    <section className="card estreito">
      <div className="barra">
        <h2>Caixa do dia</h2>
        <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} />
      </div>
      {r && (
        <>
          <p className="destaque">{dinheiro(r.total)} <span className="mudo pequeno">em {r.qtd_vendas} vendas</span></p>
          {Number(r.qtd_devolucoes ?? 0) > 0 && (
            <p className="mudo pequeno">
              Vendas {dinheiro(r.total_vendas ?? 0)} · {r.qtd_devolucoes} {r.qtd_devolucoes === 1 ? 'devolução/troca' : 'devoluções/trocas'}
              {Number(r.total_reembolsos ?? 0) > 0 ? ` · ${dinheiro(r.total_reembolsos)} devolvido às clientes` : ' sem dinheiro devolvido'}.
              Os valores abaixo já descontam o que foi devolvido.
            </p>
          )}
          <table className="tabela">
            <tbody>
              {Object.keys(NOMES_FORMA).map((k) => (
                <tr key={k}><td>{NOMES_FORMA[k]}</td><td className="dir">{dinheiro(r.por_forma?.[k] ?? 0)}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="mudo pequeno">Confira débito e crédito com o relatório do dia da maquininha Sicredi.</p>
          {r.fechamento ? (
            <p className="ok">Fechado em {dataHora(r.fechamento.fechado_em)} por {r.fechamento.fechado_por ?? '–'}
              {r.fechamento.dinheiro_contado != null && ` · dinheiro contado ${dinheiro(r.fechamento.dinheiro_contado)}`}
              {r.fechamento.observacao && ` · ${r.fechamento.observacao}`}</p>
          ) : (
            <>
              <label>Dinheiro contado na gaveta (opcional)
                <input inputMode="decimal" value={contado} onChange={(e) => setContado(e.target.value)} placeholder="0,00" />
              </label>
              {diferenca !== null && (
                <p className={Math.abs(diferenca) < 0.01 ? 'ok' : 'perigo'}>
                  {Math.abs(diferenca) < 0.01 ? 'Bate com o dinheiro esperado.' : `Diferença de ${dinheiro(diferenca)} em relação ao dinheiro esperado.`}
                </p>
              )}
              <label>Observação<input value={obs} onChange={(e) => setObs(e.target.value)} /></label>
              <button className="primario" onClick={fechar}>Fechar caixa</button>
            </>
          )}
        </>
      )}
      {msg && <p className="aviso">{msg}</p>}
    </section>
  )
}
