import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dataHora, dinheiro, erroTexto, hojeSP, lerValor } from '../lib/format'
import { NOMES_FORMA } from '../lib/cupom'

type Resumo = {
  data: string; qtd_vendas: number; total: number; total_vendas?: number; qtd_devolucoes?: number; total_reembolsos?: number; por_forma: Record<string, number>
  suprimentos?: number; sangrias?: number; dinheiro_esperado?: number; fundo_troco?: number | null; retirar?: number | null
  movimentos?: { id: string; criado_em: string; tipo: 'suprimento' | 'sangria'; valor: number; motivo: string | null; usuario_email: string | null }[]
  fechamento: { fechado_em: string; fechado_por: string | null; dinheiro_contado: number | null; observacao: string | null } | null
}

export default function Caixa() {
  const [dia, setDia] = useState(hojeSP())
  const [r, setR] = useState<Resumo | null>(null)
  const [contado, setContado] = useState('')
  const [obs, setObs] = useState('')
  const [msg, setMsg] = useState('')
  const [tipoMov, setTipoMov] = useState<'suprimento' | 'sangria'>('suprimento')
  const [valorMov, setValorMov] = useState('')
  const [motivoMov, setMotivoMov] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function carregar() {
    const { data, error } = await supabase.rpc('resumo_caixa', { p_data: dia })
    if (error) setMsg(error.message)
    setR(data as Resumo)
  }
  useEffect(() => { carregar(); setMsg('') }, [dia])

  async function fechar() {
    const ret = Number(r?.retirar ?? 0)
    const aviso = ret > 0 ? `\n\nO PDV vai lançar a retirada de ${dinheiro(ret)}, deixando ${dinheiro(r?.fundo_troco ?? 0)} de troco na gaveta.` : ''
    if (!window.confirm(`Fechar o caixa de ${dia.split('-').reverse().join('/')}? Depois disso as vendas do dia não podem ser canceladas.${aviso}`)) return
    const { error } = await supabase.rpc('fechar_caixa', { p_data: dia, p_dinheiro_contado: contado ? lerValor(contado) : null, p_observacao: obs || null })
    if (error) setMsg(erroTexto(error)); else { setMsg('Caixa fechado.'); carregar() }
  }

  async function lancar(e: React.FormEvent) {
    e.preventDefault()
    const valor = lerValor(valorMov)
    if (!(valor > 0)) { setMsg('Informe o valor.'); return }
    setSalvando(true)
    const { error } = await supabase.rpc('registrar_movimento_caixa', { p_tipo: tipoMov, p_valor: valor, p_motivo: motivoMov || null })
    setSalvando(false)
    if (error) setMsg(erroTexto(error))
    else { setMsg(tipoMov === 'suprimento' ? `Entrada de ${dinheiro(valor)} lançada.` : `Retirada de ${dinheiro(valor)} lançada.`); setValorMov(''); setMotivoMov(''); carregar() }
  }
  async function remover(id: string) {
    if (!window.confirm('Apagar este lançamento do caixa?')) return
    const { error } = await supabase.rpc('remover_movimento_caixa', { p_id: id })
    if (error) setMsg(erroTexto(error)); else carregar()
  }

  const temMovimentos = r?.movimentos !== undefined
  const ehHoje = dia === hojeSP()
  const dinheiroVendido = Number(r?.por_forma?.dinheiro ?? 0)
  const esperado = r?.dinheiro_esperado !== undefined ? Number(r.dinheiro_esperado) : dinheiroVendido
  const diferenca = contado ? lerValor(contado) - esperado : null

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

          {temMovimentos && (
            <div className="gaveta">
              <h3>Dinheiro na gaveta</h3>
              <table className="tabela">
                <tbody>
                  {r.fundo_troco != null && Number(r.fundo_troco) > 0 && (
                    <tr><td>Troco fixo <span className="mudo">· fica sempre na gaveta</span></td><td className="dir">{dinheiro(r.fundo_troco)}</td></tr>
                  )}
                  <tr><td>Vendas em dinheiro</td><td className="dir">{dinheiro(dinheiroVendido)}</td></tr>
                  {(r.movimentos ?? []).map((m) => (
                    <tr key={m.id}>
                      <td>
                        {m.tipo === 'suprimento' ? 'Entrada' : 'Retirada'} · {dataHora(m.criado_em).split(' ').pop()}
                        {m.motivo && <span className="mudo"> · {m.motivo}</span>}
                        {!r.fechamento && <button className="link perigo" onClick={() => remover(m.id)}>apagar</button>}
                      </td>
                      <td className={m.tipo === 'sangria' ? 'dir perigo' : 'dir'}>{m.tipo === 'sangria' ? '−' : '+'} {dinheiro(m.valor)}</td>
                    </tr>
                  ))}
                  <tr className="total-gaveta"><td>Esperado na gaveta</td><td className="dir">{dinheiro(esperado)}</td></tr>
                </tbody>
              </table>
              {r.retirar != null && r.fundo_troco != null && !r.fechamento && (
                <p className="retirar-caixa">
                  {Number(r.retirar) > 0
                    ? <>Ao fechar, o PDV lança a retirada de <b>{dinheiro(r.retirar)}</b> e fica {dinheiro(r.fundo_troco)} de troco para amanhã.</>
                    : <>Por enquanto a gaveta tem só o troco de {dinheiro(r.fundo_troco)}.</>}
                </p>
              )}
              {!r.fechamento && ehHoje && (
                <form className="lanc-caixa" onSubmit={lancar}>
                  <div className="chips">
                    <button type="button" className={tipoMov === 'suprimento' ? 'selecionada' : ''} onClick={() => setTipoMov('suprimento')}>Colocar dinheiro extra</button>
                    <button type="button" className={tipoMov === 'sangria' ? 'selecionada' : ''} onClick={() => setTipoMov('sangria')}>Retirar dinheiro</button>
                  </div>
                  <div className="linha-lanc">
                    <input className="curto" inputMode="decimal" placeholder="Valor" value={valorMov} onChange={(e) => setValorMov(e.target.value)} />
                    <input placeholder={tipoMov === 'suprimento' ? 'Motivo (ex.: troco a mais além do fixo)' : 'Motivo (ex.: lanche, depósito no banco)'} value={motivoMov} onChange={(e) => setMotivoMov(e.target.value)} />
                    <button className="primario" disabled={salvando}>{tipoMov === 'suprimento' ? 'Lançar entrada' : 'Lançar retirada'}</button>
                  </div>
                  {r.fundo_troco != null && <p className="mudo pequeno">O troco fixo de {dinheiro(r.fundo_troco)} já está contado. Lance aqui só dinheiro a mais ou retiradas.</p>}
                </form>
              )}
            </div>
          )}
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
