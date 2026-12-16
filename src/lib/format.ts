const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const dinheiro = (v: number | string | null | undefined) => brl.format(Number(v ?? 0))
export const num = (v: number | string | null | undefined) => Number(v ?? 0).toLocaleString('pt-BR')
export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Data de hoje no fuso de São Paulo, no formato AAAA-MM-DD. */
export function hojeSP(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}
export function inicioMesSP(): string {
  return hojeSP().slice(0, 8) + '01'
}

/** Aceita "12,90", "12.90" ou "1.234,56". */
export function lerValor(txt: string): number {
  const t = txt.trim()
  if (!t) return 0
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  const n = Number(normal)
  return Number.isFinite(n) ? n : 0
}

export function semAcento(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function erroTexto(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: string }).message)
  return String(e)
}
