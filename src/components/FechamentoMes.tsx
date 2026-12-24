import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dinheiro, erroTexto, hojeSP, lerValor } from '../lib/format'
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
type Despesa = { id: string; data: string; valor: number; descricao: string }

export default function FechamentoMes() {
  const hoje = hojeSP()
  const mes = hoje.slice(0, 7)
  const [f, setF] = useState<Fechamento | null>(null)
  const [regra, setRegra] = useState<Regra>(REGRA_PADRAO)
  const [erro, setErro] = useState('')
  const [verDias, setVerDias] = useState(false)
  const [versao, setVersao] = useState(0)
  const [editando, setEditando] = useState(false)
  const [form, setForm] = useState({ fixo: '', dias: '', meta: '', fundo: '' })
  const [fundo, setFundo] = useState(150)
  const [salvando, setSalvando] = useState(false)
  const [erroForm, setErroForm] = useState('')
  const [despesas, setDespesas] = useState<Despesa[]>([])
  const [lancando, setLancando] = useState(false)
  const [desp, setDesp] = useState({ valor: '', descricao: '', dias: '1' })
  const [erroDesp, setErroDesp] = useState('')

  async function lancarDespesa() {
    const total = lerValor(desp.valor)
    const dias = Math.round(Number(desp.dias || '1'))
    const descricao = desp.descricao.trim()
    if (!(total > 0) || !descricao || !(dias >= 1 && dias <= 31)) {
      setErroDesp('Informe o valor, o que foi e em quantos dias dividir (1 a 31).')
      return
    }
    const parte = Math.floor((total / dias) * 100) / 100
    const linhas = Array.from({ length: dias }, (_, i) => {
      const dt = new Date(hoje + 'T12:00:00Z'); dt.setUTCDate(dt.getUTCDate() + i)
      const valor = i === dias - 1 ? Math.round((total - parte * (dias - 1)) * 100) / 100 : parte
      return { data: dt.toISOString().slice(0, 10), valor, descricao: dias > 1 ? `${descricao} ${i + 1}/${dias}` : descricao }
    })
    setSalvando(true); setErroDesp('')
    const { error } = await supabase.from('despesas').insert(linhas)
    setSalvando(false)
    if (error) { setErroDesp(erroTexto(error)); return }
    setLancando(false); setDesp({ valor: '', descricao: '', dias: '1' }); setVersao((v) => v + 1)
  }

  async function apagarDespesa(d: Despesa) {
    if (!window.confirm(`Apagar a despesa "${d.descricao}" de ${dinheiro(d.valor)}?`)) return
    const { error } = await supabase.from('despesas').delete().eq('id', d.id)
    if (error) { window.alert(erroTexto(error)); return }
    setVersao((v) => v + 1)
  }

  function abrirEdicao() {
    const br = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    setForm({ fixo: br(regra.fixo), dias: String(regra.dias), meta: br(regra.meta), fundo: br(fundo) })
    setErroForm('')
    setEditando(true)
  }

  async function salvar() {
    const fixo = lerValor(form.fixo)
    const meta = lerValor(form.meta)
    const dias = Math.round(Number(form.dias))
    const troco = lerValor(form.fundo)
    if (!(fixo > 0) || !(meta > 0) || !(dias >= 1 && dias <= 31) || !(troco >= 0)) {
      setErroForm('Confira os valores: fixo e meta maiores que zero, dias entre 1 e 31 e troco fixo zero ou mais.')
      return
    }
    setSalvando(true); setErroForm('')
    try {
      for (const [chave, valor] of [['fixo_mensal', fixo], ['dias_venda_mes', dias], ['meta_caixa', meta], ['fundo_troco', troco]] as const) {
        const { data, error } = await supabase.from('parametros').update({ valor }).eq('chave', chave).select('chave')
        if (error) throw error
        if (!data?.length) throw new Error('Não foi possível salvar. Confira se você está entrando com o e-mail liberado no PDV.')
      }
      setEditando(false)
      setVersao((v) => v + 1)
    } catch (e) {
      setErroForm(erroTexto(e))
    } finally {
      setSalvando(false)
    }
  }

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const { de, ate } = limitesMes(mes)
        const [params, vendas, devs, desps] = await Promise.all([
          supabase.from('parametros').select('chave, valor')
            .in('chave', ['fixo_mensal', 'dias_venda_mes', 'fechamento_desconto_percent', 'fechamento_guardar_percent', 'meta_caixa', 'fundo_troco']),
          todos<Venda>((a, b) => supabase.from('vendas').select('criado_em, total, custo_total')
            .eq('status', 'concluida').gte('criado_em', de).lt('criado_em', ate).order('criado_em').range(a, b)),
          todos<Dev>((a, b) => supabase.from('devolucoes').select('criado_em, valor_reembolso, custo_retorno')
            .gte('criado_em', de).lt('criado_em', ate).order('criado_em').range(a, b)),
          todos<Despesa>((a, b) => supabase.from('despesas').select('id, data, valor, descricao')
            .gte('data', de.slice(0, 10)).lt('data', ate.slice(0, 10)).order('data').range(a, b)),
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
          if (!d) { d = { dia, vendido: 0, custo: 0, vendas: 0, despesas: 0, movimento: false }; porDia.set(dia, d) }
          return d
        }
        for (const v of vendas) {
          const d = pegar(diaSP(v.criado_em))
          d.vendido += Number(v.total); d.custo += Number(v.custo_total); d.vendas += 1; d.movimento = true
        }
        for (const x of devs) {
          const d = pegar(diaSP(x.criado_em))
          d.vendido -= Number(x.valor_reembolso); d.custo -= Number(x.custo_retorno); d.movimento = true
        }
        // Despesas de dias que ainda não chegaram ficam só listadas; entram na conta no dia delas.
        for (const x of desps) {
          if (x.data <= hoje) pegar(x.data).despesas += Number(x.valor)
        }
        if (vivo) { setFundo(p.get('fundo_troco') ?? 150); setDespesas(desps.map((x) => ({ ...x, valor: Number(x.valor) }))); setRegra(r); setF(calcularFechamento([...porDia.values()], r)) }
      } catch (e) {
        if (vivo) setErro(erroTexto(e))
      }
    })()
    return () => { vivo = false }
  }, [mes, versao])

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
        <span className="mudo pequeno">
          fixo do dia {dinheiro(fixoDia)} ({dinheiro(regra.fixo)} ÷ {regra.dias} dias)
          {!editando && <button type="button" className="link" onClick={abrirEdicao}>Editar</button>}
        </span>
      </div>

      {editando && (
        <form className="fech-editar" onSubmit={(e) => { e.preventDefault(); salvar() }}>
          <label>Fixo do mês (R$)<input inputMode="decimal" value={form.fixo} onChange={(e) => setForm({ ...form, fixo: e.target.value })} /></label>
          <label>Dias de venda no mês<input inputMode="numeric" value={form.dias} onChange={(e) => setForm({ ...form, dias: e.target.value })} /></label>
          <label>Meta do caixa (R$)<input inputMode="decimal" value={form.meta} onChange={(e) => setForm({ ...form, meta: e.target.value })} /></label>
          <label>Troco fixo na gaveta (R$)<input inputMode="decimal" value={form.fundo} onChange={(e) => setForm({ ...form, fundo: e.target.value })} /></label>
          <div className="fech-editar-botoes">
            <button type="button" onClick={() => setEditando(false)} disabled={salvando}>Cancelar</button>
            <button type="submit" className="primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
          </div>
          {erroForm && <p className="aviso">{erroForm}</p>}
          <p className="mudo pequeno">A conta do mês inteiro é refeita com os novos valores.</p>
        </form>
      )}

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
        <div><span>Fixo já separado</span><b>{dinheiro(f.fixoPago)}</b><small>{f.dias.length} {f.dias.length === 1 ? 'dia' : 'dias'} × {dinheiro(fixoDia)}, de {dinheiro(regra.fixo)} no mês</small></div>
        <div><span>Livre no mês</span><b>{dinheiro(f.livre)}</b><small>para comprar coisas para a loja</small></div>
        <div>
          <span>Hoje</span>
          {d ? (
            <>
              <b>{dinheiro(d.sobra)} <small>de sobra</small></b>
              <small>{dinheiro(d.guardado)} para o caixa · {dinheiro(d.livre)} livre</small>
              {d.despesas > 0 && <small className="fech-desp-hoje">já sem {dinheiro(d.despesas)} de despesa</small>}
            </>
          ) : (
            <><b className="mudo">—</b><small>ainda sem vendas hoje</small></>
          )}
        </div>
      </div>

      <p className="mudo pequeno fech-regra">
        Sobra do dia = vendido − custo dos produtos − {regra.desconto}% (imposto e cartão) − fixo do dia − despesas do dia.
        {pago ? ' ' : ` ${regra.guardar}% da sobra vai para o caixa até chegar a ${dinheiro(regra.meta)}; depois, tudo fica livre. `}
        {!lancando && <button type="button" className="link" onClick={() => { setErroDesp(''); setLancando(true) }}>Lançar despesa</button>}
        {f.dias.length > 0 && (
          <button type="button" className="link" onClick={() => setVerDias(!verDias)}>
            {verDias ? 'Esconder dia a dia' : 'Ver dia a dia'}
          </button>
        )}
      </p>

      {lancando && (
        <form className="fech-editar" onSubmit={(e) => { e.preventDefault(); lancarDespesa() }}>
          <label>Valor total (R$)<input inputMode="decimal" value={desp.valor} onChange={(e) => setDesp({ ...desp, valor: e.target.value })} /></label>
          <label>O que foi<input value={desp.descricao} placeholder="ex.: anúncio no Instagram" onChange={(e) => setDesp({ ...desp, descricao: e.target.value })} /></label>
          <label>Dividir em quantos dias<input inputMode="numeric" value={desp.dias} onChange={(e) => setDesp({ ...desp, dias: e.target.value })} /></label>
          <div className="fech-editar-botoes">
            <button type="button" onClick={() => setLancando(false)} disabled={salvando}>Cancelar</button>
            <button type="submit" className="primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Lançar'}</button>
          </div>
          {erroDesp && <p className="aviso">{erroDesp}</p>}
          <p className="mudo pequeno">A despesa sai da sobra a partir de hoje, uma parte por dia, antes de dividir entre caixa e livre.</p>
        </form>
      )}

      {verDias && (
        <div className="fech-dias">
          <table className="tabela"><thead>
            <tr><th>Dia</th><th className="dir">Vendido</th><th className="dir">Sobra</th><th className="dir">Caixa</th><th className="dir">Livre</th></tr>
          </thead><tbody>
            {[...f.dias].reverse().map((x) => (
              <tr key={x.dia}>
                <td>{diaCurto(x.dia)}<div className="mudo pequeno">{x.vendas} {x.vendas === 1 ? 'venda' : 'vendas'}{x.despesas > 0 ? ` · despesa ${dinheiro(x.despesas)}` : ''}</div></td>
                <td className="dir">{dinheiro(x.vendido)}</td>
                <td className="dir">{dinheiro(x.sobra)}</td>
                <td className="dir">{dinheiro(x.guardado)}</td>
                <td className="dir">{dinheiro(x.livre)}</td>
              </tr>
            ))}
          </tbody></table>
          {despesas.length > 0 && (
            <>
              <h4 className="fech-sub">Despesas do mês</h4>
              <table className="tabela"><tbody>
                {despesas.map((x) => (
                  <tr key={x.id}>
                    <td>{diaCurto(x.data)}{x.data > hoje && <div className="mudo pequeno">ainda vai entrar</div>}</td>
                    <td>{x.descricao}</td>
                    <td className="dir">{dinheiro(x.valor)}</td>
                    <td className="dir"><button type="button" className="link perigo-link" title="Apagar despesa" onClick={() => apagarDespesa(x)}>Apagar</button></td>
                  </tr>
                ))}
              </tbody></table>
            </>
          )}
        </div>
      )}
    </section>
  )
}
