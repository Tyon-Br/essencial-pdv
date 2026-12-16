import { dataHora } from './format'
import { NOMES_FORMA, type DadosCupom } from './cupom'
import { LOJA } from './loja'

/**
 * Comprovante da venda em imagem (PNG), no estilo de cupom de impressora térmica:
 * logo no topo, fundo branco, letra preta, dados da loja, tabela de itens e totais.
 * Feito só com Canvas, sem biblioteca.
 */

const L = 360            // largura lógica (parecida com bobina de 80 mm)
const ESCALA = 3         // desenha em 3x para ficar nítido no celular
const PAD = 16
const PRETO = '#111111'
const FONTE = "Arial, 'Helvetica Neue', Helvetica, sans-serif"
const LARGURA_LOGO = 250

const num = (v: number, casas = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })
const reais = (v: number) => `R$ ${num(v)}`

// Colunas da tabela (posição da borda direita, exceto Cód, Descrição e Un, que alinham à esquerda)
const X = { cod: PAD, desc: PAD + 40, qtde: 150, un: 158, unit: 234, desconto: 280, total: L - PAD }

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

type Celula = { txt: string; x: number; alinha: CanvasTextAlign }
type Linha =
  | { tipo: 'centro'; txt: string; fonte: string; altura: number }
  | { tipo: 'cols'; cels: Celula[]; fonte: string; altura: number }
  | { tipo: 'par'; esq: string; dir: string; fonte: string; altura: number }
  | { tipo: 'regua'; altura: number }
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
  const logo = await carregarLogo()
  const medida = document.createElement('canvas').getContext('2d')!
  const f = (peso: 400 | 700, tam: number) => `${peso} ${tam}px ${FONTE}`
  const largura = L - 2 * PAD

  const linhas: Linha[] = []
  const centro = (txt: string, fonte: string, altura: number) => {
    for (const t of quebrar(medida, txt, fonte, largura)) linhas.push({ tipo: 'centro', txt: t, fonte, altura })
  }

  // Cabeçalho da loja
  centro(LOJA.nome, f(700, 16), 23)
  if (LOJA.cnpj) centro(`CNPJ: ${LOJA.cnpj}`, f(400, 12), 17)
  centro(LOJA.endereco, f(400, 12), 17)
  if (LOJA.telefone) centro(`Telefone: ${LOJA.telefone}`, f(400, 12), 17)
  linhas.push({ tipo: 'espaco', altura: 10 })
  centro(`Comprovante de venda nº ${c.numero}`, f(700, 13), 20)
  linhas.push({ tipo: 'regua', altura: 12 })

  // Tabela de itens
  linhas.push({
    tipo: 'cols', fonte: f(700, 10.5), altura: 16, cels: [
      { txt: 'Cód', x: X.cod, alinha: 'left' }, { txt: 'Descrição', x: X.desc, alinha: 'left' },
      { txt: 'Qtde', x: X.qtde, alinha: 'right' }, { txt: 'Un', x: X.un, alinha: 'left' },
      { txt: 'Vl Unit', x: X.unit, alinha: 'right' }, { txt: 'Desc', x: X.desconto, alinha: 'right' },
      { txt: 'Total', x: X.total, alinha: 'right' },
    ],
  })
  const fi = f(400, 11)
  let pecas = 0
  for (const i of c.itens) {
    pecas += i.quantidade
    // A descrição começa depois do código, para um código comprido (TESTE-001) não ficar por cima
    medida.font = fi
    const xDesc = i.codigo ? Math.max(X.desc, X.cod + medida.measureText(i.codigo).width + 7) : X.desc
    quebrar(medida, i.nome_cupom, fi, X.total - xDesc).forEach((t, k) => linhas.push({
      tipo: 'cols', fonte: fi, altura: 15, cels: [
        ...(k === 0 && i.codigo ? [{ txt: i.codigo, x: X.cod, alinha: 'left' as const }] : []),
        { txt: t, x: xDesc, alinha: 'left' },
      ],
    }))
    linhas.push({
      tipo: 'cols', fonte: fi, altura: 17, cels: [
        { txt: num(i.quantidade, 3), x: X.qtde, alinha: 'right' }, { txt: 'UN', x: X.un, alinha: 'left' },
        { txt: num(i.preco_unit), x: X.unit, alinha: 'right' }, { txt: num(0), x: X.desconto, alinha: 'right' },
        { txt: num(Number(i.preco_unit) * i.quantidade), x: X.total, alinha: 'right' },
      ],
    })
  }

  // Totais
  const ft = f(400, 11.5)
  linhas.push({ tipo: 'espaco', altura: 2 })
  linhas.push({ tipo: 'par', esq: 'Qtd. total de itens', dir: num(pecas, 3), fonte: ft, altura: 16 })
  linhas.push({ tipo: 'par', esq: 'Valor dos produtos', dir: reais(c.subtotal), fonte: ft, altura: 16 })
  linhas.push({ tipo: 'par', esq: 'Desconto (-)', dir: reais(c.desconto), fonte: ft, altura: 16 })
  linhas.push({ tipo: 'par', esq: 'Valor total', dir: reais(c.total), fonte: ft, altura: 16 })
  linhas.push({ tipo: 'par', esq: 'Valor a Pagar', dir: reais(c.total), fonte: f(700, 12.5), altura: 19 })
  linhas.push({ tipo: 'par', esq: 'FORMA DE PAGAMENTO', dir: '', fonte: ft, altura: 16 })
  const forma = NOMES_FORMA[c.forma_pagamento] ?? c.forma_pagamento
  const parcelado = c.forma_pagamento === 'credito_parcelado' && c.parcelas > 1
  linhas.push({ tipo: 'par', esq: parcelado ? `${forma} ${c.parcelas}x de ${reais(Number(c.total) / c.parcelas)}` : forma, dir: reais(c.total), fonte: ft, altura: 16 })
  if (c.recebido != null) {
    linhas.push({ tipo: 'par', esq: 'Valor recebido', dir: reais(c.recebido), fonte: ft, altura: 16 })
    linhas.push({ tipo: 'par', esq: 'Troco', dir: reais(c.troco ?? 0), fonte: f(700, 12.5), altura: 19 })
  }

  // Consumidor e data
  linhas.push({ tipo: 'espaco', altura: 18 })
  centro('CONSUMIDOR', f(700, 12.5), 19)
  centro(c.cliente_nome || 'Consumidor não identificado', f(400, 12), 17)
  linhas.push({ tipo: 'espaco', altura: 22 })
  centro(dataHora(c.criado_em).replace(',', ''), f(700, 12.5), 19)
  linhas.push({ tipo: 'espaco', altura: 8 })
  centro('Obrigada pela preferência!', f(400, 11.5), 17)

  const altLogo = logo ? Math.round((LARGURA_LOGO * logo.height) / logo.width) : 0
  const topo = PAD + (logo ? altLogo + 12 : 0)
  const A = topo + linhas.reduce((s, l) => s + l.altura, 0) + PAD

  const canvas = document.createElement('canvas')
  canvas.width = L * ESCALA
  canvas.height = A * ESCALA
  const ctx = canvas.getContext('2d')!
  ctx.scale(ESCALA, ESCALA)
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, L, A)

  if (logo) {
    // Logo com cantos arredondados, centralizado no topo
    const lx = (L - LARGURA_LOGO) / 2, ly = PAD, r = 10
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(lx + r, ly)
    ctx.arcTo(lx + LARGURA_LOGO, ly, lx + LARGURA_LOGO, ly + altLogo, r)
    ctx.arcTo(lx + LARGURA_LOGO, ly + altLogo, lx, ly + altLogo, r)
    ctx.arcTo(lx, ly + altLogo, lx, ly, r)
    ctx.arcTo(lx, ly, lx + LARGURA_LOGO, ly, r)
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(logo, lx, ly, LARGURA_LOGO, altLogo)
    ctx.restore()
  }

  ctx.fillStyle = PRETO
  ctx.strokeStyle = PRETO
  ctx.textBaseline = 'alphabetic'
  let y = topo
  for (const l of linhas) {
    const base = y + l.altura * 0.75
    if (l.tipo === 'centro') {
      ctx.font = l.fonte; ctx.textAlign = 'center'; ctx.fillText(l.txt, L / 2, base)
    } else if (l.tipo === 'cols') {
      ctx.font = l.fonte
      for (const cel of l.cels) { ctx.textAlign = cel.alinha; ctx.fillText(cel.txt, cel.x, base) }
    } else if (l.tipo === 'par') {
      ctx.font = l.fonte
      ctx.textAlign = 'left'; ctx.fillText(l.esq, PAD, base)
      ctx.textAlign = 'right'; ctx.fillText(l.dir, L - PAD, base)
    } else if (l.tipo === 'regua') {
      ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(PAD, y + l.altura / 2); ctx.lineTo(L - PAD, y + l.altura / 2); ctx.stroke()
    }
    y += l.altura
  }

  return await new Promise<Blob>((ok, erro) => canvas.toBlob((b) => (b ? ok(b) : erro(new Error('Não consegui gerar a imagem'))), 'image/png'))
}
