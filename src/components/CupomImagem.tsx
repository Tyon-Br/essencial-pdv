import { useEffect, useState } from 'react'
import type { DadosCupom } from '../lib/cupom'
import { gerarCupomPng } from '../lib/cupomImagem'

/**
 * Mostra o cupom da venda em imagem e oferece enviar, copiar ou baixar.
 * No celular, "Enviar imagem" abre o compartilhar do aparelho (WhatsApp, etc.).
 * No computador, "Copiar imagem" deixa colar direto no WhatsApp Web com Ctrl+V.
 */
export default function CupomImagem({ cupom, compacto = false }: { cupom: DadosCupom; compacto?: boolean }) {
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState('')
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    let vivo = true
    let criada = ''
    gerarCupomPng(cupom).then((b) => {
      if (!vivo) return
      criada = URL.createObjectURL(b)
      setBlob(b); setUrl(criada)
    }).catch(() => setAviso('Não consegui gerar a imagem do cupom.'))
    return () => { vivo = false; if (criada) URL.revokeObjectURL(criada) }
  }, [cupom.numero])

  const nomeArquivo = `cupom-essencial-${cupom.numero}.png`
  const arquivo = blob ? new File([blob], nomeArquivo, { type: 'image/png' }) : null
  const podeCompartilhar = !!arquivo && typeof navigator.canShare === 'function' && navigator.canShare({ files: [arquivo] })
  const podeCopiar = !!blob && typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write

  async function compartilhar() {
    if (!arquivo) return
    try { await navigator.share({ files: [arquivo], title: `Cupom nº ${cupom.numero}` }) } catch { /* cancelou */ }
  }
  async function copiar() {
    if (!blob) return
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      setAviso('Imagem copiada. No WhatsApp, cole com Ctrl+V.')
    } catch {
      setAviso('O navegador não deixou copiar. Use Baixar imagem.')
    }
  }

  return (
    <div className={compacto ? 'cupom-img compacto' : 'cupom-img'}>
      {url ? <img src={url} alt={`Cupom da venda nº ${cupom.numero}`} /> : <div className="cupom-carregando">Gerando cupom…</div>}
      <div className="linha-botoes">
        {podeCompartilhar && <button className="primario" onClick={compartilhar}>Enviar imagem</button>}
        {podeCopiar && <button onClick={copiar}>Copiar imagem</button>}
        {url && <a className="botao" href={url} download={nomeArquivo}>Baixar imagem</a>}
      </div>
      {aviso && <p className="mudo pequeno">{aviso}</p>}
    </div>
  )
}
