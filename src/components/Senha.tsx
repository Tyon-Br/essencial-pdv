import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { erroTexto } from '../lib/format'

const CHAVE = 'pdv_areas_liberadas'

export function estaLiberado() {
  return sessionStorage.getItem(CHAVE) === '1'
}
export function bloquear() {
  sessionStorage.removeItem(CHAVE)
  window.dispatchEvent(new Event('pdv-senha'))
}
function liberar() {
  sessionStorage.setItem(CHAVE, '1')
  window.dispatchEvent(new Event('pdv-senha'))
}

/** Acompanha se as áreas restritas estão liberadas nesta aba do navegador. */
export function useLiberado() {
  const [ok, setOk] = useState(estaLiberado())
  useEffect(() => {
    const f = () => setOk(estaLiberado())
    window.addEventListener('pdv-senha', f)
    return () => window.removeEventListener('pdv-senha', f)
  }, [])
  return ok
}

/** Tela que pede a senha (ou cria a primeira) antes de mostrar uma área restrita. */
export function PedirSenha({ area, onVoltar }: { area: string; onVoltar: () => void }) {
  const [definida, setDefinida] = useState<boolean | null>(null)
  const [senha, setSenha] = useState('')
  const [confirma, setConfirma] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    supabase.rpc('senha_definida').then(({ data, error }) => {
      if (error) setErro(error.message); else setDefinida(Boolean(data))
    })
  }, [])

  async function entrar() {
    setErro('')
    if (!senha) return
    setOcupado(true)
    try {
      if (definida) {
        const { data, error } = await supabase.rpc('conferir_senha', { p_senha: senha })
        if (error) throw error
        if (!data) { setErro('Senha incorreta.'); setSenha(''); return }
      } else {
        if (senha.length < 4) { setErro('Use pelo menos 4 caracteres.'); return }
        if (senha !== confirma) { setErro('As duas senhas não são iguais.'); return }
        const { error } = await supabase.rpc('definir_senha', { p_atual: null, p_nova: senha })
        if (error) throw error
      }
      liberar()
    } catch (e) {
      setErro(erroTexto(e))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="senha-tela">
      <form className="card estreito senha-card" onSubmit={(e) => { e.preventDefault(); entrar() }}>
        <div className="senha-icone" aria-hidden="true">
          <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
        </div>
        <h2>{area} é uma área restrita</h2>
        {definida === null && !erro && <p className="mudo">Carregando…</p>}
        {definida === false && (
          <p className="mudo">Ainda não há senha. Crie agora a senha que vai liberar Estoque, Vendas, Clientes, Caixa e Painel. A tela de venda continua livre.</p>
        )}
        {definida && <p className="mudo">Digite a senha para liberar as outras partes do PDV neste computador.</p>}
        {definida !== null && (
          <>
            <label>{definida ? 'Senha' : 'Nova senha'}
              <input type="password" autoFocus autoComplete={definida ? 'current-password' : 'new-password'} value={senha} onChange={(e) => setSenha(e.target.value)} />
            </label>
            {!definida && (
              <label>Repita a senha
                <input type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} />
              </label>
            )}
          </>
        )}
        {erro && <p className="aviso">{erro}</p>}
        <div className="senha-botoes">
          <button type="button" onClick={onVoltar}>Voltar para a venda</button>
          <button type="submit" className="primario" disabled={ocupado || definida === null || !senha}>
            {ocupado ? 'Conferindo…' : definida ? 'Liberar' : 'Criar senha e liberar'}
          </button>
        </div>
      </form>
    </div>
  )
}

/** Troca de senha, para quem já liberou as áreas. */
export function TrocarSenha() {
  const [aberto, setAberto] = useState(false)
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [confirma, setConfirma] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)

  async function salvar() {
    setMsg(null)
    if (nova.length < 4) { setMsg({ ok: false, texto: 'Use pelo menos 4 caracteres.' }); return }
    if (nova !== confirma) { setMsg({ ok: false, texto: 'As duas senhas novas não são iguais.' }); return }
    setOcupado(true)
    const { error } = await supabase.rpc('definir_senha', { p_atual: atual, p_nova: nova })
    setOcupado(false)
    if (error) { setMsg({ ok: false, texto: error.message }); return }
    setAtual(''); setNova(''); setConfirma('')
    setMsg({ ok: true, texto: 'Senha trocada.' })
    setAberto(false)
  }

  return (
    <section className="card senha-trocar">
      <div className="fech-topo">
        <h3>Senha das áreas restritas</h3>
        {!aberto && <button type="button" className="link" onClick={() => { setMsg(null); setAberto(true) }}>Trocar senha</button>}
      </div>
      <p className="mudo pequeno">A tela de venda fica livre. Estoque, Vendas, Clientes, Caixa e Painel pedem a senha, que vale até fechar o navegador ou apertar Bloquear no topo.</p>
      {msg && <p className={msg.ok ? 'aviso-cupom ok' : 'aviso'}>{msg.texto}</p>}
      {aberto && (
        <form className="fech-editar" onSubmit={(e) => { e.preventDefault(); salvar() }}>
          <label>Senha atual<input type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} /></label>
          <label>Nova senha<input type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} /></label>
          <label>Repita a nova<input type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} /></label>
          <div className="fech-editar-botoes">
            <button type="button" onClick={() => setAberto(false)} disabled={ocupado}>Cancelar</button>
            <button type="submit" className="primario" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Trocar'}</button>
          </div>
        </form>
      )}
    </section>
  )
}
