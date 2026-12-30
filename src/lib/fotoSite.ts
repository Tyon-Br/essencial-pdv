import { supabase } from './supabase'

const BUCKET = 'site'

function abrir(arquivo: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(arquivo)
  return new Promise((ok, falha) => {
    const i = new Image()
    i.onload = () => { URL.revokeObjectURL(url); ok(i) }
    i.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não consegui abrir essa imagem')) }
    i.src = url
  })
}

function desenhar(img: HTMLImageElement, lado: number) {
  const e = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * e))
  c.height = Math.max(1, Math.round(img.naturalHeight * e))
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c
}

function paraBlob(c: HTMLCanvasElement, tipo: string, q = 0.86): Promise<Blob> {
  return new Promise((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('Falha ao preparar a imagem'))), tipo, q))
}

/** Peça sem fundo: guarda a transparência (WebP, ou PNG onde o navegador não gera WebP). */
export async function prepararPeca(arquivo: File): Promise<{ foto: Blob; mini: Blob; temFundo: boolean }> {
  const img = await abrir(arquivo)
  const grande = desenhar(img, 1100)
  const ctx = grande.getContext('2d')!
  const { width: w, height: h } = grande
  // Confere se os cantos são transparentes; se não forem, a foto ainda tem fundo.
  const cantos = [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3])
  const temFundo = cantos.filter((a) => a > 200).length >= 3
  let foto = await paraBlob(grande, 'image/webp')
  if (foto.type !== 'image/webp') foto = await paraBlob(grande, 'image/png')
  let mini = await paraBlob(desenhar(img, 220), 'image/webp')
  if (mini.type !== 'image/webp') mini = await paraBlob(desenhar(img, 220), 'image/png')
  return { foto, mini, temFundo }
}

/** Imagem de fundo: JPEG até 1400px. */
export async function prepararFundo(arquivo: File): Promise<Blob> {
  return paraBlob(desenhar(await abrir(arquivo), 1400), 'image/jpeg', 0.82)
}

export async function enviarImagemSite(blob: Blob, pasta: string): Promise<string> {
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg'
  const caminho = `${pasta}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, blob, { contentType: blob.type, cacheControl: '31536000' })
  if (error) throw error
  return supabase.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl
}

export async function apagarImagemSite(url: string | null | undefined) {
  if (!url) return
  const marca = `/object/public/${BUCKET}/`
  const i = url.indexOf(marca)
  if (i < 0) return // fotos que vêm junto com o site (/loja/fotos) não são apagadas
  await supabase.storage.from(BUCKET).remove([url.slice(i + marca.length)])
}
