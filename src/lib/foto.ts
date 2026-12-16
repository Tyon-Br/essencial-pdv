import { supabase } from './supabase'

const BUCKET = 'produtos'

// Diminui a foto do celular (vários MB) para ~800px em JPEG antes de enviar.
export async function reduzirFoto(arquivo: File, lado = 800): Promise<Blob> {
  const url = URL.createObjectURL(arquivo)
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => falha(new Error('Não consegui abrir essa imagem'))
      i.src = url
    })
    const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * escala)
    c.height = Math.round(img.naturalHeight * escala)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise<Blob>((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('Falha ao preparar a foto'))), 'image/jpeg', 0.82))
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function enviarFoto(blob: Blob): Promise<string> {
  const caminho = `${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (error) throw error
  return supabase.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl
}

export async function apagarFoto(url: string | null | undefined) {
  if (!url) return
  const marca = `/object/public/${BUCKET}/`
  const i = url.indexOf(marca)
  if (i < 0) return
  await supabase.storage.from(BUCKET).remove([url.slice(i + marca.length)])
}
