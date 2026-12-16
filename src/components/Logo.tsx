import { useState } from 'react'

/**
 * Marca da loja: miniatura do E (public/logo.png) ao lado do nome.
 * No tamanho grande usa o logo completo (public/logo-completo.png).
 * Sem as imagens, desenha o nome em letra cursiva dourada com um coração.
 */
export default function Logo({ tamanho = 'normal', comPdv = true }: { tamanho?: 'normal' | 'grande'; comPdv?: boolean }) {
  const [semImagem, setSemImagem] = useState(false)
  const [semCompleto, setSemCompleto] = useState(false)
  if (tamanho === 'grande' && !semCompleto)
    return (
      <div className="logo-banner">
        <img src="/logo-completo.png" alt="Essencial Make e Acessórios" onError={() => setSemCompleto(true)} />
        {comPdv && <span>Ponto de venda</span>}
      </div>
    )
  return (
    <div className={`logo logo-${tamanho}`}>
      <div className="logo-selo">
        {!semImagem ? (
          <img src="/logo.png" alt="Essencial" onError={() => setSemImagem(true)} />
        ) : (
          <span className="logo-script">E<Coracao /></span>
        )}
      </div>
      <div className="logo-texto">
        <span className="logo-nome">Essencial<Coracao /></span>
        <span className="logo-sub">{comPdv ? 'PDV · Make e Acessórios' : 'Make e Acessórios'}</span>
      </div>
    </div>
  )
}

function Coracao() {
  return (
    <svg className="coracao" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.3 1.8-2.1 3.3-3.3 5.4-3.3 3.6 0 5.7 3.9 4.2 7.3C19.5 16.4 12 21 12 21z" />
    </svg>
  )
}
