import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { FormaPagamento, ItemCarrinho, Produto } from '../lib/types'
import { dinheiro, erroTexto, lerValor, semAcento } from '../lib/format'
import { linkWhatsApp, textoCupom, type DadosCupom } from '../lib/cupom'

export default function Venda() {
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [formas, setFormas] = useState<FormaPagamento[]>([])
  const [busca, setBusca] = useState('')
  const [carrinho, setCarrinho] = useState<ItemCarrinho[]>([])
  const [forma, setForma] = useState('pix')
  const [parcelas, setParcelas] = useState(2)
  const [descontoTxt, setDescontoTxt] = useState('')
  const [telefone, setTelefone] = useState('')
  const [nomeCliente, setNomeCliente] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [concluida, setConcluida] = useState<{ cupom: DadosCupom; telefone: string } | null>(null)
  const buscaRef = useRef<HTMLInputElement>(null)

  async function carregar() {
    const [p, f] = await Promise.all([
      supabase.from('produtos').select('*').eq('ativo', true).order('nome'),
      supabase.from('formas_pagamento').select('*').eq('ativo', true).order('ordem'),
    ])
    if (p.error) setErro(p.error.message)
    setProdutos((p.data ?? []) as Produto[])
    setFormas((f.data ?? []) as FormaPagamento[])
  }
  useEffect(() => { carregar() }, [])

  const resultados = useMemo(() => {
    const t = semAcento(busca.trim())
    if (!t) return []
    const partes = t.split(/\s+/)
    return produtos
      .filter((p) => {
        const alvo = semAcento(`${p.codigo} ${p.codigo_barras ?? ''} ${p.nome} ${p.nome_cupom}`)
        return partes.every((x) => alvo.includes(x))
      })
      .slice(0, 12)
  }, [busca, produtos])

  function adicionar(p: Produto) {
    setCarrinho((c) => {
      const i = c.findIndex((x) => x.produto.id === p.id)
      if (i >= 0) return c.map((x, j) => (j === i ? { ...x, quantidade: x.quantidade + 1 } : x))
      return [...c, { produto: p, quantidade: 1, preco_unit: Number(p.preco) }]
    })
    setBusca('')
    buscaRef.current?.focus()
  }

  function aoTeclar(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const t = busca.trim().toLowerCase()
    // leitor de código de barras digita o código e aperta Enter
    const exato = produtos.find((p) => p.codigo.toLowerCase() === t || (p.codigo_barras ?? '').toLowerCase() === t)
    if (exato) return adicionar(exato)
    if (resultados.length === 1) adicionar(resultados[0])
  }

  function mudarQtd(id: string, delta: number) {
    setCarrinho((c) => c.flatMap((x) => {
      if (x.produto.id !== id) return [x]
      const q = x.quantidade + delta
      return q <= 0 ? [] : [{ ...x, quantidade: q }]
    }))
  }
  function mudarPreco(id: string, txt: string) {
    setCarrinho((c) => c.map((x) => (x.produto.id === id ? { ...x, preco_unit: lerValor(txt) } : x)))
  }

  const subtotal = carrinho.reduce((s, x) => s + x.preco_unit * x.quantidade, 0)
  const desconto = Math.min(lerValor(descontoTxt), subtotal)
  const total = subtotal - desconto

  async function finalizar() {
    if (!carrinho.length) return
    setSalvando(true); setErro('')
    try {
      const { data, error } = await supabase.rpc('registrar_venda', {
        p_itens: carrinho.map((x) => ({ produto_id: x.produto.id, quantidade: x.quantidade, preco_unit: x.preco_unit })),
        p_forma: forma,
        p_parcelas: forma === 'credito_parcelado' ? parcelas : 1,
        p_desconto: desconto,
        p_cliente_telefone: telefone || null,
        p_cliente_nome: nomeCliente || null,
      })
      if (error) throw error
      const r = data as { numero: number; total: number }
      setConcluida({
        telefone,
        cupom: {
          numero: r.numero,
          criado_em: new Date().toISOString(),
          forma_pagamento: forma,
          parcelas,
          subtotal,
          desconto,
          total: Number(r.total),
          cliente_nome: nomeCliente || null,
          itens: carrinho.map((x) => ({ nome_cupom: x.produto.nome_cupom, quantidade: x.quantidade, preco_unit: x.preco_unit })),
        },
      })
      setCarrinho([]); setDescontoTxt(''); setTelefone(''); setNomeCliente(''); setForma('pix')
      carregar()
    } catch (e) {
      setErro(erroTexto(e))
    } finally {
      setSalvando(false)
    }
  }

  if (concluida) {
    const texto = textoCupom(concluida.cupom)
    return (
      <div className="card estreito">
        <h2>Venda nº {concluida.cupom.numero} registrada</h2>
        <p className="destaque">{dinheiro(concluida.cupom.total)}</p>
        <pre className="cupom">{texto}</pre>
        <div className="linha-botoes">
          <a className="botao primario" href={linkWhatsApp(concluida.telefone || null, texto)} target="_blank" rel="noreferrer">
            Enviar cupom no WhatsApp
          </a>
          <button onClick={() => navigator.clipboard.writeText(texto)}>Copiar cupom</button>
          <button onClick={() => { setConcluida(null); setTimeout(() => buscaRef.current?.focus(), 50) }}>Nova venda</button>
        </div>
        {!concluida.telefone && <p className="mudo">Sem telefone: o WhatsApp vai pedir para você escolher o contato.</p>}
      </div>
    )
  }

  return (
    <div className="venda">
      <section className="card">
        <input
          ref={buscaRef}
          autoFocus
          className="busca"
          placeholder="Buscar por nome ou código (ou passe o leitor)"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={aoTeclar}
        />
        {resultados.length > 0 && (
          <ul className="resultados">
            {resultados.map((p) => (
              <li key={p.id} onClick={() => adicionar(p)}>
                <div>
                  <b>{p.nome}</b> <span className="mudo">{p.codigo}</span>
                  <div className="mudo pequeno">Cupom: {p.nome_cupom}</div>
                </div>
                <div className="dir">
                  <b>{dinheiro(p.preco)}</b>
                  <div className={`pequeno ${p.estoque <= 0 ? 'perigo' : 'mudo'}`}>{p.estoque} em estoque</div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {busca && resultados.length === 0 && <p className="mudo">Nada encontrado.</p>}

        <table className="carrinho">
          <tbody>
            {carrinho.map((x) => (
              <tr key={x.produto.id}>
                <td>
                  <b>{x.produto.nome_cupom}</b>
                  <div className="mudo pequeno">{x.produto.codigo} · {x.produto.nome}</div>
                  {x.quantidade > x.produto.estoque && <div className="perigo pequeno">Estoque no sistema: {x.produto.estoque}</div>}
                </td>
                <td className="qtd">
                  <button onClick={() => mudarQtd(x.produto.id, -1)}>−</button>
                  <span>{x.quantidade}</span>
                  <button onClick={() => mudarQtd(x.produto.id, 1)}>+</button>
                </td>
                <td className="dir">
                  <input className="preco" inputMode="decimal" defaultValue={x.preco_unit.toFixed(2).replace('.', ',')}
                    onBlur={(e) => mudarPreco(x.produto.id, e.target.value)} />
                  <div className="pequeno">{dinheiro(x.preco_unit * x.quantidade)}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!carrinho.length && <p className="mudo centro-txt">Nenhum item ainda.</p>}
      </section>

      <section className="card fechamento">
        <div className="totais">
          <div><span>Subtotal</span><b>{dinheiro(subtotal)}</b></div>
          <label className="inline">Desconto (R$)
            <input inputMode="decimal" value={descontoTxt} onChange={(e) => setDescontoTxt(e.target.value)} placeholder="0,00" />
          </label>
          <div className="total"><span>Total</span><b>{dinheiro(total)}</b></div>
        </div>

        <div className="formas">
          {formas.map((f) => (
            <button key={f.codigo} className={forma === f.codigo ? 'selecionada' : ''} onClick={() => setForma(f.codigo)}>{f.nome}</button>
          ))}
        </div>
        {forma === 'credito_parcelado' && (
          <label className="inline">Parcelas
            <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
              {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
                <option key={n} value={n}>{n}x de {dinheiro(total / n)}</option>
              ))}
            </select>
          </label>
        )}

        <label>WhatsApp da cliente (opcional)
          <input inputMode="tel" placeholder="(43) 99999-0000" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
        </label>
        <label>Nome (opcional)
          <input value={nomeCliente} onChange={(e) => setNomeCliente(e.target.value)} />
        </label>

        {erro && <p className="aviso">{erro}</p>}
        <button className="primario grande" disabled={!carrinho.length || salvando} onClick={finalizar}>
          {salvando ? 'Registrando…' : `Fechar venda · ${dinheiro(total)}`}
        </button>
        <p className="mudo pequeno">Passe o valor na maquininha Sicredi e depois feche aqui.</p>
      </section>
    </div>
  )
}
