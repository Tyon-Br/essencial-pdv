// Fechamento do mês: regra conservadora até o fixo do mês estar pago.
// Por dia: sobra = vendido (sem o dinheiro devolvido) − custo dos produtos − desconto% do vendido.
// Enquanto o guardado do mês não cobre o fixo, guardar% da sobra fica guardada e o resto fica livre.
// Quando o guardado chega ao fixo, o mês está pago e a sobra inteira fica livre.

export type Regra = { fixo: number; desconto: number; guardar: number }
export const REGRA_PADRAO: Regra = { fixo: 3000, desconto: 7, guardar: 50 }

export type DiaBruto = { dia: string; vendido: number; custo: number; vendas: number }
export type DiaFechamento = DiaBruto & {
  desconto: number
  sobra: number
  guardado: number
  livre: number
  guardadoAcum: number
}
export type Fechamento = {
  dias: DiaFechamento[]
  guardado: number
  falta: number
  livre: number
  sobra: number
  vendido: number
  pagoEm: string | null
}

const r2 = (v: number) => Math.round(v * 100) / 100

export function calcularFechamento(dias: DiaBruto[], regra: Regra): Fechamento {
  let acum = 0
  let livreTotal = 0
  let sobraTotal = 0
  let vendidoTotal = 0
  let pagoEm: string | null = null
  const saida: DiaFechamento[] = []
  for (const d of [...dias].sort((a, b) => a.dia.localeCompare(b.dia))) {
    const desconto = r2(d.vendido * regra.desconto / 100)
    const sobra = r2(d.vendido - d.custo - desconto)
    let guardado = 0
    if (sobra > 0 && acum < regra.fixo) {
      guardado = r2(Math.min(sobra * regra.guardar / 100, regra.fixo - acum))
    }
    const livre = r2(sobra - guardado)
    acum = r2(acum + guardado)
    if (!pagoEm && acum >= regra.fixo && regra.fixo > 0) pagoEm = d.dia
    livreTotal = r2(livreTotal + livre)
    sobraTotal = r2(sobraTotal + sobra)
    vendidoTotal = r2(vendidoTotal + d.vendido)
    saida.push({ ...d, desconto, sobra, guardado, livre, guardadoAcum: acum })
  }
  return {
    dias: saida,
    guardado: acum,
    falta: r2(Math.max(regra.fixo - acum, 0)),
    livre: livreTotal,
    sobra: sobraTotal,
    vendido: vendidoTotal,
    pagoEm,
  }
}

/** Dia (AAAA-MM-DD) de um horário, no fuso de São Paulo. */
export function diaSP(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso))
}

/** Início do mês e início do mês seguinte, em horário de São Paulo, prontos para filtrar. */
export function limitesMes(mes: string): { de: string; ate: string } {
  const [a, m] = mes.split('-').map(Number)
  const prox = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`
  return { de: `${mes}-01T00:00:00-03:00`, ate: `${prox}-01T00:00:00-03:00` }
}

export function nomeMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' })
}

export function diaCurto(dia: string): string {
  const [, m, d] = dia.split('-')
  return `${d}/${m}`
}
