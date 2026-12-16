import { useEffect, useState, type ReactNode } from 'react'
import type { DadosCupom } from '../lib/cupom'
import { gerarCupomPng } from '../lib/cupomImagem'

/**
 * Mostra o cupom da venda em imagem e oferece enviar, copiar ou baixar.
 * No celular, "Enviar imagem" abre o compartilhar do aparelho (WhatsApp, etc.).
 * No computador, "Copiar e abrir WhatsApp" copia a imagem para a área de transferência e
 * abre a conversa: lá é só colar com Ctrl+V. Se o navegador não deixar copiar, baixa o PNG.
 * (Link do WhatsApp não carrega anexo; envio 100% automático só com a API oficial, paga.)
 */
const celular = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

export default function CupomImagem({ cupom, compacto = false, whatsapp, podeAbrir, antes, depois }: {
  cupom: DadosCupom; compacto?: boolean; whatsapp?: string; podeAbrir?: () => boolean
  /** Com antes/depois, mostra a prévia à esquerda e as ações numa coluna à direita. */
  antes?: ReactNode; depois?: ReactNode
}) {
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
  function baixar() {
    if (!url) return
    const a = document.createElement('a')
    a.href = url; a.download = nomeArquivo
    document.body.appendChild(a); a.click(); a.remove()
  }
  async function copiarEAbrir() {
    if (podeAbrir && !podeAbrir()) return
    let copiou = false
    if (podeCopiar && blob) {
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); copiou = true } catch { /* sem permissão */ }
    }
    if (!copiou) baixar()
    if (whatsapp) window.open(whatsapp, '_blank', 'noreferrer')
    setAviso(copiou
      ? 'Imagem copiada! Na conversa do WhatsApp, aperte Ctrl+V e depois Enter.'
      : `Imagem salva em Downloads (${nomeArquivo}). Na conversa do WhatsApp, clique no clipe e anexe.`)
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

  const imagem = url ? <img src={url} alt={`Cupom da venda nº ${cupom.numero}`} /> : <div className="cupom-carregando">Gerando cupom…</div>
  const botoes = (
    <>
      {celular && podeCompartilhar && <button className="primario" onClick={compartilhar}>Enviar imagem</button>}
      {url && whatsapp && <button className={celular && podeCompartilhar ? '' : 'primario'} onClick={copiarEAbrir}>{podeCopiar ? 'Copiar e abrir WhatsApp' : 'Baixar e abrir WhatsApp'}</button>}
      {url && !whatsapp && <button onClick={baixar}>Baixar imagem</button>}
      {podeCopiar && <button onClick={copiar}>Copiar imagem</button>}
      {!celular && podeCompartilhar && <button onClick={compartilhar}>Compartilhar</button>}
    </>
  )
  const avisoEl = aviso && <p className={aviso.startsWith('Imagem copiada') ? 'aviso-cupom ok' : 'aviso-cupom'}>{aviso}</p>

  if (antes !== undefined || depois !== undefined) {
    return (
      <div className="cupom-img lado">
        <div className="cupom-acoes">
          {antes}
          <div className="pilha-botoes">{botoes}</div>
          {avisoEl}
          {depois}
        </div>
        <div className="cupom-previa">{imagem}</div>
      </div>
    )
  }

  return (
    <div className={compacto ? 'cupom-img compacto' : 'cupom-img'}>
      {imagem}
      <div className="linha-botoes">{botoes}</div>
      {avisoEl}
    </div>
  )
}
