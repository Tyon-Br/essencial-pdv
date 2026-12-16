import { dataHora, dinheiro } from './format'
import { NOMES_FORMA, type DadosCupom } from './cupom'

/**
 * Desenha o cupom da venda como imagem (PNG), no visual da loja:
 * faixa rosa com o logo, papel branco com borda serrilhada, itens, total e agradecimento.
 * Feito só com Canvas, sem biblioteca, para funcionar offline no navegador.
 */

const L = 400            // largura lógica do cupom
const ESCALA = 2         // desenha em 2x para ficar nítido no celular
const MARGEM = 22        // fundo rosa em volta do papel
const PAD = 26           // respiro interno do papel
const ROSA_LOGO = '#f9cdcc'
const ROSA = '#a65a6d'
const OURO = '#9a7432'
const TEXTO = '#3a2a2f'
const MUDO = '#8c7b7f'
const FONTE = "'Plus Jakarta Sans', system-ui, sans-serif"

let logoPromessa: Promise<HTMLImageElement | null> | null = null
function carregarLogo() {
  if (!logoPromessa) {
    logoPromessa = new Promise((ok) => {
      const img = new Image()
      img.onload = () => ok(img)
      img.onerror = () => ok(null)
      img.src = '/logo-completo.png'
    })
  }
  return logoPromessa
}

type Linha =
  | { tipo: 'texto'; txt: string; fonte: string; cor: string; alinha?: CanvasTextAlign; altura: number; espacamento?: number }
  | { tipo: 'par'; esq: string; dir: string; fonte: string; cor: string; corDir?: string; fonteDir?: string; altura: number }
  | { tipo: 'tracejado'; altura: number }
  | { tipo: 'selo'; txt: string; altura: number }
  | { tipo: 'espaco'; altura: number }

function quebrar(ctx: CanvasRenderingContext2D, txt: string, fonte: string, largura: number): string[] {
  ctx.font = fonte
  const palavras = txt.split(/\s+/)
  const linhas: string[] = []
  let atual = ''
  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p
    if (ctx.measureText(teste).width > largura && atual) { linhas.push(atual); atual = p } else atual = teste
  }
  if (atual) linhas.push(atual)
  return linhas
}

export async function gerarCupomPng(c: DadosCupom): Promise<Blob> {
  try { await document.fonts?.ready } catch { /* sem fontes carregadas, usa a do sistema */ }
  const logo = await carregarLogo()

  const medida = document.createElement('canvas').getContext('2d')!
  const larguraUtil = L - 2 * MARGEM - 2 * PAD
  const f = (peso: number, tam: number) => `${peso} ${tam}px ${FONTE}`

  const linhas: Linha[] = []
  linhas.push({ tipo: 'texto', txt: 'CUPOM DE VENDA', fonte: f(700, 11), cor: OURO, alinha: 'center', altura: 18, espacamento: 3 })
  linhas.push({ tipo: 'texto', txt: `Nº ${c.numero}`, fonte: f(700, 22), cor: TEXTO, alinha: 'center', altura: 30 })
  linhas.push({ tipo: 'texto', txt: dataHora(c.criado_em), fonte: f(500, 12), cor: MUDO, alinha: 'center', altura: 18 })
  if (c.cliente_nome) linhas.push({ tipo: 'texto', txt: `Cliente: ${c.cliente_nome}`, fonte: f(600, 12.5), cor: TEXTO, alinha: 'center', altura: 20 })
  linhas.push({ tipo: 'tracejado', altura: 26 })

  for (const i of c.itens) {
    for (const t of quebrar(medida, i.nome_cupom, f(600, 13.5), larguraUtil)) {
      linhas.push({ tipo: 'texto', txt: t, fonte: f(600, 13.5), cor: TEXTO, altura: 18 })
    }
    linhas.push({
      tipo: 'par', esq: `${i.quantidade} × ${dinheiro(i.preco_unit)}`, dir: dinheiro(Number(i.preco_unit) * i.quantidade),
      fonte: f(500, 12.5), cor: MUDO, corDir: TEXTO, fonteDir: f(600, 13), altura: 24,
    })
    linhas.push({ tipo: 'espaco', altura: 4 })
  }
  linhas.push({ tipo: 'tracejado', altura: 24 })

  if (Number(c.desconto) > 0) {
    linhas.push({ tipo: 'par', esq: 'Subtotal', dir: dinheiro(c.subtotal), fonte: f(500, 13), cor: MUDO, corDir: TEXTO, altura: 22 })
    linhas.push({ tipo: 'par', esq: 'Desconto', dir: `− ${dinheiro(c.desconto)}`, fonte: f(500, 13), cor: MUDO, corDir: ROSA, altura: 24 })
  }
  linhas.push({ tipo: 'par', esq: 'Total', dir: dinheiro(c.total), fonte: f(700, 16), cor: TEXTO, corDir: ROSA, fonteDir: f(700, 24), altura: 38 })
  const forma = NOMES_FORMA[c.forma_pagamento] ?? c.forma_pagamento
  linhas.push({ tipo: 'selo', txt: `${forma}${c.forma_pagamento === 'credito_parcelado' ? ` em ${c.parcelas}x de ${dinheiro(Number(c.total) / c.parcelas)}` : ''}`, altura: 40 })
  linhas.push({ tipo: 'tracejado', altura: 26 })
  linhas.push({ tipo: 'texto', txt: 'Obrigada pela preferência', fonte: `400 30px 'Great Vibes', cursive`, cor: OURO, alinha: 'center', altura: 40 })
  linhas.push({ tipo: 'texto', txt: 'Volte sempre ♡', fonte: f(600, 12), cor: ROSA, alinha: 'center', altura: 22 })
  linhas.push({ tipo: 'texto', txt: 'Este cupom não é documento fiscal.', fonte: f(500, 10.5), cor: MUDO, alinha: 'center', altura: 16 })

  const altLogo = logo ? Math.round(((L - 2 * MARGEM) * logo.height) / logo.width) : 70
  const altConteudo = linhas.reduce((s, l) => s + l.altura, 0)
  const SERRA = 7
  const altPapel = PAD + altConteudo + PAD
  const A = MARGEM + altLogo + altPapel + SERRA + MARGEM

  const canvas = document.createElement('canvas')
  canvas.width = L * ESCALA
  canvas.height = A * ESCALA
  const ctx = canvas.getContext('2d')!
  ctx.scale(ESCALA, ESCALA)

  // Fundo rosa: usa a cor do canto do próprio logo, para a imagem dele não "aparecer" como um bloco
  let fundo = ROSA_LOGO
  if (logo) {
    try {
      const t = document.createElement('canvas').getContext('2d')!
      t.drawImage(logo, 0, 0)
      const [r0, g0, b0] = t.getImageData(3, 3, 1, 1).data
      fundo = `rgb(${r0}, ${g0}, ${b0})`
    } catch { /* mantém a cor padrão */ }
  }
  ctx.fillStyle = fundo
  ctx.fillRect(0, 0, L, A)

  // Logo no topo
  if (logo) {
    ctx.drawImage(logo, MARGEM, MARGEM, L - 2 * MARGEM, altLogo)
  } else {
    ctx.fillStyle = OURO
    ctx.font = `400 44px 'Great Vibes', cursive`
    ctx.textAlign = 'center'
    ctx.fillText('Essencial', L / 2, MARGEM + 48)
  }

  // Papel branco com sombra e base serrilhada
  const x0 = MARGEM, x1 = L - MARGEM, y0 = MARGEM + altLogo, y1 = y0 + altPapel
  ctx.save()
  ctx.shadowColor = 'rgba(120, 60, 70, .18)'
  ctx.shadowBlur = 16
  ctx.shadowOffsetY = 4
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  const r = 14
  ctx.moveTo(x0, y0 + r)
  ctx.quadraticCurveTo(x0, y0, x0 + r, y0)
  ctx.lineTo(x1 - r, y0)
  ctx.quadraticCurveTo(x1, y0, x1, y0 + r)
  ctx.lineTo(x1, y1)
  const dentes = Math.round((x1 - x0) / 14)
  const passo = (x1 - x0) / dentes
  for (let k = 0; k < dentes; k++) {
    ctx.lineTo(x1 - passo * (k + 0.5), y1 + SERRA)
    ctx.lineTo(x1 - passo * (k + 1), y1)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  // Conteúdo
  const xe = x0 + PAD, xd = x1 - PAD
  let y = y0 + PAD
  ctx.textBaseline = 'alphabetic'
  for (const l of linhas) {
    const base = y + l.altura * 0.72
    if (l.tipo === 'texto') {
      ctx.font = l.fonte
      ctx.fillStyle = l.cor
      ctx.textAlign = l.alinha ?? 'left'
      const xt = l.alinha === 'center' ? L / 2 : l.alinha === 'right' ? xd : xe
      if (l.espacamento && 'letterSpacing' in ctx) {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${l.espacamento}px`
        ctx.fillText(l.txt, xt + l.espacamento / 2, base)
        ;(ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px'
      } else ctx.fillText(l.txt, xt, base)
    } else if (l.tipo === 'par') {
      ctx.font = l.fonte
      ctx.fillStyle = l.cor
      ctx.textAlign = 'left'
      ctx.fillText(l.esq, xe, base)
      ctx.font = l.fonteDir ?? l.fonte
      ctx.fillStyle = l.corDir ?? l.cor
      ctx.textAlign = 'right'
      ctx.fillText(l.dir, xd, base)
    } else if (l.tipo === 'tracejado') {
      ctx.strokeStyle = '#e6d6cf'
      ctx.lineWidth = 1
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(xe, y + l.altura / 2)
      ctx.lineTo(xd, y + l.altura / 2)
      ctx.stroke()
      ctx.setLineDash([])
      // furinhos laterais, como cupom destacável
      ctx.fillStyle = fundo
      for (const cx of [x0, x1]) { ctx.beginPath(); ctx.arc(cx, y + l.altura / 2, 6, 0, Math.PI * 2); ctx.fill() }
    } else if (l.tipo === 'selo') {
      ctx.font = f(600, 12.5)
      const w = ctx.measureText(l.txt).width + 28
      const sx = L / 2 - w / 2, sy = y + 6, sh = 26
      ctx.fillStyle = '#fbe3e2'
      ctx.beginPath()
      ctx.moveTo(sx + sh / 2, sy)
      ctx.lineTo(sx + w - sh / 2, sy)
      ctx.arc(sx + w - sh / 2, sy + sh / 2, sh / 2, -Math.PI / 2, Math.PI / 2)
      ctx.lineTo(sx + sh / 2, sy + sh)
      ctx.arc(sx + sh / 2, sy + sh / 2, sh / 2, Math.PI / 2, -Math.PI / 2)
      ctx.fill()
      ctx.fillStyle = ROSA
      ctx.textAlign = 'center'
      ctx.fillText(l.txt, L / 2, sy + 17.5)
    }
    y += l.altura
  }

  return await new Promise<Blob>((ok, erro) => canvas.toBlob((b) => (b ? ok(b) : erro(new Error('Não consegui gerar a imagem'))), 'image/png'))
}
