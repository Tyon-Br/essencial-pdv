import { dinheiro, dataHora } from './format'
import { LOJA_NOME } from './supabase'

export const NOMES_FORMA: Record<string, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  debito: 'Débito',
  credito_vista: 'Crédito à vista',
  credito_parcelado: 'Crédito parcelado',
}

export type DadosCupom = {
  numero: number
  criado_em: string
  forma_pagamento: string
  parcelas: number
  subtotal: number
  desconto: number
  total: number
  cliente_nome?: string | null
  itens: { nome_cupom: string; quantidade: number; preco_unit: number }[]
}

/** Texto do cupom de venda (não fiscal), pronto para o WhatsApp. */
export function textoCupom(c: DadosCupom): string {
  const linhas: string[] = []
  linhas.push(`*${LOJA_NOME}*`)
  linhas.push(`Cupom de venda nº ${c.numero}`)
  linhas.push(dataHora(c.criado_em))
  if (c.cliente_nome) linhas.push(`Cliente: ${c.cliente_nome}`)
  linhas.push('')
  for (const i of c.itens) {
    const total = Number(i.preco_unit) * i.quantidade
    linhas.push(`${i.nome_cupom}`)
    linhas.push(`   ${i.quantidade} un x ${dinheiro(i.preco_unit)} = ${dinheiro(total)}`)
  }
  linhas.push('')
  if (Number(c.desconto) > 0) {
    linhas.push(`Subtotal: ${dinheiro(c.subtotal)}`)
    linhas.push(`Desconto: -${dinheiro(c.desconto)}`)
  }
  linhas.push(`*Total: ${dinheiro(c.total)}*`)
  const forma = NOMES_FORMA[c.forma_pagamento] ?? c.forma_pagamento
  linhas.push(`Pagamento: ${forma}${c.forma_pagamento === 'credito_parcelado' ? ` em ${c.parcelas}x` : ''}`)
  linhas.push('')
  linhas.push('Obrigada pela preferência!')
  linhas.push('_Este cupom não é documento fiscal._')
  return linhas.join('\n')
}

/** Só dígitos e com 55 na frente (DDD + número). */
export function normalizaTelefone(tel: string): string | null {
  const d = tel.replace(/\D/g, '')
  if (!d) return null
  if (d.length === 10 || d.length === 11) return '55' + d
  return d
}

export function linkWhatsApp(telefone: string | null, texto: string): string {
  const t = telefone ? normalizaTelefone(telefone) : null
  return `https://wa.me/${t ?? ''}?text=${encodeURIComponent(texto)}`
}
