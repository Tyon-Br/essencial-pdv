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
  recebido?: number | null
  troco?: number | null
  itens: { nome_cupom: string; quantidade: number; preco_unit: number; codigo?: string }[]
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
  if (c.recebido != null) {
    linhas.push(`Valor recebido: ${dinheiro(c.recebido)}`)
    linhas.push(`Troco: ${dinheiro(c.troco ?? 0)}`)
  }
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

/** Celular com DDD válido (55 + DDD + número), ou null. */
export function telefoneValido(tel: string | null | undefined): string | null {
  const t = tel ? normalizaTelefone(tel) : null
  return t && /^55\d{10,11}$/.test(t) ? t : null
}

export function linkWhatsApp(telefone: string | null, texto: string): string {
  const t = telefone ? normalizaTelefone(telefone) : null
  return `https://wa.me/${t ?? ''}?text=${encodeURIComponent(texto)}`
}

export type DadosDevolucao = {
  numero: number
  venda_numero: number
  cliente_nome?: string | null
  devolvidos: { nome_cupom: string; quantidade: number; valor_unit: number }[]
  credito: number
  novos: { nome_cupom: string; quantidade: number; valor_unit: number }[]
  venda_troca_numero: number | null
  reembolso: number
  forma_reembolso: string
  a_pagar: number
  forma_paga: string
}

/** Comprovante de devolução ou troca, pronto para o WhatsApp. */
export function textoDevolucao(d: DadosDevolucao): string {
  const l: string[] = []
  l.push(`*${LOJA_NOME}*`)
  l.push(`${d.novos.length ? 'Troca' : 'Devolução'} nº ${d.numero} (venda nº ${d.venda_numero})`)
  l.push(dataHora(new Date().toISOString()))
  if (d.cliente_nome) l.push(`Cliente: ${d.cliente_nome}`)
  l.push('')
  l.push('Devolvido:')
  for (const i of d.devolvidos) l.push(`   ${i.quantidade} un ${i.nome_cupom} = ${dinheiro(i.valor_unit * i.quantidade)}`)
  l.push(`Valor: ${dinheiro(d.credito)}`)
  if (d.novos.length) {
    l.push('')
    l.push(`Levou na troca${d.venda_troca_numero ? ` (venda nº ${d.venda_troca_numero})` : ''}:`)
    for (const i of d.novos) l.push(`   ${i.quantidade} un ${i.nome_cupom} = ${dinheiro(i.valor_unit * i.quantidade)}`)
  }
  l.push('')
  if (d.a_pagar > 0) {
    const f = NOMES_FORMA[d.forma_paga] ?? d.forma_paga
    l.push(`*Diferença paga: ${dinheiro(d.a_pagar)}* (${f})`)
  } else if (d.reembolso > 0) {
    const f = NOMES_FORMA[d.forma_reembolso] ?? d.forma_reembolso
    l.push(`*Valor devolvido: ${dinheiro(d.reembolso)}* (${f})`)
  } else {
    l.push('*Troca sem diferença*')
  }
  l.push('')
  l.push('Obrigada pela preferência!')
  l.push('_Este comprovante não é documento fiscal._')
  return l.join('\n')
}
