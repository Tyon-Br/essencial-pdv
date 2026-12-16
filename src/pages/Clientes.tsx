import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dataHora, dinheiro, erroTexto, num, semAcento } from '../lib/format'
import { NOMES_FORMA, linkWhatsApp } from '../lib/cupom'

type ItemHist = { nome_cupom: string; quantidade: number; total: number }
type VendaHist = {
  id: string; numero: number; criado_em: string; total: number; status: string
  forma_pagamento: string; parcelas: number; venda_itens: ItemHist[]
}
type Cliente = { id: string; nome: string | null; telefone: string; criado_em: string; vendas: VendaHist[] }

type Linha = Cliente & { compras: number; gasto: number; ultima: string | null; pecas: number }

const telefoneBonito = (t: string) => {
  const d = t.replace(/\D/g, '').replace(/^55/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return t
}

export default function Clientes() {
  const [clientes, setClientes] = useState<Cliente[]>([])
  const [busca, setBusca] = useState('')
  const [ordem, setOrdem] = useState<'recentes' | 'gasto' | 'nome'>('recentes')
  const [sel, setSel] = useState<string | null>(null)
  const [msg, setMsg] = useState('')

  async function carregar() {
    const { data, error } = await supabase.from('clientes')
      .select('id, nome, telefone, criado_em, vendas(id, numero, criado_em, total, status, forma_pagamento, parcelas, venda_itens(nome_cupom, quantidade, total))')
      .order('criado_em', { ascending: false })
    if (error) setMsg(error.message)
    setClientes((data ?? []) as Cliente[])
  }
  useEffect(() => { carregar() }, [])

  const linhas: Linha[] = useMemo(() => clientes.map((c) => {
    const ok = (c.vendas ?? []).filter((v) => v.status === 'concluida')
    const ultima = ok.map((v) => v.criado_em).sort().pop() ?? null
    return {
      ...c,
      compras: ok.length,
      gasto: ok.reduce((s, v) => s + Number(v.total), 0),
      pecas: ok.reduce((s, v) => s + v.venda_itens.reduce((a, i) => a + i.quantidade, 0), 0),
      ultima,
    }
  }), [clientes])

  const lista = useMemo(() => {
    const t = semAcento(busca.trim()).split(/\s+/).filter(Boolean)
    const dig = busca.replace(/\D/g, '')
    return linhas
      .filter((c) => {
        if (dig.length >= 3 && c.telefone.includes(dig)) return true
        const alvo = semAcento(`${c.nome ?? ''} ${c.telefone}`)
        return t.every((x) => alvo.includes(x))
      })
      .sort((a, b) => {
        if (ordem === 'gasto') return b.gasto - a.gasto
        if (ordem === 'nome') return (a.nome ?? '~').localeCompare(b.nome ?? '~', 'pt-BR')
        return (b.ultima ?? b.criado_em).localeCompare(a.ultima ?? a.criado_em)
      })
  }, [linhas, busca, ordem])

  function baixarPlanilha() {
    const cab = ['nome', 'whatsapp', 'cadastro', 'compras', 'pecas', 'total_gasto', 'ultima_compra']
    const fmt = (iso: string | null) => (iso ? dataHora(iso) : '')
    const corpo = lista.map((c) => [c.nome ?? '', telefoneBonito(c.telefone), fmt(c.criado_em), c.compras, c.pecas,
      c.gasto.toFixed(2).replace('.', ','), fmt(c.ultima)].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'))
    const blob = new Blob(['﻿' + [cab.join(';'), ...corpo].join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'clientes-essencial.csv'
    a.click()
  }

  const atual = lista.find((c) => c.id === sel) ?? linhas.find((c) => c.id === sel) ?? null
  const totalGasto = lista.reduce((s, c) => s + c.gasto, 0)

  return (
    <div className={atual ? 'estoque com-painel' : 'estoque'}>
      <section className="card">
        <div className="barra">
          <input className="busca" placeholder="Buscar por nome ou WhatsApp" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as typeof ordem)}>
            <option value="recentes">Compraram por último</option>
            <option value="gasto">Mais gastaram</option>
            <option value="nome">Nome</option>
          </select>
          <button onClick={baixarPlanilha} disabled={!lista.length}>Baixar planilha</button>
        </div>
        <p className="mudo pequeno">{num(lista.length)} clientes · {dinheiro(totalGasto)} em compras</p>
        {msg && <p className="aviso">{msg}</p>}
        <table className="tabela">
          <thead><tr><th>Cliente</th><th>WhatsApp</th><th className="dir">Compras</th><th className="dir">Total</th><th>Última compra</th></tr></thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} onClick={() => setSel(c.id)} className={sel === c.id ? 'sel' : ''}>
                <td>{c.nome || <span className="mudo">sem nome</span>}</td>
                <td>{telefoneBonito(c.telefone)}</td>
                <td className="dir">{c.compras}</td>
                <td className="dir">{dinheiro(c.gasto)}</td>
                <td>{c.ultima ? dataHora(c.ultima) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!lista.length && (
          <p className="mudo" style={{ textAlign: 'center', padding: '2rem 1rem' }}>
            {clientes.length ? 'Nenhum cliente encontrado.' : 'Ainda não há clientes. Eles entram aqui quando você informa o WhatsApp numa venda.'}
          </p>
        )}
      </section>
      {atual && <PainelCliente key={atual.id} cliente={atual} onFechar={() => setSel(null)} onSalvo={carregar} />}
    </div>
  )
}

function PainelCliente({ cliente, onFechar, onSalvo }: { cliente: Linha; onFechar: () => void; onSalvo: () => void }) {
  const [nome, setNome] = useState(cliente.nome ?? '')
  const [msg, setMsg] = useState('')
  const vendas = [...(cliente.vendas ?? [])].sort((a, b) => b.criado_em.localeCompare(a.criado_em))

  async function salvarNome() {
    setMsg('')
    const { error } = await supabase.from('clientes').update({ nome: nome.trim() || null }).eq('id', cliente.id)
    if (error) setMsg(erroTexto(error)); else { setMsg('Nome salvo.'); onSalvo() }
  }

  return (
    <aside className="card painel-lado">
      <div className="barra"><h3>{cliente.nome || telefoneBonito(cliente.telefone)}</h3><button className="link" onClick={onFechar}>Fechar</button></div>
      <div className="duas">
        <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome da cliente" /></label>
        <label>WhatsApp<input value={telefoneBonito(cliente.telefone)} readOnly /></label>
      </div>
      <div className="barra">
        <button onClick={salvarNome} disabled={nome.trim() === (cliente.nome ?? '')}>Salvar nome</button>
        <a className="botao-link" href={linkWhatsApp(cliente.telefone, '')} target="_blank" rel="noreferrer">Abrir no WhatsApp</a>
      </div>
      <p className="mudo pequeno">
        Cliente desde {dataHora(cliente.criado_em).slice(0, 10)} · {cliente.compras} {cliente.compras === 1 ? 'compra' : 'compras'} · {cliente.pecas} peças · {dinheiro(cliente.gasto)}
        {cliente.compras > 0 ? ` · média ${dinheiro(cliente.gasto / cliente.compras)}` : ''}
      </p>

      <h4>Histórico de compras</h4>
      {!vendas.length && <p className="mudo pequeno">Nenhuma compra ainda.</p>}
      <ul className="historico-cliente">
        {vendas.map((v) => (
          <li key={v.id} className={v.status === 'cancelada' ? 'cancelada' : ''}>
            <div className="hc-topo">
              <span>Nº {v.numero} · {dataHora(v.criado_em)}</span>
              <strong>{v.status === 'cancelada' ? 'cancelada' : dinheiro(v.total)}</strong>
            </div>
            <div className="mudo pequeno">
              {v.venda_itens.map((i) => `${i.quantidade}x ${i.nome_cupom}`).join(' · ')}
            </div>
            <div className="mudo pequeno">{NOMES_FORMA[v.forma_pagamento] ?? v.forma_pagamento}{v.forma_pagamento === 'credito_parcelado' ? ` ${v.parcelas}x` : ''}</div>
          </li>
        ))}
      </ul>
      {msg && <p className="aviso">{msg}</p>}
    </aside>
  )
}
