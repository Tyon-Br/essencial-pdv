import type { Produto } from './types'
import { semAcento } from './format'

// Quando dois produtos têm o mesmo nome de saída, a funcionária precisa saber
// qual é qual. Monta um rótulo curto a partir do nome interno (linha 03, 05...)
// e do fornecedor, sem mostrar valores de custo. Não vai para o cupom.

const curtoFornecedor = (f: string | null) => {
  const w = (f ?? '').trim().split(/\s+/)[0] ?? ''
  return /^(empresa|comercial|loja|distribuidora)$/i.test(w) ? '' : w
}

function linha(nome: string) {
  const limpo = nome.replace(/\(.*?\)/g, ' ').replace(/R\$\s*[\d.,]+/gi, ' ')
  const m = limpo.match(/\b(0\d|\d{4})\b(?!.*\b(0\d|\d{4})\b)/)
  return m ? m[1] : ''
}

function sobras(p: Produto) {
  const base = new Set(semAcento(p.nome_cupom).split(/[\s/]+/))
  return p.nome
    .replace(/\(.*?\)/g, ' ')
    .replace(/R\$\s*[\d.,]+/gi, ' ')
    .split(/\s+/)
    .filter((w) => w && !base.has(semAcento(w)) && !/^(de|do|da|c\/|com|aço|aco|\d+)$/i.test(w))
    .join(' ')
    .slice(0, 18)
}

export function calcularVariacoes(produtos: Produto[]): Map<string, string> {
  const grupos = new Map<string, Produto[]>()
  for (const p of produtos) {
    const k = semAcento(p.nome_cupom || p.nome)
    grupos.set(k, [...(grupos.get(k) ?? []), p])
  }
  const out = new Map<string, string>()
  for (const g of grupos.values()) {
    if (g.length < 2) continue
    const variosFornecedores = new Set(g.map((p) => curtoFornecedor(p.fornecedor))).size > 1
    const rot = new Map<string, string>()
    for (const p of g) {
      const l = linha(p.nome)
      const partes = [variosFornecedores ? curtoFornecedor(p.fornecedor) : '', l ? `linha ${l}` : '']
      rot.set(p.id, partes.filter(Boolean).join(' · '))
    }
    // mesmo preço e mesmo rótulo: acrescenta o que sobra do nome interno
    for (const p of g) {
      const iguais = g.filter((o) => o.id !== p.id && Number(o.preco) === Number(p.preco) && rot.get(o.id) === rot.get(p.id))
      if (iguais.length) {
        const extra = sobras(p)
        if (extra) rot.set(p.id, [rot.get(p.id), extra].filter(Boolean).join(' · '))
      }
    }
    for (const p of g) if (rot.get(p.id)) out.set(p.id, rot.get(p.id)!)
  }
  return out
}
