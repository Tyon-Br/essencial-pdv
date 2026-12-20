import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dinheiro, erroTexto, hojeSP } from '../lib/format'
import {
  calcularFechamento, diaCurto, diaSP, fixoDoDia, limitesMes, nomeMes, REGRA_PADRAO,
  type DiaBruto, type Fechamento, type Regra,
} from '../lib/fechamento'

async function todos<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const saida: T[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999)
    if (error) throw error
    saida.push(...(data ?? []))
    if (!data || data.length < 1000) return saida
  }
}

type Venda = { criado_em: string; total: number; custo_total: number }
type Dev = { criado_em: string; valor_reembolso: number; custo_retorno: number }

export default function FechamentoMes() {
  const hoje = hojeSP()
  const mes = hoje.slice(0, 7)
  const [f, setF] = useState<Fechamento | null>(null)
  const [regra, setRegra] = useState<Regra>(REGRA_PADRAO)
  const [erro, setErro] = useState('')
  const [verDias, setVerDias] = useState(false)

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const { de, ate } = limitesMes(mes)
        const [params, vendas, devs] = await Promise.all([
          supabase.from('parametros').select('chave, valor')
            .in('chave', ['fixo_mensal', 'dias_venda_mes', 'fechamento_desconto_percent', 'fechamento_guardar_percent', 'meta_caixa']),
          todos<Venda>((a, b) => supabase.from('vendas').select('criado_em, total, custo_total')
            .eq('status', 'concluida').gte('criado_em', de).lt('criado_em', ate).order('criado_em').range(a, b)),
          todos<Dev>((a, b) => supabase.from('devolucoes').select('criado_em, valor_reembolso, custo_retorno')
            .gte('criado_em', de).lt('criado_em', ate).order('criado_em').range(a, b)),
        ])
        const p = new Map((params.data ?? []).map((x: { chave: string; valor: number }) => [x.chave, Number(x.valor)]))
        const r: Regra = {
          fixo: p.get('fixo_mensal') ?? REGRA_PADRAO.fixo,
          dias: p.get('dias_venda_mes') ?? REGRA_PADRAO.dias,
          meta: p.get('meta_caixa') ?? p.get('fixo_mensal') ?? REGRA_PADRAO.meta,
          desconto: p.get('fechamento_desconto_percent') ?? REGRA_PADRAO.desconto,
          guardar: p.get('fechamento_guardar_percent') ?? REGRA_PADRAO.guardar,
        }
        const porDia = new Map<string, DiaBruto>()
        const pegar = (dia: string) => {
          let d = porDia.get(dia)
          if (!d) { d = { dia, vendido: 0, custo: 0, vendas: 0 }; porDia.set(dia, d) }
          return d
        }
        for (const v of vendas) {
          const d = pegar(diaSP(v.criado_em))
          d.vendido += Number(v.total); d.custo += Number(v.custo_total); d.vendas += 1
        }
        for (const x of devs) {
          const d = pegar(diaSP(x.criado_em))
          d.vendido -= Number(x.valor_reembolso); d.custo -= Number(x.custo_retorno)
        }
        if (vivo) { setRegra(r); setF(calcularFechamento([...porDia.values()], r)) }
      } catch (e) {
        if (vivo) setErro(erroTexto(e))
      }
    })()
    return () => { vivo = false }
  }, [mes])

  if (erro) return <section className="card fechamento"><p className="aviso">Não consegui calcular o fechamento do mês: {erro}</p></section>
  if (!f) return <section className="card fechamento"><p className="mudo">Calculando o fechamento do mês…</p></section>

  const pct = regra.meta > 0 ? Math.min(100, (f.guardado / regra.meta) * 100) : 100
  const fixoDia = fixoDoDia(regra)
  const pago = f.falta <= 0
  const d = f.dias.find((x) => x.dia === hoje)

  return (
    <section className={`card fechamento${pago ? ' pago' : ''}`}>
      <div className="fech-topo">
        <h3>Fechamento de {nomeMes(mes)}</h3>
        <span className="mudo pequeno">fixo do dia {dinheiro(fixoDia)} ({dinheiro(regra.fixo)} ÷ {regra.dias} dias)</span>
      </div>

      <div className="fech-principal">
        <div>
          <span className="fech-rotulo">Guardado no caixa</span>
          <b className="fech-valor">{dinheiro(f.guardado)} <small>de {dinheiro(regra.meta)}</small></b>
        </div>
        <div className="fech-status">
          {pago
            ? <span className="ok">Meta batida{f.pagoEm ? ` em ${diaCurto(f.pagoEm)}` : ''}. Agora a sobra inteira fica livre.</span>
            : <span>Faltam <b>{dinheiro(f.falta)}</b></span>}
        </div>
      </div>
      <div className="fech-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div style={{ width: `${pct}%` }} />
      </div>

      <div className="fech-numeros">
        <div><span>Fixo já separado</span><b>{dinheiro(f.fixoPago)} <small>de {dinheiro(regra.fixo)}</small></b><small>{f.dias.length} {f.dias.length === 1 ? 'dia' : 'dias'} × {dinheiro(fixoDia)}</small></div>
        <div><span>Livre no mês</span><b>{dinheiro(f.livre)}</b><small>para comprar coisas para a loja</small></div>
        <div>
          <span>Hoje</span>
          {d ? (
            <>
              <b>{dinheiro(d.sobra)} <small>de sobra</small></b>
              <small>{dinheiro(d.guardado)} para o caixa · {dinheiro(d.livre)} livre</small>
            </>
          ) : (
            <><b className="mudo">—</b><small>ainda sem vendas hoje</small></>
          )}
        </div>
      </div>

      <p className="mudo pequeno fech-regra">
        Sobra do dia = vendido − custo dos produtos − {regra.desconto}% (imposto e cartão) − fixo do dia.
        {pago ? ' ' : ` ${regra.guardar}% da sobra vai para o caixa até chegar a ${dinheiro(regra.meta)}; depois, tudo fica livre. `}
        {f.dias.length > 0 && (
          <button type="button" className="link" onClick={() => setVerDias(!verDias)}>
            {verDias ? 'Esconder dia a dia' : 'Ver dia a dia'}
          </button>
        )}
      </p>

      {verDias && (
        <div className="fech-dias">
          <table className="tabela"><thead>
            <tr><th>Dia</th><th className="dir">Vendido</th><th className="dir">Sobra</th><th className="dir">Caixa</th><th className="dir">Livre</th></tr>
          </thead><tbody>
            {[...f.dias].reverse().map((x) => (
              <tr key={x.dia}>
                <td>{diaCurto(x.dia)}<div className="mudo pequeno">{x.vendas} {x.vendas === 1 ? 'venda' : 'vendas'}</div></td>
                <td className="dir">{dinheiro(x.vendido)}</td>
                <td className="dir">{dinheiro(x.sobra)}</td>
                <td className="dir">{dinheiro(x.guardado)}</td>
                <td className="dir">{dinheiro(x.livre)}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
      )}
    </section>
  )
}
